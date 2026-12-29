macro_rules! exports {
    ($(#[unikit::export] fn $name:ident($($arg:ident: $ty:ty),*) -> $out:ty $body:block)* $(checked { $($checked:tt)* })?) => {
        commands! {
            $(fn $name($($arg: $ty),*) -> $out {
                fn handler($($arg: $ty),*) -> $out $body
                Ok(handler($($arg),*))
            })*
            $($($checked)*)?
        }
    };
}
