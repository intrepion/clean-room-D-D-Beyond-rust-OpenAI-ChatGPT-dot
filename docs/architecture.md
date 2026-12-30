# Architecture decision record 001: portable deterministic rules

Accepted: shared Cargo workspace and lockfile; deterministic core receives explicit entropy and emits calculated state. No host networking, filesystem, randomness or GUI dependency in the core. JSON command transport is bounded at 4 MiB, runtime validation is atomic. Tests cover rules, transport and UI through actual WebAssembly.

- `crates/rules`: validated characters, calculation, commands, dice; portable across targets.
- `crates/wasm`: small synchronous byte-buffer ABI. Browser owns the entropy source, UI, caching and local storage. The host must copy output before invoking another command.
- `crates/cli`: stdin JSON / stdout JSON command protocol, useful for independent cross-platform fixtures.
- `web`: static Astro, browser DOM and WASM. Offline app shell and versioned local collection (up to 20 characters), stable non-reused IDs, whole-collection atomic writes, separate validated backups. No analytics or external service required.
- Desktop preview: raw wgpu and winit render the shared collection model, read-only, including derived resources/attacks and linked player briefs, with local dice. Native UI, not a WebView. Clipboard/file dialogs and broader editing remain future work.
- Mobile previews: SwiftUI (iOS) and Kotlin (Android), thin byte FFI wrappers, same validation and calculations; basic single-character creation across all classes, validated HP edits, persistence and initiative/dice.
- Optional server: Axum + official ConnectRPC + SQLite, one owner, distinct DM bearer token, loopback only, versioned snapshot compare-and-swap with atomic bounded predecessor history and owner-only explicit restore as a new revision; optional static read-only player bearer and process-local dynamic invitation/join/revoke grants scoped to player snapshot/map projection and compare-and-swap own HP adjustments. No automatic synchronization or public deployment.

## Content boundaries
Use official CC BY 4.0 SRD 5.2.1 only; isolate expanded rules catalogs from application code, record their source, edition, license, and adaptation. Original UI, art and setting. The first slice uses only a small subset of game mechanics with final ability scores manually supplied. It permits descriptive ancestry/background and manually marked proficiencies and equipment; it does not implement complete character creation restrictions or class features. No claim of full rules compatibility.

The v0.1 localStorage record is read only when no collection record exists. v0.2 saves to a new key, preserves the old record, and never resurrects deleted characters from the legacy key. On reload, the service worker reports the current engine asset before advertising offline readiness.

## Glossary
- **Ability score/modifier**: numeric ability and derived check bonus.
- **Proficiency**: trained bonus; first level is +2.
- **Saving throw**: ability-based defensive roll; class-defined proficiencies.
- **AC**: armor class; equipment and applicable Dexterity modifier.
- **HP**: current and maximum hit points; bounded in first slice.
- **Dice entropy**: unsigned 32-bit samples from the host. Rejection sampling prevents bias; advantage/disadvantage choose the higher/lower of two d20s.

The v0.10 web app tracks the last saved localStorage value and warns on stale-tab writes (best-effort detection, not a cross-tab transaction). Unreadable saves are never overwritten by ordinary edits. A user can export the exact raw save and explicitly replace it via a validated backup or start fresh. If persistent storage fails, the live in-memory collection remains exportable and can be retried. Compact JSON exports fit the bounded protocol for the tested maximum-size collection.
