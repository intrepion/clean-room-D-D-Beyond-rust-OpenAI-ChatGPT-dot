//! Host-provided byte buffers; no networking or storage in the engine.
use std::cell::RefCell;
thread_local! {
 static BUFFERS:RefCell<(Vec<u8>,Vec<u8>)>=const {RefCell::new((Vec::new(),Vec::new()))};
}
/// Compact web commands use external enum tags and positional records; saved data and responses do not.
#[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
#[unsafe(no_mangle)]
pub extern "C" fn wl_transport_version() -> u32 {
    10
}
#[unsafe(no_mangle)]
pub extern "C" fn wl_input(len: usize) -> *mut u8 {
    if len > wayfarer_rules::MAX_DOCUMENT {
        return std::ptr::null_mut();
    }
    BUFFERS.with_borrow_mut(|(input, _)| {
        input.resize(len, 0);
        input.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn wl_execute() -> *const u8 {
    BUFFERS.with_borrow_mut(|(input, output)| {
        *output = wayfarer_rules::execute_json(input);
        output.as_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn wl_output_len() -> usize {
    BUFFERS.with_borrow(|(_, output)| output.len())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn buffer_limit_and_execution() {
        assert!(wl_input(wayfarer_rules::MAX_DOCUMENT + 1).is_null());
        let input =
            br#"{"action":"roll","sides":20,"count":1,"bonus":2,"mode":"normal","entropy":[19]}"#;
        assert!(!wl_input(input.len()).is_null());
        BUFFERS.with_borrow_mut(|(dst, _)| dst.copy_from_slice(input));
        assert!(!wl_execute().is_null());
        assert!(wl_output_len() > 0);
        BUFFERS.with_borrow(|(_, out)| {
            assert_eq!(
                out,
                b"{\"kind\":\"roll\",\"roll\":{\"dice\":[20],\"total\":22}}"
            )
        });
    }
}
