# Native and server previews

Web remains the full-featured offline client. Native desktop reads an exported collection and rolls dice, without editing the file. SwiftUI and native Kotlin are starter single-character sheets, not full campaign or spellbook clients. No signed installers or mobile-store deployment have been made. Local host tests exercise actual Rust ABI through Swift and JNI, rather than substitute mock rules.

## Local server

Run from a private folder, with a unique strong token (32–128 URL-safe characters) in the environment. Bind is always 127.0.0.1, default port 8765; user-selected `WAYFARER_DB` defaults to `wayfarer.sqlite3`. Protect both the database and token using local OS permissions. Do not expose through a tunnel or reverse proxy. HTTPS, multi-tenant memberships, account recovery, encrypted storage, offline merge, remote access and production operations are not implemented.

```sh
export WAYFARER_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
export WAYFARER_DB="$PWD/wayfarer.sqlite3"
cargo run --locked --release -p wayfarer-server
```

The two ConnectRPC procedures are specified in `crates/server/proto/ledger.proto`: ReadLedger and WriteLedger. Send HTTP POST with `Content-Type: application/json`, `Connect-Protocol-Version: 1`, and `Authorization: Bearer <token>`. Read returns JSON with revision (uint64 serialized as a string; omitted at zero) and collectionJson. Write takes expectedRevision and collectionJson; stale revisions return the Connect `aborted` code without overwriting data. Invalid collections are rejected by Rust validation. The JSON payload is limited to 4 MiB and wire request/message limit to 8 MiB. The initial revision is zero. Do not silently retry stale writes; read and reconcile.

The checked-in protobuf descriptor allows offline Cargo code generation without protoc. Regenerate descriptor after changing the schema:
```sh
cd crates/server
protoc -I proto --include_imports --include_source_info --descriptor_set_out=proto/ledger.pb proto/ledger.proto
```

## Native dependencies

Desktop feature depends on raw wgpu/winit, with an R8 glyph mask updated only when content/size changes, and a fixed embedded OFL font. The transitive ttf-parser has an unmaintained advisory (RUSTSEC-2026-0192), not a known vulnerability; only the bundled font is parsed, never imported fonts. No audit vulnerability ignore is configured. Keep the parser reviewable and replace it if an actively maintained alternative is needed.

The Gradle wrapper is checksum-pinned and the Android SDK/NDK versions are fixed in build scripts. Android supports arm64-v8a and x86_64 on official SDK hosts. iOS simulator candidate script requires an installed SDK and Rust simulator target; it is unsigned. Native screens are not represented as complete 5E feature parity.
