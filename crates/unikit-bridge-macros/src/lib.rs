//! # unikit-bridge-macros — unikit용 proc macro
//!
//! `#[command]` 속성 매크로와 `register!` / `build!` 매크로를 제공합니다.
//!
//! 직접 이 crate를 사용하지 말고 `unikit` crate를 통해 사용하세요:
//!
//! ```rust
//! use unikit_bridge::prelude::*;
//!
//! #[bridge_type]
//! struct AddInput { a: i64, b: i64 }
//! #[bridge_type]
//! struct AddOutput { sum: i64 }
//!
//! #[command]
//! fn add_numbers(input: AddInput) -> Result<AddOutput> {
//!     Ok(AddOutput { sum: input.a + input.b })
//! }
//! ```

// unsafe 전무 실측 후 금지 — 이 크레이트의 `unsafe` 토큰은 quote! 가 생성하는
// 사용자 측 코드(capability 래퍼)용이며, 매크로 크레이트 자체에는 unsafe 아이템이
// 없다. 자체 unsafe 도입을 빌드 시점에 원천 차단한다.
#![forbid(unsafe_code)]

use proc_macro::TokenStream;
use proc_macro2::TokenStream as TokenStream2;
use quote::quote;
use syn::{
    DeriveInput, GenericArgument, Ident, ItemFn, LitStr, PathArguments, ReturnType, Token, Type,
    parse::Parse, parse::ParseStream, parse_macro_input,
};
mod naming;
use naming::snake_to_lower_camel;

include!("macro_command_support.rs");

include!("macro_command.rs");

/// Export an ordinary synchronous function through the crate's `export_scope!()`.
/// `#[export(query)]` permits clients to share concurrent read-only calls.
#[proc_macro_attribute]
pub fn export(attr: TokenStream, item: TokenStream) -> TokenStream {
    let query = !attr.is_empty();
    if query {
        let option = parse_macro_input!(attr as Ident);
        if option != "query" {
            return syn::Error::new_spanned(option, "expected `query`")
                .to_compile_error()
                .into();
        }
    }
    let func = parse_macro_input!(item as ItemFn);
    let ident = &func.sig.ident;
    let rust_name = ident.to_string();
    let name = snake_to_lower_camel(rust_name.trim_start_matches("r#"));
    let description = command_doc_comment(&func);
    quote! {
        #func
        ::unikit_bridge::__private::inventory::submit! {
            crate::__UnikitExport(::unikit_bridge::__private::Export {
                name: #name,
                description: #description,
                query: #query,
                register: |builder, name| builder.function(name, self::#ident),
            })
        }
    }
    .into()
}

include!("macro_register.rs");

include!("macro_bridge_type.rs");

include!("macro_build.rs");
