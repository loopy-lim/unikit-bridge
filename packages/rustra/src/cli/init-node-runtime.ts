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

fn run_serve_stdio() -> unikit_bridge::Result<()> {
    let package = unikit_app::package();
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout().lock();
    for line in stdin.lock().lines() {
        let line = line?;
        if line.trim().is_empty() { continue; }
        let response = invoke_response(&package, &line);
        serde_json::to_writer(&mut stdout, &response).map_err(unikit_bridge::UnikitError::internal)?;
        stdout.write_all(b"\\n")?;
        stdout.flush()?;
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
            "events": "polling", "batch": "invoke-v1", "autoBatch": "settled-v1"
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
