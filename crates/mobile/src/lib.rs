//! Same bounded, thread-local byte buffer ABI as the web client.
#[unsafe(no_mangle)]
pub extern "C" fn wlm_input(len: usize) -> *mut u8 {
    wayfarer_wasm::wl_input(len)
}
#[unsafe(no_mangle)]
pub extern "C" fn wlm_execute() -> *const u8 {
    wayfarer_wasm::wl_execute()
}
#[unsafe(no_mangle)]
pub extern "C" fn wlm_output_len() -> usize {
    wayfarer_wasm::wl_output_len()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bridge_bounds_and_output() {
        assert!(wlm_input(4 * 1024 * 1024 + 1).is_null());
        assert!(!wlm_input(2).is_null());
        assert!(!wlm_execute().is_null());
        assert!(wlm_output_len() > 0);
    }
}
