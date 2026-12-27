#[cfg(not(panic = "unwind"))]
compile_error!("The minimal bridge requires panic = unwind");

type Error = (&'static str, &'static str);
const INVALID: Error = ("command.invalid_args", "Invalid arguments");
const TOO_LARGE: Error = ("payload.too_large", "Frame exceeds configured limit");
const LIMIT: usize = if cfg!(feature = "chunks") {
    65536 + 32
} else {
    128
};

fn error_frame(error: Error) -> Vec<u8> {
    let mut frame = vec![0; 128];
    let Ok(body) = postcard::to_slice(&error, &mut frame[10..]) else {
        return error_frame(TOO_LARGE);
    };
    let len = body.len() as u16;
    frame[8..10].copy_from_slice(&len.to_le_bytes());
    frame.truncate(10 + usize::from(len));
    frame
}

macro_rules! commands {
    ($($(#[cfg($cfg:meta)])? fn $name:ident($($arg:ident: $ty:ty),*) -> $out:ty $body:block)*) => {
        $($(#[cfg($cfg)])? fn $name($($arg: $ty),*) -> Result<$out, Error> $body)*

        fn dispatch(input: &[u8]) -> Result<Vec<u8>, Error> {
            let [lo, hi, args @ ..] = input else { return Err(INVALID) };
            let id = u16::from_le_bytes([*lo, *hi]);
            mod ids { include!(concat!(env!("OUT_DIR"), "/ids.rs")); }
            $($(#[cfg($cfg)])? if id == ids::$name {
                let (($($arg,)*), tail) = postcard::take_from_bytes::<($($ty,)*)>(args)
                    .map_err(|_| INVALID)?;
                if !tail.is_empty() { return Err(INVALID); }
                let value = $name($($arg),*)?;
                let mut frame = vec![0; 128];
                frame[0] = 1;
                let len = match postcard::to_slice(&value, &mut frame[8..]) {
                    Ok(body) => body.len(),
                    Err(postcard::Error::SerializeBufferFull) if LIMIT > 128 => {
                        frame.resize(LIMIT, 0);
                        postcard::to_slice(&value, &mut frame[8..]).map_err(|_| TOO_LARGE)?.len()
                    }
                    Err(_) => return Err(TOO_LARGE),
                };
                frame.truncate(8 + len);
                return Ok(frame);
            })*
            Err(("command.not_found", "Unknown command"))
        }
    };
}
include!("commands.rs");

fn invoke(input: &[u8]) -> Vec<u8> {
    match std::panic::catch_unwind(|| dispatch(input)) {
        Ok(result) => result.unwrap_or_else(error_frame),
        Err(payload) => {
            if let Err(nested) =
                std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| drop(payload)))
            {
                std::mem::forget(nested);
            }
            error_frame(("internal", "Rust handler panicked"))
        }
    }
}

#[repr(C)]
pub struct Frame {
    pub data: *mut u8,
    pub len: usize,
}

impl From<Vec<u8>> for Frame {
    fn from(bytes: Vec<u8>) -> Self {
        let len = bytes.len();
        let data = Box::into_raw(bytes.into_boxed_slice()).cast();
        Self { data, len }
    }
}

/// # Safety
/// `data` must remain readable and immutable for `len` bytes until return.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn unikit_static_invoke(data: *const u8, len: usize) -> Frame {
    if len > LIMIT {
        return error_frame(TOO_LARGE).into();
    }
    if data.is_null() || len == 0 {
        return error_frame(INVALID).into();
    }
    invoke(unsafe { std::slice::from_raw_parts(data, len) }).into()
}

/// # Safety
/// Release each frame returned by this library exactly once, with its original length.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn unikit_static_free(frame: Frame) {
    if !frame.data.is_null() {
        let slice = std::ptr::slice_from_raw_parts_mut(frame.data, frame.len);
        drop(unsafe { Box::from_raw(slice) });
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn unikit_static_contract() -> Frame {
    let hash: &[u8; 64] = include_bytes!(concat!(env!("OUT_DIR"), "/contract.hash"));
    hash.to_vec().into()
}
