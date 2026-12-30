# Testing and benchmarks

`cargo test --locked --workspace`, `cargo fmt --all --check`, `cargo clippy --locked --workspace --all-targets -- -D warnings`, `cargo audit`.

Branch instrumentation uses a pinned nightly strictly for coverage; production builds are stable:
`rustup toolchain install nightly-2026-12-16 --profile minimal --component llvm-tools-preview`
then `python3 scripts/coverage.py`. Authored source gates: rules and WASM line/branch 100%; CLI line 100%, no reported branch regions. Generated dependency code and tests are excluded from these specific source counts. Compiler-defined exceptional control-flow not counted by LLVM is not claimed covered. `python3 scripts/mutation-smoke.py` runs selected rule mutations.

Web: `cd web && npm ci && npm run build && npm test` with Chromium installed by Playwright. Both root and Pages base paths are tested, including real offline reload, JSON backup, mobile layout, deterministic Rust-derived values and browser entropy. Manual native GPU/physical mobile device jobs are not part of the first slice.

Release benchmark: `cargo build --locked --release -p wayfarer-rules --example derive_bench`; run `target/release/examples/derive_bench` three times. Constant input, one million calculations, digest 11,000,000; no coverage instrumentation. Record elapsed time, peak RSS with /usr/bin/time -v on Linux, artifact bytes and dependency counts. GPU/frame-time measurements apply to future native renderer; this static DOM app has no native rendering benchmark.

Initial measured baseline (Omarchy ARM64, Rust 1.100.1, uninstrumented release): 1M derived sheets in 12.52, 12.58, 12.67 ms; digest 11,000,000. Stripped CLI 463,816 bytes; WASM 227,947 bytes. Coverage: rules 220/220 lines, 46/46 branches; WASM 36/36 lines, 2/2 branches; CLI 8/8 lines. Both localhost URL shapes passed six browser cases each, four selected mutants killed. Benchmarks are a baseline, not a cross-device performance comparison.
