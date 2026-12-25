//! 스키마 생성 및 타입 리플렉션 유틸리티입니다.

use schemars::JsonSchema;
use serde_json::Value;
use std::any::type_name;

use crate::naming::snake_to_lower_camel;

#[cfg(test)]
#[path = "schema_tests.rs"]
mod tests;

/// 타입 `T`의 JSON Schema를 (루트 스키마, definitions) 튜플로 직렬화합니다.
pub(super) fn schema_value<T>() -> (Value, Value)
where
    T: JsonSchema,
{
    generate::<T>(schemars::generate::SchemaSettings::draft07())
}

pub(super) fn output_schema_value<T: JsonSchema>() -> (Value, Value) {
    let (mut root, mut defs) =
        generate::<T>(schemars::generate::SchemaSettings::draft07().for_serialize());
    let (input, input_defs) = schema_value::<T>();
    preserve_wire_optionality(&mut root, &input);
    if let Some(defs) = defs.as_object_mut() {
        for (name, schema) in defs {
            preserve_wire_optionality(schema, &input_defs[name]);
        }
    }
    (root, defs)
}

// The frame codec uses requiredness for presence bytes, unlike JSON serialization of Option.
fn preserve_wire_optionality(output: &mut Value, input: &Value) {
    if output == input || input.is_null() {
        return;
    }
    if let Some(obj) = output.as_object_mut() {
        if let Some(required) = obj.get_mut("required").and_then(Value::as_array_mut) {
            required.retain(|key| {
                input["properties"]
                    .get(key.as_str().unwrap_or_default())
                    .is_none()
                    || input["required"]
                        .as_array()
                        .is_some_and(|keys| keys.contains(key))
            });
            if required.is_empty() {
                obj.shift_remove("required");
            }
        }
        for key in ["properties", "patternProperties"] {
            if let Some(fields) = obj.get_mut(key).and_then(Value::as_object_mut) {
                for (name, field) in fields {
                    preserve_wire_optionality(field, &input[key][name]);
                }
            }
        }
        for key in ["items", "additionalProperties", "oneOf", "allOf", "anyOf"] {
            if let Some(child) = obj.get_mut(key) {
                preserve_wire_optionality(child, &input[key]);
            }
        }
    } else if let Some(items) = output.as_array_mut() {
        for (i, item) in items.iter_mut().enumerate() {
            preserve_wire_optionality(item, &input[i]);
        }
    }
}

fn generate<T: JsonSchema>(settings: schemars::generate::SchemaSettings) -> (Value, Value) {
    let mut generator = settings.with_transform(contract_schema).into_generator();
    // root_schema_for emits self-references as `#`, but Rustra resolves shared definitions by name.
    let mut root = T::json_schema(&mut generator);
    root.ensure_object()
        .entry("title")
        .or_insert_with(|| contract_type_name::<T>().into());
    for transform in generator.transforms_mut() {
        transform.transform(&mut root);
    }
    (root.into(), Value::Object(generator.take_definitions(true)))
}

pub(super) fn merge_definitions(mut input: Value, output: Value, root: &mut Value) -> Value {
    use schemars::transform::{RecursiveTransform, Transform};
    let (Some(defs), Value::Object(mut other)) = (input.as_object_mut(), output) else {
        return input;
    };
    if other
        .iter()
        .any(|(key, schema)| defs.get(key).is_some_and(|v| v != schema))
    {
        // Shared parents may look identical but refer to different children.
        let mut refs = std::collections::BTreeMap::new();
        for name in defs
            .keys()
            .filter(|name| other.contains_key(*name))
            .cloned()
            .collect::<Vec<_>>()
        {
            let mut new = format!("{name}Output");
            while defs.contains_key(&new) || other.contains_key(&new) {
                new.push('_');
            }
            if let Some(schema) = other.shift_remove(&name) {
                refs.insert(
                    format!("#/definitions/{name}"),
                    format!("#/definitions/{new}"),
                );
                other.insert(new, schema);
            }
        }
        let mut rename = RecursiveTransform(|schema: &mut schemars::Schema| {
            if let Some(Value::String(reference)) =
                schema.as_object_mut().and_then(|obj| obj.get_mut("$ref"))
                && let Some(new) = refs.get(reference)
            {
                reference.clone_from(new);
            }
        });
        for value in std::iter::once(root).chain(other.values_mut()) {
            if let Ok(schema) = <&mut schemars::Schema>::try_from(value) {
                rename.transform(schema);
            }
        }
    }
    defs.extend(other);
    input
}

fn contract_schema(schema: &mut schemars::Schema) {
    schemars::transform::transform_subschemas(&mut contract_schema, schema);
    let Some(obj) = schema.as_object_mut() else {
        return;
    };
    normalize_numeric_map(obj);
    normalize_variant_tags(obj);
    normalize_bounds(obj);
    if let Some(required) = obj.get_mut("required").and_then(Value::as_array_mut) {
        required.sort_by(|a, b| a.as_str().cmp(&b.as_str()));
    }
    if let Some(Value::String(text)) = obj.get_mut("description") {
        *text = text
            .split("\n\n")
            .map(str::trim)
            .filter(|p| !p.is_empty())
            .map(|p| p.replace('\n', " "))
            .collect::<Vec<_>>()
            .join("\n\n");
    }
    order_contract_keywords(obj);
}

