fn main() {
    connectrpc_build::Config::new()
        .files(&["ledger.proto"])
        .includes(&["proto"])
        .descriptor_set("proto/ledger.pb")
        .include_file("_connectrpc.rs")
        .compile()
        .unwrap();
}
