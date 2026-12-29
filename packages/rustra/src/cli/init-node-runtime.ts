/** Stdio protocol shared by the scaffold's one-shot and persistent Node hosts. */
export function renderInitNodeRuntime(minimal = false): string {
  return `use serde_json::{json, Value};
use std::io::{BufRead, Read, Write};

fn main() -> unikit_bridge::Result<()> {
    match std::env::args().nth(1).as_deref() {
        Some("invoke") => return run_invoke_stdio(),
        Some("serve") => return run_serve_stdio(),
        _ => {}
    }
    ${
      minimal
        ? 'println!("{}", unikit_app::package().invoke_json("add", json!([20, 22]))?);'
        : `let result = unikit_app::package().invoke_json("echo", json!({ "message": "hello from unikit" }))?;
    println!("{}", result["message"].as_str().unwrap_or_default());`
    }
    Ok(())
}

fn run_invoke_stdio() -> unikit_bridge::Result<()> {
    let mut input = String::new();
    std::io::stdin().take(1024 * 1024).read_to_string(&mut input)?;
    let response = invoke_response(&unikit_app::package(), &input);
    serde_json::to_writer(std::io::stdout(), &response).map_err(unikit_bridge::UnikitError::internal)?;
    Ok(())
}

const MAX_LINE_BYTES: u64 = 16 * 1024 * 1024;

fn run_serve_stdio() -> unikit_bridge::Result<()> {
    let package = unikit_app::package();
    let mut stdin = std::io::stdin().lock();
    let mut stdout = std::io::BufWriter::new(std::io::stdout().lock());
    let mut line = String::new();
    let mut frame = Vec::new();
    while let Some(&first) = stdin.fill_buf()?.first() {
        if first == 0 {
            stdin.consume(1);
            serve_frames(&package, &mut stdin, &mut stdout, &mut frame)?;
        } else {
            line.clear();
            (&mut stdin).take(MAX_LINE_BYTES + 1).read_line(&mut line)?;
            if line.len() as u64 > MAX_LINE_BYTES { return Err(unikit_bridge::UnikitError::invalid_args("line too large")); }
            if line.trim().is_empty() { continue; }
            let response = invoke_response(&package, &line);
            write_json(&mut stdout, &response)?;
        }
        stdout.flush()?;
    }
    Ok(())
}

fn write_json(out: &mut impl Write, response: &Value) -> unikit_bridge::Result<()> {
    serde_json::to_writer(&mut *out, response).map_err(unikit_bridge::UnikitError::internal)?;
    out.write_all(b"\\n")?;
    Ok(())
}

fn serve_frames(
    package: &unikit_bridge::Package,
    input: &mut impl Read,
    out: &mut impl Write,
    frame: &mut Vec<u8>,
) -> unikit_bridge::Result<()> {
    const MAX_FRAME: usize = 1024 * 1024;
    let mut count = [0; 2];
    input.read_exact(&mut count)?;
    let count = u16::from_le_bytes(count);
    if !(1..=256).contains(&count) {
        return Err(unikit_bridge::UnikitError::invalid_args("invalid frame count"));
    }
    let limit = if count == 1 { MAX_FRAME } else { 256 };
    let mut response = [0u8; 256];
    for _ in 0..count {
        let mut id = [0; 4];
        let mut size = [0; 4];
        input.read_exact(&mut id)?;
        input.read_exact(&mut size)?;
        let len = u32::from_le_bytes(size) as usize;
        if !(2..=limit).contains(&len) {
            return Err(unikit_bridge::UnikitError::invalid_args("invalid frame size"));
        }
        frame.resize(len, 0);
        input.read_exact(frame)?;
        let error = match package.invoke_frame_into(frame, &mut response[9..]) {
            Ok(unikit_bridge::DirectResponse::Written(n)) => {
                response[1..5].copy_from_slice(&id);
                response[5..9].copy_from_slice(&(n as u32).to_le_bytes());
                out.write_all(&response[..9 + n])?;
                continue;
            }
            Ok(unikit_bridge::DirectResponse::Buffered(reply)) if reply.len() <= MAX_FRAME + 8 => {
                out.write_all(&[0])?;
                out.write_all(&id)?;
                out.write_all(&(reply.len() as u32).to_le_bytes())?;
                out.write_all(&reply)?;
                continue;
            }
            Ok(unikit_bridge::DirectResponse::Buffered(reply)) => unikit_bridge::UnikitError::payload_too_large(reply.len(), MAX_FRAME + 8),
            Err(error) => error,
        };
        let mut response = error_response(error);
        response["id"] = Value::from(u32::from_le_bytes(id));
        write_json(out, &response)?;
    }
    Ok(())
}

fn invoke_response(package: &unikit_bridge::Package, input: &str) -> Value {
    let mut request: Value = match serde_json::from_str(input) {
        Ok(request) => request,
        Err(error) => {
            #[derive(serde::Deserialize)]
            struct RequestId { id: u64 }
            let mut response = error_response(unikit_bridge::UnikitError::invalid_args(error));
            if let Ok(request) = serde_json::from_str::<RequestId>(input) {
                response["id"] = Value::from(request.id);
            }
            return response;
        }
    };
    let result = handle_request(package, &mut request);
    correlated_response(&request, result)
}

fn correlated_response(request: &Value, result: unikit_bridge::Result<Value>) -> Value {
    let mut response = result.unwrap_or_else(error_response);
    if let Some(id) = request.get("id") { response["id"] = id.clone(); }
    response
}

fn success_response(value: Value) -> Value {
    let mut response = json!({ "ok": true });
    response["result"] = value;
    response
}

fn error_response(error: unikit_bridge::UnikitError) -> Value {
    let detail = serde_json::to_string(&error).unwrap_or_else(|_| error.to_string());
    json!({ "ok": false, "error": detail })
}

fn handle_request(package: &unikit_bridge::Package, request: &mut Value) -> unikit_bridge::Result<Value> {
    let command = request.get("command").and_then(Value::as_str)
        .ok_or_else(|| unikit_bridge::UnikitError::invalid_args("missing command"))?;
    if command == "__unikit_contract" {
        return Ok(json!({ "ok": true, "result": package.generate_typescript()?.contract_hash }));
    }
    if command == "__unikit_capabilities" {
        return Ok(json!({ "ok": true, "result": {
            "events": "polling", "batch": "invoke-v1", "autoBatch": "settled-v1",
            "maxLineBytes": MAX_LINE_BYTES, "frame": "mixed-v1"
        } }));
    }
    if command == "__drainEvents" {
        let events: Vec<Value> = package.event_bus().take_pending_events().into_iter().map(|event| {
            let payload: Value = serde_json::from_str(&event.payload).unwrap_or(Value::String(event.payload));
            json!({ "name": event.name, "payload": payload })
        }).collect();
        return Ok(json!({ "ok": true, "events": events }));
    }
    let settled = command == "__unikit_batch_settled";
    let result = if settled || command == "__unikit_batch" {
        let entries = request.get_mut("args").and_then(Value::as_array_mut)
            .ok_or_else(|| unikit_bridge::UnikitError::invalid_args("expected batch entries"))?;
        let mut results = Vec::with_capacity(entries.len());
        let mut first_error = None;
        for entry in entries {
            let outcome = invoke_command(package, entry);
            if settled {
                results.push(correlated_response(entry, outcome.map(success_response)));
                continue;
            }
            match outcome {
                Ok(value) => results.push(value),
                Err(error) => { first_error.get_or_insert(error); }
            }
        }
        if let Some(error) = first_error { return Err(error); }
        Value::Array(results)
    } else {
        invoke_command(package, request)?
    };
    Ok(success_response(result))
}

fn invoke_command(package: &unikit_bridge::Package, request: &mut Value) -> unikit_bridge::Result<Value> {
    let args = request.get_mut("args").map(Value::take).unwrap_or_else(|| json!({}));
    let command = request.get("command").and_then(Value::as_str)
        .ok_or_else(|| unikit_bridge::UnikitError::invalid_args("missing command"))?;
    package.invoke_json(command, args)
}
`;
}
