use std::io::{Read, Write};
fn main() -> std::io::Result<()> {
    let mut input = Vec::new();
    std::io::stdin()
        .take((wayfarer_rules::MAX_DOCUMENT + 1) as u64)
        .read_to_end(&mut input)?;
    std::io::stdout().write_all(&wayfarer_rules::execute_json(&input))?;
    std::io::stdout().write_all(b"\n")
}
