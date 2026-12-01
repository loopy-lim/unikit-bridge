use std::sync::OnceLock;
use unikit_bridge::prelude::*;

#[derive(Serialize, Deserialize, JsonSchema)]
struct Operands {
    left: i32,
    right: i32,
}

#[link(wasm_import_module = "formula")]
unsafe extern "C" {
    fn eval(left: i32, right: i32) -> i64;
}

#[command]
fn calculate(input: Operands) -> Result<i64> {
    Ok(unsafe { eval(input.left, input.right) })
}

static PACKAGE: OnceLock<Package> = OnceLock::new();

#[unsafe(no_mangle)]
pub extern "C" fn run_command(left: i32, right: i32) -> i64 {
    let package = PACKAGE.get_or_init(|| {
        Package::builder("examples.browser-playground")
            .command_fn(calculate)
            .build()
    });

    package
        .invoke("calculate", Operands { left, right })
        .unwrap_or(i64::MIN)
}
