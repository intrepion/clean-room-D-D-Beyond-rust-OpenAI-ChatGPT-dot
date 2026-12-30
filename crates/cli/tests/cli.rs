use std::{
    io::Write,
    process::{Command, Stdio},
};
#[test]
fn process_protocol() {
    let mut child = Command::new(env!("CARGO_BIN_EXE_wayfarer-cli"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(
            br#"{"action":"roll","sides":20,"count":1,"bonus":2,"mode":"normal","entropy":[19]}"#,
        )
        .unwrap();
    let result = child.wait_with_output().unwrap();
    assert!(result.status.success());
    assert_eq!(
        result.stdout,
        b"{\"kind\":\"roll\",\"roll\":{\"dice\":[20],\"total\":22}}\n"
    );
}
