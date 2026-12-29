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

fn error_frame(output: &mut Vec<u8>, error: Error) {
    let mut frame = [0; 128];
    let Ok(body) = postcard::to_slice(&error, &mut frame[10..]) else {
        return error_frame(output, TOO_LARGE);
    };
    let len = body.len() as u16;
    frame[8..10].copy_from_slice(&len.to_le_bytes());
    output.extend_from_slice(&frame[..10 + usize::from(len)]);
}

#[cfg(feature = "chunks")]
struct Bounded<'a> {
    output: &'a mut Vec<u8>,
    end: usize,
}

#[cfg(feature = "chunks")]
impl postcard::ser_flavors::Flavor for Bounded<'_> {
    type Output = ();

    fn try_push(&mut self, byte: u8) -> postcard::Result<()> {
        if self.output.len() == self.end {
            return Err(postcard::Error::SerializeBufferFull);
        }
        self.output.push(byte);
        Ok(())
    }

    fn try_extend(&mut self, bytes: &[u8]) -> postcard::Result<()> {
        if bytes.len() > self.end - self.output.len() {
            return Err(postcard::Error::SerializeBufferFull);
        }
        self.output.extend_from_slice(bytes);
        Ok(())
    }

    fn finalize(self) -> postcard::Result<()> {
        Ok(())
    }
}

macro_rules! commands {
    ($($(#[cfg($cfg:meta)])? fn $name:ident($($arg:ident: $ty:ty),*) -> $out:ty $body:block)*) => {
        $($(#[cfg($cfg)])? fn $name($($arg: $ty),*) -> Result<$out, Error> $body)*

        fn dispatch(input: &[u8], output: &mut Vec<u8>) -> Result<(), Error> {
            let [lo, hi, args @ ..] = input else { return Err(INVALID) };
            let id = u16::from_le_bytes([*lo, *hi]);
            mod ids { include!(concat!(env!("OUT_DIR"), "/ids.rs")); }
            $($(#[cfg($cfg)])? if id == ids::$name {
                let (($($arg,)*), tail) = postcard::take_from_bytes::<($($ty,)*)>(args)
                    .map_err(|_| INVALID)?;
                if !tail.is_empty() { return Err(INVALID); }
                let value = $name($($arg),*)?;
                #[cfg(not(feature = "chunks"))]
                {
                    let mut frame = [0; LIMIT];
                    frame[0] = 1;
                    let len = postcard::to_slice(&value, &mut frame[8..]).map_err(|_| TOO_LARGE)?.len();
                    output.extend_from_slice(&frame[..8 + len]);
                }
                #[cfg(feature = "chunks")]
                {
                    let end = output.len() + LIMIT;
                    output.reserve((args.len() + 8).min(LIMIT));
                    output.extend_from_slice(&1u64.to_le_bytes());
                    postcard::serialize_with_flavor(&value, Bounded { output, end })
                        .map_err(|_| TOO_LARGE)?;
                }
                return Ok(());
            })*
            Err(("command.not_found", "Unknown command"))
        }
    };
}
include!("commands.rs");

unsafe fn append(output: &mut Vec<u8>, data: *const u8, len: usize) {
    if len > LIMIT {
        return error_frame(output, TOO_LARGE);
    }
    if data.is_null() || len == 0 {
        return error_frame(output, INVALID);
    }
    let input = unsafe { std::slice::from_raw_parts(data, len) };
    let start = output.len();
    let error =
        match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| dispatch(input, output))) {
            Ok(Ok(())) => return,
            Ok(Err(error)) => error,
            Err(payload) => {
                if let Err(nested) =
                    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| drop(payload)))
                {
                    std::mem::forget(nested);
                }
                ("internal", "Rust handler panicked")
            }
        };
    output.truncate(start);
    error_frame(output, error);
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
    let mut output = Vec::new();
    unsafe { append(&mut output, data, len) };
    output.into()
}

#[unsafe(no_mangle)]
pub(super) unsafe extern "C" fn unikit_static_invoke_batch(
    frames: *mut Frame,
    count: usize,
) -> Frame {
    if frames.is_null() || !(1..=64).contains(&count) {
        return Frame {
            data: std::ptr::null_mut(),
            len: 0,
        };
    }
    let mut output = Vec::with_capacity(count * 16);
    for frame in unsafe { std::slice::from_raw_parts_mut(frames, count) } {
        let start = output.len();
        unsafe { append(&mut output, frame.data, frame.len) };
        frame.len = output.len() - start;
    }
    output.into()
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
