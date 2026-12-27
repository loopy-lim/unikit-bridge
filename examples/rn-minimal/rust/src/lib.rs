mod bridge;

#[cfg(test)]
mod tests {
    use super::bridge::*;
    mod ids {
        include!(concat!(env!("OUT_DIR"), "/ids.rs"));
    }

    fn take(frame: Frame) -> Vec<u8> {
        let bytes = unsafe { std::slice::from_raw_parts(frame.data, frame.len) }.to_vec();
        unsafe { unikit_static_free(frame) };
        bytes
    }

    fn invoke(input: &[u8]) -> Vec<u8> {
        take(unsafe { unikit_static_invoke(input.as_ptr(), input.len()) })
    }

    fn call(id: u16, args: &[u8]) -> Vec<u8> {
        invoke(&[&id.to_le_bytes()[..], args].concat())
    }

    fn error(frame: &[u8]) -> &str {
        assert_eq!(frame[..8], [0; 8]);
        let n = u16::from_le_bytes([frame[8], frame[9]]) as usize;
        assert_eq!(frame.len(), 10 + n);
        let (code, _): (&str, &str) = postcard::from_bytes(&frame[10..]).unwrap();
        code
    }

    #[test]
    fn static_contract_and_postcard_responses() {
        let hash = take(unikit_static_contract());
        assert_eq!(hash.len(), 64);
        assert!(hash.iter().all(u8::is_ascii_hexdigit));
        assert_eq!(call(ids::add, &[84, 116]), [1, 0, 0, 0, 0, 0, 0, 0, 200, 1]);
        assert_eq!(call(ids::multiply, &[5, 4])[8], 11);
        assert_eq!(call(ids::even, &[12])[8], 1);
        assert_eq!(error(&call(ids::divide, &[2, 0])), "math.zero_divisor");
        assert_eq!(
            error(&call(ids::add, &[254, 255, 255, 255, 15, 2])),
            "math.overflow"
        );
    }

    #[test]
    fn rejects_invalid_frames_before_dispatch() {
        for bytes in [&[][..], &[1], &[1, 0, 128]] {
            assert_eq!(error(&invoke(bytes)), "command.invalid_args");
        }
        assert_eq!(error(&call(ids::add, &[2, 4, 0])), "command.invalid_args");
        assert_eq!(error(&call(ids::even, &[255; 5])), "command.invalid_args");
        assert_eq!(error(&invoke(&[255, 255])), "command.not_found");
        let limit = if cfg!(feature = "chunks") { 65568 } else { 128 };
        assert_eq!(error(&invoke(&vec![0xff; limit])), "command.not_found");
        assert_eq!(error(&invoke(&vec![0xff; limit + 1])), "payload.too_large");
    }

    #[cfg(feature = "panic-probe")]
    #[test]
    fn panic_then_success() {
        assert_eq!(error(&call(ids::panic_probe, &[0])), "internal");
        assert_eq!(call(ids::add, &[2, 4])[8], 6);
    }

    #[cfg(feature = "text")]
    #[test]
    fn text_roundtrip() {
        let bytes = [3, 0xed, 0x95, 0x9c];
        assert_eq!(call(ids::echo_text, &bytes)[8..], bytes);
        assert_eq!(
            error(&call(ids::echo_text, &[1, 0xff])),
            "command.invalid_args"
        );
    }

    #[cfg(feature = "chunks")]
    #[test]
    fn chunk_boundary() {
        let mut input = vec![0x80, 0x80, 4];
        input.extend((0..65536).map(|n| n as u8));
        assert_eq!(call(ids::echo_chunk, &input)[8..], input);
        input[0] += 1;
        input.push(0);
        assert_eq!(error(&call(ids::echo_chunk, &input)), "payload.too_large");
    }
}
