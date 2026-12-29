use unikit_bridge::{Package, UnikitError};

macro_rules! commands {
    ($($(#[cfg($cfg:meta)])? fn $name:ident($($arg:ident: $ty:ty),*) -> $out:ty $body:block)*) => {
        $($(#[cfg($cfg)])? fn $name($($arg: $ty),*) -> Result<$out, (&'static str, &'static str)> $body)*

        pub fn package() -> Package {
            let builder = Package::builder(env!("CARGO_PKG_NAME"));
            $($(#[cfg($cfg)])? let builder = builder.try_function(stringify!($name), $name,
                |(code, message)| UnikitError::custom(code, message))
                .command_execution(stringify!($name), unikit_bridge::CommandExecution::Sync);)*
            builder.build()
        }
    };
}
include!("commands.rs");
