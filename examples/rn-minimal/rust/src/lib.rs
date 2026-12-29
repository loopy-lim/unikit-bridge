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

    fn batch(inputs: &[&[u8]]) -> Vec<Vec<u8>> {
        let mut frames: Vec<_> = inputs
            .iter()
            .map(|bytes| Frame {
                data: bytes.as_ptr().cast_mut(),
                len: bytes.len(),
            })
            .collect();
        let output = take(unsafe { unikit_static_invoke_batch(frames.as_mut_ptr(), frames.len()) });
        let mut remaining = output.as_slice();
        let responses = frames
            .iter()
            .map(|frame| {
                let (response, tail) = remaining.split_at(frame.len);
                remaining = tail;
                response.to_vec()
            })
            .collect();
        assert!(remaining.is_empty());
        responses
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

    #[test]
    fn ordered_batch_with_independent_failures() {
        let add = [&ids::add.to_le_bytes()[..], &[2, 4]].concat();
        let divide = [&ids::divide.to_le_bytes()[..], &[2, 0]].concat();
        let invalid = vec![0; 65569];
        let requests: [&[u8]; 5] = [&add, &divide, &[], &invalid, &add];
        assert_eq!(batch(&requests), requests.map(invoke));
        assert_eq!(batch(&[add.as_slice(); 64]), vec![invoke(&add); 64]);
        for count in [0, 65] {
            let mut frames = [const {
                Frame {
                    data: std::ptr::null_mut(),
                    len: 0,
                }
            }; 65];
            let result = unsafe { unikit_static_invoke_batch(frames.as_mut_ptr(), count) };
            assert!(result.data.is_null());
            assert_eq!(result.len, 0);
        }
    }

    #[cfg(feature = "panic-probe")]
    #[test]
    fn panic_then_success() {
        assert_eq!(error(&call(ids::panic_probe, &[0])), "internal");
        assert_eq!(call(ids::add, &[2, 4])[8], 6);
        let add = [&ids::add.to_le_bytes()[..], &[2, 4]].concat();
        let panic = [&ids::panic_probe.to_le_bytes()[..], &[0]].concat();
        let responses = batch(&[&add, &panic, &add]);
        assert_eq!(responses[0], invoke(&add));
        assert_eq!(error(&responses[1]), "internal");
        assert_eq!(responses[2], invoke(&add));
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
        let echo = [&ids::echo_chunk.to_le_bytes()[..], &input].concat();
        let add = [&ids::add.to_le_bytes()[..], &[2, 4]].concat();
        let requests: [&[u8]; 3] = [&add, &echo, &add];
        assert_eq!(batch(&requests), requests.map(invoke));
        input[0] += 1;
        input.push(0);
        assert_eq!(error(&call(ids::echo_chunk, &input)), "payload.too_large");
    }
}
