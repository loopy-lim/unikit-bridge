commands! {
    fn add(a: i32, b: i32) -> i32 {
        a.checked_add(b).ok_or(("math.overflow", "Addition overflow"))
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
