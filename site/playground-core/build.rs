use std::{env, fs, path::PathBuf};

fn main() {
    println!("cargo:rerun-if-env-changed=RUSTRA_PLAYGROUND_OPERATOR");
    println!("cargo:rerun-if-env-changed=RUSTRA_PLAYGROUND_OFFSET");

    let operator = match env::var("RUSTRA_PLAYGROUND_OPERATOR").as_deref() {
        Ok("multiply") => '*',
        Ok("add") | Err(env::VarError::NotPresent) => '+',
        _ => panic!("expected add or multiply"),
    };
    let offset: i32 = env::var("RUSTRA_PLAYGROUND_OFFSET")
        .unwrap_or_else(|_| "0".into())
        .parse()
        .expect("expected an i32 offset");
    let dest = PathBuf::from(env::var_os("OUT_DIR").expect("Cargo OUT_DIR"));
    fs::write(
        dest.join("formula.rs"),
        format!("(left {operator} right) + ({offset})"),
    )
    .expect("write formula.rs");
}
