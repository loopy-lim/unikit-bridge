commands! {
    fn add(a: i32, b: i32) -> i32 {
        a.checked_add(b).ok_or(("math.overflow", "Addition overflow"))
    }
    fn multiply(a: i32, b: i32) -> i32 {
        a.checked_mul(b).ok_or(("math.overflow", "Multiplication overflow"))
    }
    fn divide(a: i32, b: i32) -> i32 {
        if b == 0 {
            return Err(("math.zero_divisor", "Cannot divide by zero"));
        }
        a.checked_div(b).ok_or(("math.overflow", "Division overflow"))
    }
    fn even(value: i32) -> bool {
        Ok(value % 2 == 0)
    }
    #[cfg(feature = "panic-probe")]
    fn panic_probe(value: i32) -> i32 {
        assert_ne!(value, 0, "Intentional panic probe");
        Ok(value)
    }
    #[cfg(feature = "text")]
    fn echo_text(text: String) -> String {
        Ok(text)
    }
    #[cfg(feature = "chunks")]
    fn echo_chunk(bytes: Vec<u8>) -> Vec<u8> {
        if bytes.len() > 65536 {
            return Err(("payload.too_large", "Chunk exceeds 64 KiB"));
        }
        Ok(bytes)
    }
}