fn normalize_numeric_map(obj: &mut serde_json::Map<String, Value>) {
    if obj.get("additionalProperties") == Some(&Value::Bool(false))
        && !obj.contains_key("properties")
        && let Some(patterns) = obj
            .get_mut("patternProperties")
            .and_then(Value::as_object_mut)
        && patterns.len() == 1
        && let Some(item) = patterns
            .remove(r"^\d+$")
            .or_else(|| patterns.remove(r"^-?\d+$"))
    {
        obj.insert("additionalProperties".into(), item);
        obj.remove("patternProperties");
    }
}

fn normalize_variant_tags(obj: &mut serde_json::Map<String, Value>) {
    let Some(variants) = obj.get_mut("oneOf").and_then(Value::as_array_mut) else {
        return;
    };
    for variant in variants {
        let Some(fields) = variant.get_mut("properties").and_then(Value::as_object_mut) else {
            continue;
        };
        for field in fields.values_mut().filter_map(Value::as_object_mut) {
            if field.get("const").is_some_and(Value::is_string)
                && !field.contains_key("enum")
                && let Some(tag) = field.remove("const")
            {
                field.insert("enum".into(), Value::Array(vec![tag]));
            }
        }
    }
}

fn normalize_bounds(obj: &mut serde_json::Map<String, Value>) {
    let bounds = match obj.get("format").and_then(Value::as_str) {
        Some("uint8") => Some((0, 255)),
        Some("uint16") => Some((0, 65535)),
        Some("int8") => Some((-128, 127)),
        Some("int16") => Some((-32768, 32767)),
        _ => None,
    };
    if let Some((min, max)) = bounds {
        if min < 0 && obj.get("minimum") == Some(&Value::from(min)) {
            obj.remove("minimum");
        }
        if obj.get("maximum") == Some(&Value::from(max)) {
            obj.remove("maximum");
        }
    }
    for key in [
        "minimum",
        "maximum",
        "exclusiveMinimum",
        "exclusiveMaximum",
        "multipleOf",
    ] {
        if let Some(value) = obj.get_mut(key)
            && let Some(n) = value.as_i64()
            && let Ok(small) = i32::try_from(n)
        {
            *value = Value::from(f64::from(small));
        }
    }
}

// Contract hashes use serialized Draft-07 keyword order. Property maps retain declaration order.
fn order_contract_keywords(obj: &mut serde_json::Map<String, Value>) {
    const KEYS: &[&str] = &[
        "$id",
        "title",
        "description",
        "default",
        "deprecated",
        "readOnly",
        "writeOnly",
        "examples",
        "type",
        "format",
        "enum",
        "const",
        "allOf",
        "anyOf",
        "oneOf",
        "not",
        "if",
        "then",
        "else",
        "multipleOf",
        "maximum",
        "exclusiveMaximum",
        "minimum",
        "exclusiveMinimum",
        "maxLength",
        "minLength",
        "pattern",
        "items",
        "additionalItems",
        "maxItems",
        "minItems",
        "uniqueItems",
        "contains",
        "maxProperties",
        "minProperties",
        "required",
        "properties",
        "patternProperties",
        "additionalProperties",
        "propertyNames",
        "$ref",
    ];
    let mut unordered = std::mem::take(obj);
    for &key in KEYS {
        if let Some((key, value)) = unordered.shift_remove_entry(key) {
            obj.insert(key, value);
        }
    }
    obj.append(&mut unordered);
}

/// `std::any::type_name`에서 마지막 세그먼트만 추출합니다.
///
/// 예: `"my_crate::AddNumbersInput"` → `"AddNumbersInput"`
pub(super) fn short_type_name<T>() -> String {
    // rsplit 은 최소 1개 세그먼트를 항상 반환하므로 expect 대신 원문 fallback 이
    // 도달하지 않는다.
    let raw = type_name::<T>();
    raw.rsplit("::").next().unwrap_or(raw).to_string()
}

/// 명령 입출력 타입과 루트 title에 쓰는 계약 이름.
pub(super) fn contract_type_name<T>() -> String
where
    T: JsonSchema,
{
    let name = T::schema_name();
    if !T::inline_schema() {
        return name.into_owned();
    }
    let mut name = name.into_owned();
    while let Some(start) = name.rfind("Map_from_") {
        let Some((key, _)) = name[start + 9..].split_once("_to_") else {
            break;
        };
        name.replace_range(start..start + 9 + key.len() + 4, "Map_of_");
    }
    name.split('_')
        .map(|part| match part {
            "string" => "String",
            "boolean" => "Boolean",
            "null" => "Null",
            other => other,
        })
        .collect::<Vec<_>>()
        .join("_")
}

/// 핸들러 함수 타입 `F`의 이름에서 커맨드 이름을 추출합니다.
///
/// `_command` 접미사를 제거한 뒤 lowerCamelCase로 변환합니다.
/// 예: `add_numbers_command` → `addNumbers`
pub(super) fn command_name_from_handler<F>() -> String {
    let raw = short_type_name::<F>();
    snake_to_lower_camel(raw.trim_end_matches("_command"))
}
