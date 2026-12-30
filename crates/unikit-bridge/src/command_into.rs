#[inline(always)]
fn postcard_input<I: DeserializeOwned>(payload: &[u8], strict_args: bool) -> crate::Result<I> {
    let body = payload
        .get(2..)
        .ok_or_else(|| UnikitError::invalid_args("frame: payload too short"))?;
    let (input, remaining) = postcard::take_from_bytes(body)
        .map_err(|e| UnikitError::invalid_args(format!("postcard decode: {e}")))?;
    if strict_args && !remaining.is_empty() {
        return Err(UnikitError::invalid_args(
            "postcard decode: trailing argument bytes",
        ));
    }
    Ok(input)
}

#[inline(always)]
fn postcard_response<O: Serialize>(output: &O) -> crate::Result<Vec<u8>> {
    let mut small = [0u8; 32];
    match postcard::to_slice(output, &mut small[8..]) {
        Ok(body) => {
            let total = checked_frame_response_len(body.len())?;
            small[0] = 1;
            return Ok(small[..total].to_vec());
        }
        Err(postcard::Error::SerializeBufferFull) => {}
        Err(e) => return Err(UnikitError::internal(format!("postcard encode: {e}"))),
    }
    sized_postcard_response(output)
}

#[inline(never)]
fn sized_postcard_response<O: Serialize>(output: &O) -> crate::Result<Vec<u8>> {
    let encoded_len = postcard::experimental::serialized_size(output)
        .map_err(|e| UnikitError::internal(format!("postcard encode: {e}")))?;
    let mut response = Vec::with_capacity(checked_frame_response_len(encoded_len)?);
    response.resize(8, 0);
    response[0] = 1;
    let response = postcard::to_extend(output, response)
        .map_err(|e| UnikitError::internal(format!("postcard encode: {e}")))?;
    checked_frame_response_len(response.len() - 8)?;
    Ok(response)
}

#[test]
fn buffered_response_checks_actual_size_after_serialization() {
    struct Growing(std::cell::Cell<bool>);
    impl Serialize for Growing {
        fn serialize<S: serde::Serializer>(
            &self,
            serializer: S,
        ) -> std::result::Result<S::Ok, S::Error> {
            if self.0.replace(true) {
                serializer.serialize_bytes(&vec![0; crate::limits::max_payload_bytes()])
            } else {
                serializer.serialize_u8(0)
            }
        }
    }
    assert!(sized_postcard_response(&Growing(std::cell::Cell::new(false))).is_err());
}

#[test]
fn small_responses_encode_once_and_overflow_preserves_the_frame() -> crate::Result<()> {
    use std::cell::Cell;

    struct Counted<'a>(&'a Cell<usize>, &'a [u8]);

    impl Serialize for Counted<'_> {
        fn serialize<S: serde::Serializer>(
            &self,
            serializer: S,
        ) -> std::result::Result<S::Ok, S::Error> {
            self.0.set(self.0.get() + 1);
            serializer.serialize_bytes(self.1)
        }
    }

    for len in [0, 1, 23, 24, 4096] {
        let bytes = vec![0xab; len];
        let calls = Cell::new(0);
        let response = postcard_response(&Counted(&calls, &bytes))?;
        if len <= 23 {
            assert_eq!(calls.get(), 1);
        }
        assert_eq!(&response[..8], &[1, 0, 0, 0, 0, 0, 0, 0]);
        assert_eq!(
            postcard::from_bytes::<&[u8]>(&response[8..]),
            Ok(bytes.as_slice())
        );
    }
    Ok(())
}

