#[path = "src/schema.rs"]
mod schema;
use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-changed=src");
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let generated = schema::package().generate_typescript().unwrap();
    let schema: serde_json::Value = serde_json::from_str(&generated.schema_json).unwrap();
    let mut ids = String::new();
    for command in schema["commands"].as_array().unwrap() {
        let name = command["name"].as_str().unwrap();
        let id = u16::try_from(command["commandId"].as_u64().unwrap()).unwrap();
        ids.push_str(&format!(
            "#[allow(non_upper_case_globals)] pub const {name}: u16 = {id};\n"
        ));
    }
    fs::write(out.join("ids.rs"), ids).unwrap();
    fs::write(out.join("schema.json"), generated.schema_json).unwrap();
    fs::write(out.join("contract.hash"), generated.contract_hash).unwrap();
}
