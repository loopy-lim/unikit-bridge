pub(crate) fn decode_tier3_json(payload: &[u8]) -> Result<Value> {
    let body = payload.get(2..).ok_or_else(|| {
        UnikitError::invalid_args("frame tier3: payload too short for command_id")
    })?;
    let json = std::str::from_utf8(body)
        .map_err(|_| UnikitError::invalid_args("frame tier3: invalid UTF-8"))?;
    serde_json::from_str(json)
        .map_err(|e| UnikitError::invalid_args(format!("frame tier3: JSON parse failed: {e}")))
}

pub(crate) fn encode_tier3_json(value: &Value) -> Result<Vec<u8>> {
    let mut response = vec![0; 8];
    response[0] = 1;
    serde_json::to_writer(&mut response, value).map_err(UnikitError::internal)?;
    let limit = crate::limits::max_payload_bytes();
    if response.len() > limit {
        return Err(UnikitError::payload_too_large(response.len(), limit));
    }
    let len = (response.len() - 8) as u32;
    response[4..8].copy_from_slice(&len.to_le_bytes());
    Ok(response)
}
