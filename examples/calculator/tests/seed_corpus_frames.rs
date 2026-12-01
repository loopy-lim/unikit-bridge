use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Value, json};
use unikit_bridge::{Package, encode_frame_error};
use unikit_calculator_example::{
    AddNumbersInput, MultiplyInput, add_numbers, calculator_package, multiply,
};

const SEEDS_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../fuzz/seeds");
const FIXTURE_PATH: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../fuzz/seed-frames.json");
const UPDATE_ENV: &str = "UNIKIT_UPDATE_SEED_FRAMES";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Outcome {
    outcome: &'static str,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    code: Option<String>,
    response: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    input: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    value: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    canonical: Option<bool>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SeedEntry {
    seed: String,
    command: &'static str,
    original: Outcome,
    truncated: Outcome,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Fixture {
    schema_version: u32,
    seeds: Vec<SeedEntry>,
}

fn hexlify(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn f64_bits(value: f64) -> String {
    format!("{:016x}", value.to_bits())
}

fn command_name(command_id: u16) -> Option<&'static str> {
    match command_id {
        1 => Some("addNumbers"),
        2 => Some("multiply"),
        _ => None,
    }
}

fn typed_add_numbers(body: &[u8]) -> Option<(Value, Value)> {
    let AddNumbersInput { a, b } = postcard::from_bytes::<AddNumbersInput>(body).ok()?;
    let output = add_numbers(AddNumbersInput { a, b }).ok()?;
    Some((
        json!({ "a": a.to_string(), "b": b.to_string() }),
        json!({ "i64": output.value.to_string() }),
    ))
}

fn typed_multiply(body: &[u8]) -> Option<(Value, Value)> {
    let MultiplyInput { a, b } = postcard::from_bytes::<MultiplyInput>(body).ok()?;
    let output = multiply(MultiplyInput { a, b }).ok()?;
    Some((
        json!({ "aBits": f64_bits(a), "bBits": f64_bits(b) }),
        json!({ "f64Bits": f64_bits(output.value) }),
    ))
}

fn typed_pair(command_id: u16, body: &[u8]) -> Option<(Value, Value)> {
    match command_id {
        1 => typed_add_numbers(body),
        2 => typed_multiply(body),
        _ => None,
    }
}

fn body_is_canonical(command_id: u16, body: &[u8]) -> Option<bool> {
    match command_id {
        1 => postcard::to_allocvec(&postcard::from_bytes::<AddNumbersInput>(body).ok()?).ok(),
        2 => postcard::to_allocvec(&postcard::from_bytes::<MultiplyInput>(body).ok()?).ok(),
        _ => None,
    }
    .map(|canonical| canonical == body)
}

fn invoke_with_frame(pkg: &Package, request: &[u8]) -> Outcome {
    let command_id = u16::from_le_bytes([request[0], request[1]]);
    let body = &request[2..];
    match pkg.invoke_frame(request) {
        Ok(response) => {
            let (input, value) = typed_pair(command_id, body)
                .map(|(input, value)| (Some(input), Some(value)))
                .unwrap_or((None, None));
            Outcome {
                outcome: "ok",
                code: None,
                response: hexlify(&response),
                input,
                value,
                canonical: body_is_canonical(command_id, body),
            }
        }
        Err(error) => {
            assert_ne!(
                error.code(),
                "internal",
                "seed panicked in a handler: {error}"
            );
            assert!(
                typed_pair(command_id, body).is_none(),
                "invoke_frame rejected a body the typed decoder accepts"
            );
            Outcome {
                outcome: "error",
                code: Some(error.code().to_string()),
                response: hexlify(&encode_frame_error(&error)),
                input: None,
                value: None,
                canonical: None,
            }
        }
    }
}

fn seed_paths() -> Vec<PathBuf> {
    let mut paths: Vec<PathBuf> = fs::read_dir(SEEDS_DIR)
        .expect("fuzz/seeds exists")
        .map(|entry| entry.expect("seed entry").path())
        .filter(|path| path.is_file())
        .collect();
    paths.sort();
    paths
}

fn build_fixture() -> Fixture {
    let pkg = calculator_package();
    let paths = seed_paths();
    assert!(!paths.is_empty(), "fuzz/seeds is empty");
    let seeds = paths
        .into_iter()
        .map(|path| {
            let request = fs::read(&path).expect("seed readable");
            assert!(request.len() >= 3, "seed {} has no body", path.display());
            let command_id = u16::from_le_bytes([request[0], request[1]]);
            let command = command_name(command_id).expect("seed targets a typed command");
            let truncated = request[..request.len() - 1].to_vec();
            SeedEntry {
                seed: path
                    .file_name()
                    .expect("seed name")
                    .to_string_lossy()
                    .into_owned(),
                command,
                original: invoke_with_frame(&pkg, &request),
                truncated: invoke_with_frame(&pkg, &truncated),
            }
        })
        .collect();
    Fixture {
        schema_version: 1,
        seeds,
    }
}

fn serialize(fixture: &Fixture) -> String {
    let mut text = serde_json::to_string_pretty(fixture).expect("fixture serializes");
    text.push('\n');
    text
}

#[test]
fn seed_corpus_frames_match_the_committed_fixture() {
    let fixture = build_fixture();
    let rendered = serialize(&fixture);
    let path = Path::new(FIXTURE_PATH);
    if std::env::var(UPDATE_ENV).as_deref() == Ok("1") {
        fs::write(path, &rendered).expect("fixture writable");
        return;
    }
    let committed = fs::read_to_string(path)
        .unwrap_or_default()
        .replace("\r\n", "\n");
    assert_eq!(
        committed, rendered,
        "seed outcomes drifted — rerun with {UPDATE_ENV}=1 after confirming the wire change is intentional"
    );
}
