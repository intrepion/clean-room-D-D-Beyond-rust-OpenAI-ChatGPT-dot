# Release WASM size and latency

Reproduce from one source tree with the stable toolchain and separate target directories:
```sh
for opt in 3 s z; do
    CARGO_TARGET_DIR="target/bench-wasm-$opt" CARGO_PROFILE_RELEASE_OPT_LEVEL="$opt" cargo build --locked --release --target wasm32-unknown-unknown -p wayfarer-wasm
done
node scripts/benchmark-wasm.mjs target/bench-wasm-{3,s,z}/wasm32-unknown-unknown/release/wayfarer_wasm.wasm
```

v0.13 development snapshot on Omarchy ARM64, Node 26, three serial warmed trials (median). The fixture has five linked characters and 16 session entries; each campaign request toggles a preparation task against the same 18,808-byte document. Both workloads produced identical response SHA-256 digests across optimization levels.

| opt-level | WASM bytes | 50,000 dice rolls | 1,000 campaign edits |
|---|---:|---:|---:|
| 3 | 863,359 | 41.44 ms | 113.92 ms |
| s | 791,959 | 66.33 ms | 203.78 ms |
| z | 710,532 | 82.33 ms | 345.53 ms |

These are engine-only times, not browser UI/frame timings. Retain opt-level 3 while the 900 KB WASM / 1.5 MB offline-payload gates pass; prefer measured architecture/encoding improvements before selecting a lower optimization level. Release benchmarks need retesting as the feature set expands.
