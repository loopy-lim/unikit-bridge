/// 계약 타입 이름 — unit만 예외로 역사적 센티널 `"()"` 을 유지한다.
///
/// unit의 schemars `schema_name()`은 `"Null"`이지만, schema.json의
/// inputType/outputType은 `"()"` 센티널로 고정돼 있다(CLI/코드젠 전 계층이
/// `!= "()"` 로 unit을 판별 — generate-commands.ts, generate-surface.ts,
/// package_commands_gen.rs 등). 센티널을 바꾸면 계약 해시·호환성이 깨지므로
/// 구체 타입만 `contract_type_name`으로 흘린다.
fn unit_or_contract_name<T>() -> String
where
    T: JsonSchema,
{
    const UNIT_SENTINEL: &str = "()";
    let candidate = contract_type_name::<T>();
    if candidate == "Null" {
        // schemars unit 이름 → unit 센티널. `Null`이라는 이름의 실제 사용자
        // 구조체와 충돌하는 경우(드묾)에도 센티널 쪽이 안전 — unit 경로는
        // 스키마가 `{"type":"null"}` 뿐이라 이름으로 지목할 대상이 없다.
        return UNIT_SENTINEL.to_owned();
    }
    candidate
}
pub(crate) fn build_command<I, O, F>(command_id: u16, handler: F) -> Command
where
    I: DeserializeOwned + JsonSchema + 'static,
    O: Serialize + JsonSchema + 'static,
    F: Fn(I) -> crate::Result<O> + Send + Sync + 'static,
{
    build_command_inner(command_id, handler, None)
}

pub(crate) fn build_function_command<I, O, F>(command_id: u16, handler: F, arity: u8) -> Command
where
    I: DeserializeOwned + JsonSchema + 'static,
    O: Serialize + JsonSchema + 'static,
    F: Fn(I) -> crate::Result<O> + Send + Sync + 'static,
{
    build_command_inner(command_id, handler, Some(arity))
}

fn build_command_inner<I, O, F>(command_id: u16, handler: F, function_args: Option<u8>) -> Command
where
    I: DeserializeOwned + JsonSchema + 'static,
    O: Serialize + JsonSchema + 'static,
    F: Fn(I) -> crate::Result<O> + Send + Sync + 'static,
{
    let handler = Arc::new(handler);
    let json_handler = Arc::clone(&handler);
    let (mut command, route) = prepare_command(
        command_id,
        function_args,
        schema_value::<I>(),
        schema_value::<O>(),
        unit_or_contract_name::<I>(),
        unit_or_contract_name::<O>(),
        Arc::new(move |params| {
            let input = serde_json::from_value::<I>(params).map_err(UnikitError::invalid_args)?;
            let output = json_handler(input)?;
            serde_json::to_value(output).map_err(UnikitError::internal)
        }),
    );
    if matches!(route, FrameRoute::Postcard) {
        let owned = Arc::clone(&handler);
        let strict_args = function_args.is_some();
        command.postcard_handler = Some(Arc::new(move |payload| {
            postcard_response(&owned(postcard_input(payload, strict_args)?)?)
        }));
    }
    command.frame_into_handler = build_frame_into_handler(&command, &handler, route);
    (command.raw_handler, command.raw_input_kinds) =
        build_raw_handler(&command.input_schema, &command.output_schema, &handler);
    command
}

enum FrameRoute {
    Postcard,
    Complex,
    Json,
}

fn prepare_command(
    command_id: u16,
    function_args: Option<u8>,
    (input_schema, mut definitions): (Value, Value),
    (output_schema, output_defs): (Value, Value),
    input_type: String,
    output_type: String,
    invoke: Arc<dyn Fn(Value) -> crate::Result<Value> + Send + Sync>,
) -> (Command, FrameRoute) {
    if let (Value::Object(obj), Value::Object(other)) = (&mut definitions, output_defs) {
        for (key, value) in other {
            obj.insert(key, value);
        }
    }

    let route = if js_postcard_codec_supported_with_defs(&input_schema, &definitions)
        && js_postcard_codec_supported_with_defs(&output_schema, &definitions)
    {
        FrameRoute::Postcard
    } else if complex_schema_supported(&input_schema, &definitions)
        && complex_schema_supported(&output_schema, &definitions)
    {
        FrameRoute::Complex
    } else {
        FrameRoute::Json
    };

    let command = Command {
        command_id,
        execution: None,
        description: None,
        query: false,
        function_args,
        input_type,
        output_type,
        input_schema: Arc::new(input_schema),
        output_schema: Arc::new(output_schema),
        definitions: Arc::new(definitions),
        invoke,
        frame_into_handler: None,
        postcard_handler: None,
        raw_handler: None,
        buffer_handler: None,
        raw_input_kinds: Vec::new(),
        required_capability: None,
        platforms: Vec::new(),
        error_variants: Vec::new(),
        device_requirements: Vec::new(),
    };
    (command, route)
}
