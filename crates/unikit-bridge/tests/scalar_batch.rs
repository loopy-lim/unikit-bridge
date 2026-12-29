use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicUsize, Ordering::Relaxed};
use unikit_bridge::{
    Package, UnikitError, decode_frame_error_parts,
    ffi::{unikit_ffi_free_owned_bytes, unikit_ffi_invoke_scalar_batch},
};

#[derive(Deserialize, JsonSchema)]
struct Input {
    a: i32,
    b: i32,
}

#[derive(Serialize, JsonSchema)]
struct Output {
    value: i32,
}

static CALLS: AtomicUsize = AtomicUsize::new(0);

fn add(input: Input) -> unikit_bridge::Result<Output> {
    CALLS.fetch_add(1, Relaxed);
    match input.a {
        -1 => Err(UnikitError::invalid_args("failure".repeat(128))),
        -2 => panic!("batch panic"),
        _ => Ok(Output {
            value: input.a + input.b,
        }),
    }
}

fn row(id: u16, a: i32, b: i32) -> [u8; 33] {
    let mut row = [0; 33];
    row[1..3].copy_from_slice(&id.to_le_bytes());
    let Ok(encoded) = postcard::to_slice(&(a, b), &mut row[3..]) else {
        panic!("scalar pair did not fit its row");
    };
    row[0] = (encoded.len() + 2) as u8;
    row
}

fn batch(id: u16, rows: &mut [u8]) -> Option<String> {
    let mut len = usize::MAX;
    let error =
        unsafe { unikit_ffi_invoke_scalar_batch(id, rows.as_mut_ptr(), rows.len(), &mut len) };
    if error.is_null() {
        assert_eq!(len, 0);
        return None;
    }
    let frame = unsafe { std::slice::from_raw_parts(error, len) };
    let decoded = decode_frame_error_parts(frame);
    unsafe { unikit_ffi_free_owned_bytes(error, len) };
    let Ok((code, message)) = decoded else {
        panic!("invalid error frame: {decoded:?}");
    };
    if message.starts_with("failure") {
        assert_eq!(message, "failure".repeat(128));
    }
    Some(code)
}

#[test]
fn scalar_frames_preserve_order_permissions_and_fail_fast_without_replay() {
    let pkg = Package::builder("test.scalarBatch")
        .command("add", add)
        .command("locked", add)
        .require_capability("locked", "calc:add")
        .command("text", |_: String| Ok(Output { value: 1 }))
        .build();
    pkg.register_ffi();
    let first = row(1, 2, 3);
    let last = row(1, 4, 5);
    for mut invalid in [
        vec![],
        vec![0; 32],
        vec![0; 33 * 257],
        [first, row(2, 1, 1)].concat(),
    ] {
        assert_eq!(
            batch(1, &mut invalid).as_deref(),
            Some("command.invalid_args")
        );
    }
    for size in [0, 1, 33, 255] {
        let mut invalid = [first, last];
        invalid[1][0] = size;
        assert_eq!(
            batch(1, invalid.as_flattened_mut()).as_deref(),
            Some("command.invalid_args")
        );
    }
    assert_eq!(
        batch(2, &mut row(2, 1, 1)).as_deref(),
        Some("capability.denied")
    );
    assert_eq!(
        batch(3, &mut row(3, 1, 1)).as_deref(),
        Some("command.invalid_args")
    );
    assert_eq!(CALLS.load(Relaxed), 0);
    for (a, code) in [(-1, "command.invalid_args"), (-2, "internal")] {
        let mut rows = [first, row(1, a, 0), last];
        let before = CALLS.load(Relaxed);
        assert_eq!(batch(1, rows.as_flattened_mut()).as_deref(), Some(code));
        assert_eq!(CALLS.load(Relaxed) - before, 2);
        assert_eq!(rows[2], last);
    }
    pkg.freeze();
    let mut rows = [first; 256];
    rows[255] = last;
    let before = CALLS.load(Relaxed);
    assert_eq!(batch(1, rows.as_flattened_mut()), None);
    assert_eq!(CALLS.load(Relaxed) - before, 256);
    for (index, item) in rows.iter().enumerate() {
        assert_eq!(item[1], 1);
        let value = postcard::from_bytes::<i32>(&item[9..=usize::from(item[0])]);
        assert_eq!(value, Ok(if index == 255 { 9 } else { 5 }));
    }
}
