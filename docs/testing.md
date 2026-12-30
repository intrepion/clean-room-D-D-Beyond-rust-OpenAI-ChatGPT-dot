# Testing and benchmarks

`cargo test --locked --workspace`, `cargo fmt --all --check`, `cargo clippy --locked --workspace --all-targets -- -D warnings`, `cargo audit`.

Branch instrumentation uses a pinned nightly strictly for coverage; production builds are stable:
`rustup toolchain install nightly-2026-12-16 --profile minimal --component llvm-tools-preview`
then `python3 scripts/coverage.py`. Authored source gates: rules and WASM line/branch 100%; CLI line 100%, no reported branch regions. Desktop model line/branch 100%, mobile bridge line 100%, server library line 96% and branch 100%. Native GPU rendering uses an opt-in feature and separate window smoke; server main bootstrap is excluded from coverage because forced termination does not flush counters (real listener smoke separately verifies startup, authentication and SQLite restart). Generated dependency code and integration test files are excluded from counts; inline unit tests are counted by LLVM. Some fallible serialization errors are not reachable for validated structs. Compiler-defined exceptional control-flow not counted by LLVM is not claimed covered. `python3 scripts/mutation-smoke.py` runs selected rule mutations.

Web: `cd web && npm ci && npm run build && npm test` with Chromium installed by Playwright. Both root and Pages base paths are tested, including real offline reload, JSON backup, mobile layout, deterministic Rust-derived values and browser entropy. Physical mobile devices are not required. Native desktop is built on Linux, Windows, Intel Mac; Linux software GPU window smoke, Swift bridge/typecheck and unsigned Android candidate are verified in CI. No Mac ARM64 job is required.

Release benchmark: `cargo build --locked --release -p wayfarer-rules --example derive_bench`; run `target/release/examples/derive_bench` three times. Constant input, one million calculations, digest 11,000,000; no coverage instrumentation. Record elapsed time, peak RSS with /usr/bin/time -v on Linux, artifact bytes and dependency counts. GPU/frame-time measurements apply to future native renderer; this static DOM app has no native rendering benchmark.

Initial measured baseline (Omarchy ARM64, Rust 1.100.1, uninstrumented release): 1M derived sheets in 12.52, 12.58, 12.67 ms; digest 11,000,000. Stripped CLI 463,816 bytes; WASM 227,947 bytes. Coverage: rules 220/220 lines, 46/46 branches; WASM 36/36 lines, 2/2 branches; CLI 8/8 lines. Both localhost URL shapes passed six browser cases each, four selected mutants killed. Benchmarks are a baseline, not a cross-device performance comparison.

## v0.10 measured baseline

Omarchy ARM64, Rust 1.100.1, release profile, three sequential one-million-sheet derivations with the same original fixture and digest 11,000,000: 133.53 / 134.08 / 133.75 ms (median 133.75 ms). This is a broader level/origin/combat/casting-aware sheet than v0.1, not the same amount of work. Linux child-process peak RSS reports 12,352–12,944 KiB; includes the process measurement overhead. Stripped desktop ARM64 6,232,680 bytes; local server 3,822,624 bytes; CLI 988,104 bytes; WASM 767,744 bytes. Entire uncompressed Pages offline payload 1,309,241 bytes across nine files. `scripts/check-web-budget.py` enforces 900 KB WASM and 1.5 MB offline payload limits. The timing benchmark is recorded with its workload/digest, not a hard elapsed-time gate on heterogeneous shared runners. GPU timings and physical mobile resource measurements are not claimed.

### Offline upgrade rehearsal from the v0.10 live artifact

Build the candidate at the Pages base, then use a verified copy of the
published v0.10 Pages artifact (not a reconstructed source build). From the
repository root:

```sh
node scripts/check-upgrade.mjs /path/to/v0.10-artifact web/dist 0.40
```

Use the candidate's version as the final argument. The script starts an
ephemeral localhost HTTP server and an isolated Chromium context; it never
contacts GitHub Pages or modifies a real player's data. Set CHROMIUM_PATH if
using a system Chromium rather than Playwright's installed browser. It
creates an old character, campaign, homebrew creature and bookmark; proves
offline v0.10 reload, switches the server to the candidate, verifies
preserved IDs/HP/bookmarks and upgrades the existing homebrew to structured
details, then reloads the candidate offline. This exact rehearsal passed
for v0.40.
