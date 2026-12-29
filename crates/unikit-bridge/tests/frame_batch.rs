use std::sync::Mutex;
use unikit_bridge::{
    Package, UnikitError,
    ffi::{unikit_ffi_free, unikit_ffi_invoke_frame_batch},
};

fn calls() -> std::sync::MutexGuard<'static, Vec<u8>> {
    static CALLS: Mutex<Vec<u8>> = Mutex::new(Vec::new());
    CALLS.lock().unwrap_or_else(|error| error.into_inner())
}

fn run(bytes: &[u8]) -> Option<Vec<u8>> {
    let mut len = usize::MAX;
    let ptr = unsafe { unikit_ffi_invoke_frame_batch(bytes.as_ptr(), bytes.len(), &mut len) };
    if ptr.is_null() {
        assert_eq!(len, 0);
        return None;
    }
    let reply = unsafe { std::slice::from_raw_parts(ptr, len) }.to_vec();
    unsafe { unikit_ffi_free(ptr, len) };
    Some(reply)
}

#[test]
fn frame_batch_validates_before_dispatch_and_continues_after_errors() {
    Package::builder("test.frameBatch")
        .command("record", |value: u8| {
            calls().push(value);
            if value == 2 {
                return Err(UnikitError::invalid_args("bad entry"));
            }
            Ok(value)
        })
        .build()
        .register_ffi();
    let request = |n: u8| [3, 0, 0, 0, 1, 0, n];
    let first = request(1);
    for invalid in [
        vec![],
        first.repeat(65),
        [&first[..], &[1, 0, 0, 0, 1]].concat(),
        [&first[..], &[3, 0, 0, 0, 1, 0]].concat(),
        [&first[..], &[1, 1, 0, 0], &[0; 257]].concat(),
        [&first[..], &[3]].concat(),
    ] {
        assert_eq!(run(&invalid), None);
    }
    assert!(calls().is_empty());
    let Some(response) = run(&[first, request(2), request(3)].concat()) else {
        panic!("valid batch rejected");
    };
    let mut rest = response.as_slice();
    for ok in [1, 0, 1] {
        let Some((size, tail)) = rest.split_first_chunk::<4>() else {
            panic!("missing reply length");
        };
        let (frame, next) = tail.split_at(u32::from_le_bytes(*size) as usize);
        assert_eq!(frame[0], ok);
        rest = next;
    }
    assert!(rest.is_empty());
    assert_eq!(*calls(), [1, 2, 3]);
}
