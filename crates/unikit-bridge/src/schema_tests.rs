use super::{contract_type_name, schema_value};
use schemars::JsonSchema;
use serde_json::json;
use std::collections::BTreeMap;

#[test]
fn draft07_contract_orders_keywords_but_not_fields() {
    #[derive(JsonSchema, serde::Serialize)]
    struct Record {
        z: u8,
        a: (String, bool),
    }
    let (root, definitions) = schema_value::<Record>();
    assert_eq!(definitions, json!({}));
    assert_eq!(
        root.to_string(),
        r#"{"title":"Record","type":"object","required":["a","z"],"properties":{"z":{"type":"integer","format":"uint8","minimum":0.0},"a":{"type":"array","items":[{"type":"string"},{"type":"boolean"}],"maxItems":2,"minItems":2}}}"#
    );
}

#[test]
fn recursive_root_uses_a_named_definition_and_not_a_document_ref() {
    #[derive(JsonSchema, serde::Serialize)]
    struct Tree {
        children: Vec<Tree>,
    }
    let (root, definitions) = schema_value::<Tree>();
    for schema in [&root, &definitions["Tree"]] {
        assert_eq!(
            schema["properties"]["children"]["items"]["$ref"],
            "#/definitions/Tree"
        );
    }
}

#[test]
fn primitive_and_container_names_match_the_existing_contract() {
    assert_eq!(contract_type_name::<()>(), "Null");
    assert_eq!(
        contract_type_name::<(String, bool)>(),
        "Tuple_of_String_and_Boolean"
    );
    assert_eq!(
        contract_type_name::<BTreeMap<i32, String>>(),
        "Map_of_String"
    );
    assert_eq!(
        contract_type_name::<Vec<BTreeMap<i32, String>>>(),
        "Array_of_Map_of_String"
    );
    let (map, _) = schema_value::<BTreeMap<i32, String>>();
    assert_eq!(map["additionalProperties"], json!({"type":"string"}));
    assert!(map.get("patternProperties").is_none());
}

#[test]
fn outputs_follow_serialized_fields_and_keep_optional_presence_bytes() -> serde_json::Result<()> {
    #[derive(JsonSchema, serde::Serialize, serde::Deserialize)]
    struct Response {
        #[serde(skip_deserializing)]
        id: u32,
        #[serde(skip_serializing)]
        secret: String,
        note: Option<String>,
    }
    let (input, _) = schema_value::<Response>();
    let (output, _) = super::output_schema_value::<Response>();
    assert!(input["properties"].get("id").is_none());
    assert!(output["properties"].get("secret").is_none());
    assert_eq!(output["required"], json!(["id"]));
    assert_eq!(output["properties"]["note"], input["properties"]["note"]);
    let response: Response = serde_json::from_value(json!({"secret":"hidden"}))?;
    assert_eq!(response.secret, "hidden");
    assert_eq!(serde_json::to_value(response)?, json!({"id":0,"note":null}));
    Ok(())
}

#[test]
fn generic_definitions_cannot_overwrite_each_other() -> Result<(), &'static str> {
    #[derive(JsonSchema, serde::Serialize, serde::Deserialize)]
    struct Wrapper<T> {
        value: T,
    }
    #[derive(JsonSchema, serde::Serialize, serde::Deserialize)]
    struct Envelope<T> {
        x: Wrapper<T>,
    }
    let cmd =
        crate::command::build_command::<Envelope<String>, Envelope<u32>, _>(1, |_| unreachable!());
    assert_ne!(cmd.input_type, cmd.output_type);
    for (root, expected) in [
        (&cmd.input_schema, "string"),
        (&cmd.output_schema, "integer"),
    ] {
        let name = root["properties"]["x"]["$ref"]
            .as_str()
            .ok_or("missing reference")?
            .strip_prefix("#/definitions/")
            .ok_or("not a local definition")?;
        assert_eq!(
            cmd.definitions[name]["properties"]["value"]["type"],
            expected
        );
    }
    Ok(())
}
