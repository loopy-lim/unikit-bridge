//! Runnable resident state + generated TypeScript client: examples/resident-tree/run.mjs.
#[path = "support/resident_tree_model.rs"]
mod model;
use serde_json::{Value, json};
use std::io::{BufRead, Write};

fn main() -> unikit_bridge::Result<()> {
    let package = model::package();
    if std::env::args().nth(1).as_deref() == Some("schema") {
        print!("{}", package.generate_typescript()?.schema_json);
        return Ok(());
    }
    let mut stdin = std::io::stdin().lock();
    let mut stdout = std::io::stdout().lock();
    let mut bytes = Vec::new();
    loop {
        bytes.clear();
        // Read through a bounded reader; oversized lines terminate this owned process.
        let read =
            std::io::Read::take(&mut stdin, 2 * 1024 * 1024 + 1).read_until(b'\n', &mut bytes)?;
        if read == 0 {
            break;
        }
        if read > 2 * 1024 * 1024 {
            return Err(unikit_bridge::UnikitError::invalid_args(
                "request too large",
            ));
        }
        let mut request: Value =
            serde_json::from_slice(&bytes).map_err(unikit_bridge::UnikitError::invalid_args)?;
        let args = request.get_mut("args").map(Value::take).unwrap_or_default();
        let command = request["command"].as_str().unwrap_or("");
        let result = if command == "__unikit_contract" {
            Ok(json!(package.generate_typescript()?.contract_hash))
        } else {
            match (command, args) {
                ("__batch", Value::Array(entries)) if entries.len() <= 1024 => entries
                    .into_iter()
                    .map(|mut entry| {
                        let args = entry.get_mut("args").map(Value::take).unwrap_or_default();
                        package.invoke_json(entry["command"].as_str().unwrap_or(""), args)
                    })
                    .collect::<unikit_bridge::Result<Vec<_>>>()
                    .map(Value::Array),
                ("__batch", _) => Err(unikit_bridge::UnikitError::invalid_args("invalid batch")),
                (_, args) => package.invoke_json(command, args),
            }
        };
        let response = match result {
            Ok(value) => json!({"id":request["id"],"ok":true,"result":value}),
            Err(error) => {
                json!({"id":request["id"],"ok":false,"error":serde_json::to_string(&error).map_err(unikit_bridge::UnikitError::internal)?})
            }
        };
        serde_json::to_writer(&mut stdout, &response)
            .map_err(unikit_bridge::UnikitError::internal)?;
        stdout.write_all(b"\n")?;
        stdout.flush()?;
    }
    Ok(())
}
