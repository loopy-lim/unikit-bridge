fn raw_scalar_kind(schema: &Value) -> Option<RawFieldKind> {
    let format = schema.get("format").and_then(Value::as_str);
    match schema.get("type")?.as_str()? {
        "integer" => match format {
            Some("uint8" | "uint16" | "uint32" | "uint64") => Some(RawFieldKind::Uvar),
            _ => Some(RawFieldKind::Zigzag),
        },
        "number" => Some(RawFieldKind::F64),
        "boolean" => Some(RawFieldKind::Bool),
        _ => None,
    }
}

fn raw_signature(
    input: &Value,
    output: &Value,
) -> Option<(Vec<RawFieldKind>, Option<RawFieldKind>)> {
    let props = input.get("properties")?.as_object()?;
    if !(1..=3).contains(&props.len()) {
        return None;
    }
    let mut kinds = Vec::with_capacity(props.len());
    for schema in props.values() {
        let kind = raw_scalar_kind(schema)?;
        kinds.push(
            if kind == RawFieldKind::F64
                && schema.get("format").and_then(Value::as_str) == Some("float")
            {
                RawFieldKind::F32
            } else {
                kind
            },
        );
    }
    let output_kind = match output.get("properties").and_then(Value::as_object) {
        Some(props) if props.len() > 1 => return None,
        Some(props) if props.len() == 1 => Some(raw_scalar_kind(props.values().next()?)?),
        _ => None,
    };
    Some((kinds, output_kind))
}

fn encode_raw_slots<'a>(
    slots: &[u64],
    kinds: &[RawFieldKind],
    body: &'a mut [u8; 32],
) -> crate::Result<&'a [u8]> {
    if slots.len() != kinds.len() {
        return Err(UnikitError::invalid_args(format!(
            "raw invoke: expected {} slots, got {}",
            kinds.len(),
            slots.len()
        )));
    }
    let mut w = 0;
    for (&slot, kind) in slots.iter().zip(kinds) {
        match kind {
            RawFieldKind::Zigzag | RawFieldKind::Uvar => {
                let mut v = if *kind == RawFieldKind::Zigzag {
                    let signed = slot as i64;
                    ((signed << 1) ^ (signed >> 63)) as u64
                } else {
                    slot
                };
                while v >= 128 {
                    body[w] = v as u8 | 0x80;
                    w += 1;
                    v >>= 7;
                }
                body[w] = v as u8;
                w += 1;
            }
            RawFieldKind::F64 => {
                body[w..w + 8].copy_from_slice(&slot.to_le_bytes());
                w += 8;
            }
            RawFieldKind::F32 => {
                let f = crate::frame_codec::f64_from_u64(slot) as f32;
                body[w..w + 4].copy_from_slice(&f.to_le_bytes());
                w += 4;
            }
            RawFieldKind::Bool => {
                body[w] = u8::from(slot != 0);
                w += 1;
            }
        }
    }
    Ok(&body[..w])
}

fn build_raw_handler<I, O, F>(
    input_schema: &Value,
    output_schema: &Value,
    handler: &Arc<F>,
) -> (Option<RawHandler>, Vec<RawFieldKind>)
where
    I: DeserializeOwned + 'static,
    O: Serialize + 'static,
    F: Fn(I) -> crate::Result<O> + Send + Sync + 'static,
{
    let Some((kinds, output_kind)) = raw_signature(input_schema, output_schema) else {
        return (None, Vec::new());
    };
    let input_kinds = kinds.clone();
    let handler = Arc::clone(handler);
    let raw: RawHandler = Arc::new(move |slots: &[u64]| {
        let mut body = [0u8; 32];
        let input: I = postcard::from_bytes(encode_raw_slots(slots, &kinds, &mut body)?)
            .map_err(|e| UnikitError::invalid_args(format!("raw invoke decode: {e}")))?;
        let output = handler(input)?;
        let Some(out_kind) = output_kind else {
            return Ok(0);
        };
        let mut out_buf = [0u8; 16];
        let encoded = postcard::to_slice(&output, &mut out_buf)
            .map_err(|e| UnikitError::internal(format!("raw invoke encode: {e}")))?;
        if encoded.is_empty() {
            return Err(UnikitError::internal("raw invoke: empty output wire"));
        }
        decode_raw_output(encoded, out_kind)
    });
    (Some(raw), input_kinds)
}
