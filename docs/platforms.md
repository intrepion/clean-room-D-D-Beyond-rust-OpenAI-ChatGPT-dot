# Native and server previews

Web remains the full-featured offline client. Native desktop reads an exported collection without editing it. Tab cycles character sheet, at-table resources/attacks and linked campaign player briefs; left/right select characters, up/down paginate, R rolls. SwiftUI and native Kotlin are starter single-character sheets with all 12 class choices, explicit HP +/- actions and initiative rolls, not full campaign or spellbook clients. No signed installers or mobile-store deployment have been made. Local host tests exercise actual Rust ABI through Swift and JNI, rather than substitute mock rules.

## Local server

Run from a private folder, with a unique strong token (32–128 URL-safe characters) in the environment. Bind is always 127.0.0.1, default port 8765; user-selected `WAYFARER_DB` defaults to `wayfarer.sqlite3`. Protect both the database and token using local OS permissions. Do not expose through a tunnel or reverse proxy. HTTPS, multi-tenant memberships, account recovery, encrypted storage, offline merge, remote access and production operations are not implemented.

```sh
export WAYFARER_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
export WAYFARER_DB="$PWD/wayfarer.sqlite3"
cargo run --locked --release -p wayfarer-server
```

The core ConnectRPC procedures are specified in `crates/server/proto/ledger.proto`: ReadLedger, WriteLedger and ReadPlayer. The first two require the DM token. Send HTTP POST with `Content-Type: application/json`, `Connect-Protocol-Version: 1`, and `Authorization: Bearer <token>`. Read returns JSON with revision (uint64 serialized as a string; omitted at zero) and collectionJson. Write takes expectedRevision and collectionJson; stale revisions return the Connect `aborted` code without overwriting data. Invalid collections are rejected by Rust validation. The JSON payload is limited to 4 MiB and wire request/message limit to 8 MiB. The initial revision is zero. Do not silently retry stale writes; read and reconcile.

### Opt-in read-only player role (local foundation)

By default ReadPlayer is disabled. Once a DM has stored a collection, stop the
server and explicitly configure a **separate** random player bearer token,
an existing campaign ID, and one character ID linked to that campaign.
Optionally authorize a single map ID in that same campaign. All these values
are chosen by the local owner, not by the player request.

- `WAYFARER_PLAYER_TOKEN`: distinct, randomly generated 32–128 URL-safe characters.
- `WAYFARER_PLAYER_CAMPAIGN`, `WAYFARER_PLAYER_CHARACTER`: positive IDs from the saved DM collection.
- `WAYFARER_PLAYER_MAP`: optional positive map ID; omit to share no map. Remove all player settings to disable the role.

Restart the loopback service with those environment settings; partial,
malformed, same-token or missing-membership configurations fail closed.
ReadPlayer accepts an empty request using only the player bearer token.
It returns `playerJson` (the strict character and public brief snapshot)
and optionally `mapJson` (revealed terrain and explicitly shared, fully
visible tokens). No whole collection, private map name, other characters,
private notes, hidden terrain/token data or DM revision is returned. Both
projections are from the same database snapshot. The player cannot use the DM
read/write procedures, and the DM token is not accepted for ReadPlayer.
Removed membership, character, campaign or chosen map denies the current
player read. The token is process-local configuration, not part of a backup.

A static startup grant remains read-only. Stop the
service and remove/rotate its player token before replacing the entire
database or restoring a different collection; numeric record IDs are local
to their collection. The service **still binds only to loopback**; no multi-device LAN connection is
claimed. Do not expose it to a network until transport security is implemented
and reviewed.

### Session invitations and player actions (local collaboration)

An authenticated DM can use CreateInvite with `campaign`, `character`, and an
optional `map` (all IDs are explicit owner-selected scope in the current
collection). The server creates independent random invitation and session
credentials. CreateInvite returns `grantId` and the one-use `code`; hand the
code privately to the intended player. JoinPlayer accepts the code without
the DM credential, consumes it once, and returns a new `token` plus its
`grantId`. Keep that bearer token private. It authorizes ReadPlayer and the
limited AdjustPlayerHp operation only; reconnect by reusing that token in the
same running process. Up to ten pending invitations plus active sessions
are allowed. DM-only RevokePlayer takes the grantId and cancels a pending
invite or active grant. On a DM write, invalid scopes are removed. No dynamic
credentials are persisted or reusable after restart; unconsumed invitations
have no timer and must be revoked when no longer needed. Stop and restart
before wholesale database replacement; use only one collaboration process per
database.

AdjustPlayerHp accepts the player's last observed `expectedHp` and a
`delta` of -1 or +1. It changes only that authorized character, through shared
Rust HP rules and a database revision compare-and-swap, returning the same
limited projection. A stale HP value or concurrent write fails; refresh before
retrying, never silently replay. Zero HP requires DM adjudication. Static
startup grants are read-only; all other character changes, campaigns, map
edits and private snapshots remain DM-only. This is a loopback API foundation;
the browser remains offline-first and does not yet connect to another device.
No automatic offline merge or public deployment.

### Private revision history and explicit recovery

The server keeps the current snapshot plus at most eight committed predecessors
in SQLite. Opening an older database adds the history table without inventing
older revisions. New canonical snapshots are limited to 4 MiB; SQLite can
retain allocated pages for reuse, and pre-existing data is not truncated.
Every successful write (including an authorized player HP edit) records the
prior snapshot, updates the current revision, and prunes history in one
transaction. Stale or failed writes leave both the head and history unchanged.

- DM-only **ListRevisions** returns retained revision numbers newest first.
- DM-only **ReadRevision** accepts `revision` and returns that full private
  snapshot, allowing the owner to inspect/reconcile before changing anything.
- DM-only **RestoreRevision** requires both the selected older `revision` and
  the most recently read `expectedRevision`. Both are uint64 decimal strings
  in Connect JSON. Compare the snapshots explicitly; the server does not
  automatically merge or silently retry. A successful restore creates the
  next revision, never rewinds the counter, and saves the replaced head in
  history. Missing/pruned revisions and stale expectations are rejected.

All active dynamic grants and pending invitations are revoked on successful
restore, including suppression of a configured static player for the running
process. Issue new invitations explicitly, or restart only with fresh static
credentials. This protects against numeric IDs being reused in an older
collection. Player reads and commands cannot see history or restore it.
Retention is bounded recovery history, not a substitute for an independent
private backup. The browser remains offline-first; this is tested persistence
and conflict recovery in the local service rather than automatic offline
client synchronization.

The checked-in protobuf descriptor allows offline Cargo code generation without protoc. Regenerate descriptor after changing the schema:
```sh
cd crates/server
protoc -I proto --include_imports --include_source_info --descriptor_set_out=proto/ledger.pb proto/ledger.proto
```

## Native dependencies

Desktop feature depends on raw wgpu/winit, with an R8 glyph mask updated only when content/size changes, and a fixed embedded OFL font. The transitive ttf-parser has an unmaintained advisory (RUSTSEC-2026-0192), not a known vulnerability; only the bundled font is parsed, never imported fonts. No audit vulnerability ignore is configured. Keep the parser reviewable and replace it if an actively maintained alternative is needed.

The Gradle wrapper is checksum-pinned and the Android SDK/NDK versions are fixed in build scripts. Android supports arm64-v8a and x86_64 on official SDK hosts. iOS simulator candidate script requires an installed SDK and Rust simulator target; it is unsigned. Native screens are not represented as complete 5E feature parity.
