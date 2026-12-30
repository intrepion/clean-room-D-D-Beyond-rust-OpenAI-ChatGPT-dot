# Architecture decision record 001: portable deterministic rules

Accepted: shared Cargo workspace and lockfile; deterministic core receives explicit entropy and emits calculated state. No host networking, filesystem, randomness or GUI dependency in the core. JSON command transport is bounded at 1 MiB, runtime validation is atomic. Tests cover rules, transport and UI through actual WebAssembly.

- `crates/rules`: validated characters, calculation, commands, dice; portable across targets.
- `crates/wasm`: small synchronous byte-buffer ABI. Browser owns the entropy source, UI, caching and local storage. The host must copy output before invoking another command.
- `crates/cli`: stdin JSON / stdout JSON command protocol, useful for independent cross-platform fixtures.
- `web`: static Astro, browser DOM and WASM. Offline app shell and versioned local collection (up to 20 characters), stable non-reused IDs, whole-collection atomic writes, separate validated backups. No analytics or external service required.
- Planned desktop: raw wgpu and winit with native clipboard/file dialogs and shared command engine; native UI and rendering, not a WebView.
- Planned mobile: Swift (iOS) and Kotlin (Android), thin typed FFI wrappers, same validation and calculations.
- Planned server: Axum + ConnectRPC + SQLite for opt-in authenticated synchronization; no server needed for solo use. Implement only after an explicit data ownership and sync conflict model.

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
