//! Bounded, metadata-free player handout PNG envelope. Pixel decoding belongs
//! to the browser's image decoder; no script, external URI or SVG is accepted.
use base64::{Engine, engine::general_purpose::STANDARD};
const MAX_PNG: usize = 192 * 1024;
const PNG_MAGIC: &[u8; 8] = b"\x89PNG\r\n\x1a\n";
fn be32(bytes: &[u8]) -> u32 {
    u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
}
pub(crate) fn valid_png(text: &str) -> bool {
    if text.len() > MAX_PNG * 4 / 3 {
        return false;
    }
    let Ok(bytes) = STANDARD.decode(text) else {
        return false;
    };
    if bytes.len() < 45 || !bytes.starts_with(PNG_MAGIC) || &bytes[8..16] != b"\0\0\0\rIHDR" {
        return false;
    }
    if !(1..=1024).contains(&be32(&bytes[16..20]))
        || !(1..=1024).contains(&be32(&bytes[20..24]))
        || bytes[24] != 8
        || !matches!(bytes[25], 2 | 6)
        || bytes[26..29] != [0, 0, 0]
    {
        return false;
    }
    let mut at = 33;
    let mut has_data = false;
    while bytes.len() - at >= 12 {
        let len = be32(&bytes[at..at + 4]) as usize;
        if len > bytes.len() - at - 12 {
            return false;
        }
        let end = at + 12 + len;
        match &bytes[at + 4..at + 8] {
            b"IDAT" => has_data |= len != 0,
            b"IEND" => return has_data && len == 0 && end == bytes.len(),
            _ => return false, // no ancillary metadata, animation, palette or other chunks
        }
        at = end;
    }
    false
}
#[cfg(test)]
mod tests {
    use super::*;
    const SAMPLE: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==";
    fn sample() -> Vec<u8> {
        STANDARD.decode(SAMPLE).unwrap()
    }
    fn valid(bytes: &[u8]) -> bool {
        valid_png(&STANDARD.encode(bytes))
    }
    #[test]
    fn envelope_rejects_size_dimensions_types_metadata_and_malformed_chunks() {
        assert!(valid_png(SAMPLE));
        assert!(!valid_png("x"));
        assert!(!valid_png(&"A".repeat(MAX_PNG * 4 / 3 + 1)));
        let png = sample();
        assert!(!valid(&png[..44]));
        for (index, replacement) in [
            (0, 0),
            (11, 1),
            (16, 1),
            (18, 4),
            (19, 0),
            (20, 1),
            (22, 4),
            (23, 0),
            (24, 16),
            (25, 3),
            (26, 1),
        ] {
            let mut bad = png.clone();
            bad[index] = replacement;
            assert!(!valid(&bad), "offset {index}");
        }
        let mut rgb = png.clone();
        rgb[25] = 2;
        assert!(valid(&rgb));
        let mut bad = png.clone();
        bad[33] = 255;
        assert!(!valid(&bad));
        let mut bad = png.clone();
        bad[37..41].copy_from_slice(b"tEXt");
        assert!(!valid(&bad));
        let mut with_metadata = png[..33].to_vec();
        with_metadata.extend_from_slice(b"\0\0\0\x03tEXtABC\0\0\0\0");
        with_metadata.extend_from_slice(&png[33..]);
        assert!(!valid(&with_metadata));

        let mut empty = png[..33].to_vec();
        empty.extend_from_slice(&png[png.len() - 12..]);
        assert!(!valid(&empty));
        let mut bad = png.clone();
        bad.push(0);
        assert!(!valid(&bad));
        let mut bad = png.clone();
        let i = bad.len() - 9;
        bad[i] = 1;
        bad.push(0);
        assert!(!valid(&bad));
        assert!(!valid(&png[..png.len() - 12]));
        let mut zero = png[..33].to_vec();
        zero.extend_from_slice(b"\0\0\0\0IDAT\0\0\0\0");
        zero.extend_from_slice(&png[png.len() - 12..]);
        assert!(!valid(&zero));
    }
}
