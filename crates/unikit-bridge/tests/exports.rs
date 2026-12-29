use serde_json::json;
use unikit::Package;
use unikit_bridge as unikit;

unikit::export_scope!();

#[unikit::export]
fn greet(name: String) -> String {
    format!("Hello, {name}!")
}

/// Add two integers.
///
/// Returns their sum.
#[unikit_bridge::export(query)]
fn add(a: i32, b: i32) -> i32 {
    a + b
}

mod nested {
    #[unikit_bridge::export]
    fn get_answer() -> i32 {
        42
    }
}

#[test]
fn scoped_exports_are_positional_and_deterministic() -> Result<(), Box<dyn std::error::Error>> {
    let package = Package::builder("app.demo").exports().build();
    assert_eq!(add(2, 3), 5);
    assert_eq!(package.invoke_json("add", json!([2, 3]))?, 5);
    assert_eq!(package.invoke_json("greet", json!(["Ada"]))?, "Hello, Ada!");
    assert_eq!(package.invoke_json("getAnswer", json!(null))?, 42);
    assert_eq!(
        package.invoke_frame(&[1, 0, 4, 6])?,
        [1, 0, 0, 0, 0, 0, 0, 0, 10]
    );
    let generated = package.generate_typescript()?;
    assert!(generated.commands_ts.contains("add.query = true as const;"));
    assert!(
        generated
            .commands_ts
            .contains("greet.toArgs = (arg0: string) => [arg0]")
    );
    assert!(!generated.commands_ts.contains("greet.query"));
    let schema: serde_json::Value = serde_json::from_str(&generated.schema_json)?;
    let commands = &schema["commands"];
    for (index, name) in ["add", "getAnswer", "greet"].iter().enumerate() {
        assert_eq!(commands[index]["name"], *name);
        assert_eq!(commands[index]["commandId"], index + 1);
    }
    assert_eq!(commands[0]["functionArgs"], 2);
    assert_eq!(
        commands[0]["description"],
        "Add two integers.\n\nReturns their sum."
    );
    assert_eq!(commands[0]["query"], true);
    assert!(commands[2].get("query").is_none());
    assert!(commands[2].get("description").is_none());
    assert_eq!(package.live_schema()["commands"], *commands);
    Ok(())
}

#[test]
fn explicit_functions_keep_their_ids_and_do_not_inherit_metadata() {
    let manual = Package::builder("manual").function("sum", add).build();
    let mixed = Package::builder("mixed")
        .exports()
        .function("sum", add)
        .build();
    let schema = manual.live_schema();
    let commands = &schema["commands"];
    assert_eq!(commands.as_array().map(Vec::len), Some(1));
    assert_eq!(commands[0]["commandId"], 1);
    assert!(commands[0].get("query").is_none());
    assert!(commands[0].get("description").is_none());
    assert_eq!(mixed.live_schema()["commands"][3], commands[0]);
}

#[test]
#[should_panic(expected = "duplicate command registration: 'add'")]
fn explicit_commands_cannot_be_shadowed() {
    Package::builder("duplicate")
        .function("add", add)
        .exports()
        .build();
}