fn build_frame_into_handler<I, O, F>(
    command: &Command,
    handler: &Arc<F>,
    route: FrameRoute,
) -> Option<BinIntoHandler>
where
    I: DeserializeOwned + 'static,
    O: Serialize + 'static,
    F: Fn(I) -> crate::Result<O> + Send + Sync + 'static,
{
    // caller-buffer into-handler — postcard 코덱 명령에 더해 complex binary
    // 라우트 명령도 생성한다. complex 출력은 bounded writer로 caller 버퍼에
    // 직접 기록되고, 버퍼 부족은 기존 `DirectResponse::Buffered` 폴백(할당 경로)
    // 으로 흘러간다.
    // Tier 3 명령은 애초에 binary fast-path 가 없으므로 여전히 None.
    let frame_into_handler: Option<BinIntoHandler> = if matches!(route, FrameRoute::Json) {
        None
    } else if matches!(route, FrameRoute::Postcard) {
        let strict_args = command.function_args.is_some();
        let handler_into = handler.clone();
        Some(Arc::new(move |payload: &[u8], target: &mut [u8]| {
            let output = handler_into(postcard_input(payload, strict_args)?)?;

            // Try-first: caller 버퍼에 바로 직렬화를 시도한다. 대부분의 응답은
            // 여기서 한 번의 패스로 끝난다 — 이전의 serialized_size 선행 패스
            // (크기 계산 + 실직렬화 = 2패스)를 없앤다. postcard의 Slice flavor
            // 는 부족하면 SerializeBufferFull 로 실패하고 &output 은 소모되지
            // 않으므로(1.1.3 flavors.rs — 부분 기록은 있으나 폴백이 전체 재기록)
            // 폴백에서 to_extend 로 온전히 다시 쓴다.
            let available = target.len().min(crate::limits::max_payload_bytes());
            if available >= 8 {
                target[..8].fill(0);
                target[0] = 1;
                match postcard::to_slice(&output, &mut target[8..available]) {
                    Ok(written) => {
                        return Ok(DirectResponse::Written(8 + written.len()));
                    }
                    Err(postcard::Error::SerializeBufferFull) => {}
                    Err(e) => return Err(UnikitError::internal(format!("postcard encode: {e}"))),
                }
            }

            // 큰 응답은 현재 output을 정확히 한 번 직렬화해 캐시에 넘긴다.
            // 핸들러를 재실행하지 않으므로 비멱등 command도 안전하다.
            sized_postcard_response(&output).map(DirectResponse::Buffered)
        }))
    } else {
        let (input_codec, output_codec) = CompiledComplex::pair(
            &command.input_schema,
            &command.output_schema,
            &command.definitions,
        );
        let direct = input_codec.serde_direct() && output_codec.serde_direct();
        let handler_into = handler.clone();
        Some(Arc::new(move |payload: &[u8], target: &mut [u8]| {
            if payload.len() < 2 {
                return Err(UnikitError::invalid_args("frame: payload too short"));
            }
            let limits = ComplexCodecLimits {
                max_payload_bytes: crate::limits::max_payload_bytes(),
                ..ComplexCodecLimits::DEFAULT
            };
            let output = complex_decode_input::<I, O, F>(
                &input_codec,
                direct,
                payload,
                limits,
                &handler_into,
            )?;

            // Try-first: 8B 응답 header를 깔고 body를 caller 버퍼에 직접 인코딩.
            // 실패(버퍼 overflow, 인코딩 에러 모두)면 아래 heap 경로가 같은 값을
            // 다시 인코딩해 Buffered 폴백 또는 동일 에러를 반환한다 — 인코딩이
            // 결정론이므로 결과가 같고, 핸들러는 재실행되지 않는다(비멱등 안전).
            if target.len() >= 8 {
                target[..8].fill(0);
                target[0] = 1;
                let body_len = if direct {
                    output_codec.encode_direct_into(&output, &mut target[8..], limits)
                } else {
                    serde_json::to_value(&output)
                        .map_err(|e| UnikitError::internal(format!("complex encode: {e}")))
                        .and_then(|output_value| {
                            output_codec.encode_into(&output_value, &mut target[8..], limits)
                        })
                };
                if let Ok(body_len) = body_len {
                    let response_len = 8 + body_len;
                    if response_len <= limits.max_payload_bytes {
                        return Ok(DirectResponse::Written(response_len));
                    }
                    // 헤더 포함 총량이 한도를 넘으면 heap 경로의
                    // payload_too_large 검사가 malloc 경로와 동일한 에러를 만든다.
                }
            }

            let response = complex_encode_response(&output_codec, &output, direct, limits)?;
            Ok(DirectResponse::Buffered(response))
        }))
    };

    frame_into_handler
}
