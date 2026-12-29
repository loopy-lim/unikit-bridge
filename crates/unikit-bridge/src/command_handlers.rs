fn checked_frame_response_len(body_len: usize) -> crate::Result<usize> {
    let total = 8usize.saturating_add(body_len);
    let limit = crate::limits::max_payload_bytes();
    if total > limit {
        return Err(UnikitError::payload_too_large(total, limit));
    }
    Ok(total)
}

fn complex_decode_input<I, O, F>(
    input_codec: &CompiledComplex,
    direct: bool,
    payload: &[u8],
    limits: ComplexCodecLimits,
    handler: &F,
) -> crate::Result<O>
where
    I: DeserializeOwned + 'static,
    O: Serialize + 'static,
    F: Fn(I) -> crate::Result<O> + Send + Sync + 'static,
{
    if direct {
        let input: I = input_codec.decode_direct(&payload[2..], limits)?;
        handler(input)
    } else {
        let input_value = input_codec.decode(&payload[2..], limits)?;
        let input: I = serde_json::from_value(input_value)
            .map_err(|e| UnikitError::invalid_args(format!("complex decode: {e}")))?;
        handler(input)
    }
}

fn complex_encode_response<O: Serialize>(
    codec: &CompiledComplex,
    output: &O,
    direct: bool,
    limits: ComplexCodecLimits,
) -> crate::Result<Vec<u8>> {
    const HEADER: [u8; 8] = [1, 0, 0, 0, 0, 0, 0, 0];
    let response = if direct {
        codec.encode_direct_prefixed(output, &HEADER, limits)?
    } else {
        let value = serde_json::to_value(output)
            .map_err(|e| UnikitError::internal(format!("complex encode: {e}")))?;
        codec.encode_prefixed(&value, &HEADER, limits)?
    };
    if response.len() > limits.max_payload_bytes {
        return Err(UnikitError::payload_too_large(
            response.len(),
            limits.max_payload_bytes,
        ));
    }
    Ok(response)
}
