// 테스트 전용 모듈 — 어설션 가독성을 위해 unwrap/expect 를 허용한다.
#![allow(clippy::unwrap_used, clippy::expect_used)]

use crate::*;

#[derive(serde::Deserialize, schemars::JsonSchema)]
#[allow(dead_code)]
struct AddIn {
    a: i64,
    b: i64,
}
#[derive(serde::Serialize, schemars::JsonSchema)]
#[allow(dead_code)]
struct AddOut {
    value: i64,
}

fn add(input: AddIn) -> Result<AddOut> {
    Ok(AddOut {
        value: input.a + input.b,
    })
}

#[derive(serde::Deserialize, schemars::JsonSchema)]
#[allow(dead_code)]
struct FIn {
    a: f64,
}
#[derive(serde::Serialize, schemars::JsonSchema)]
#[allow(dead_code)]
struct FOut {
    value: f64,
}

fn dbl(input: FIn) -> Result<FOut> {
    Ok(FOut {
        value: input.a * 2.0,
    })
}

#[derive(serde::Deserialize, schemars::JsonSchema)]
#[allow(dead_code)]
struct SIn {
    name: String,
}
#[derive(serde::Serialize, schemars::JsonSchema)]
#[allow(dead_code)]
struct SOut {
    len: u32,
}

fn slen(input: SIn) -> Result<SOut> {
    Ok(SOut {
        len: input.name.len() as u32,
    })
}

#[test]
fn raw_invoke_adds_scalars_without_postcard() {
    let pkg = Package::builder("test.raw").command_fn(add).build();
    assert!(
        pkg.raw_invoke_shape(1).is_some(),
        "add must be raw-eligible"
    );
    assert_eq!(pkg.invoke_raw(1, &[42, 58]).unwrap(), 100);
    // 부정수 경계 — i64 비트 그대로.
    assert_eq!(
        pkg.invoke_raw(1, &[(-5i64) as u64, 3]).unwrap(),
        (-2i64) as u64
    );
}

#[test]
fn raw_slots_preserve_full_width_varints_in_declaration_order() {
    #[derive(serde::Deserialize, schemars::JsonSchema)]
    struct Wide {
        signed: i64,
        unsigned: u64,
        last: i64,
    }
    let pkg = Package::builder("test.wide")
        .command("wide", |input: Wide| {
            assert_eq!(input.signed, i64::MIN);
            assert_eq!(input.unsigned, u64::MAX);
            Ok(AddOut { value: input.last })
        })
        .build();
    let slots = [i64::MIN as u64, u64::MAX, i64::MAX as u64];
    assert_eq!(pkg.invoke_raw(1, &slots).unwrap(), i64::MAX as u64);
}

#[test]
fn owned_and_caller_buffer_frames_match_for_short_and_exact_targets() {
    let pkg = Package::builder("test.buffers").command_fn(add).build();
    let request = [1, 0, 84, 116];
    let expected = [1, 0, 0, 0, 0, 0, 0, 0, 200, 1];
    assert_eq!(pkg.invoke_frame(&request).unwrap(), expected);
    for size in [0, 7, 8, 9, 10] {
        let mut target = vec![0xff; size];
        match pkg.invoke_frame_into(&request, &mut target).unwrap() {
            DirectResponse::Buffered(bytes) => {
                assert!(size < expected.len());
                assert_eq!(bytes, expected);
            }
            DirectResponse::Written(n) => assert_eq!(target[..n], expected),
        }
    }
}

#[test]
fn raw_invoke_f64_bit_roundtrip() {
    let pkg = Package::builder("test.rawf64").command_fn(dbl).build();
    let bits = crate::frame_codec::u64_from_f64(3.5f64);
    let result = pkg.invoke_raw(1, &[bits]).expect("raw invoke f64");
    assert_eq!(crate::frame_codec::f64_from_u64(result), 7.0);
}

#[test]
fn raw_invoke_rejects_arity_mismatch() {
    let pkg = Package::builder("test.raw2").command_fn(add).build();
    let err = pkg.invoke_raw(1, &[1]).expect_err("must reject 1 slot");
    assert!(err.to_string().contains("expected 2 slots"));
}

#[test]
fn raw_invoke_rejects_ineligible_command() {
    // 문자열 필드 명령은 raw 조건 위반 — 폴백 신호(invalid_args).
    let pkg = Package::builder("test.rawstr").command_fn(slen).build();
    assert!(
        pkg.raw_invoke_shape(1).is_none(),
        "string command must not be raw-eligible"
    );
    let err = pkg.invoke_raw(1, &[0]).expect_err("must reject");
    assert!(err.to_string().contains("no raw handler"));
}
