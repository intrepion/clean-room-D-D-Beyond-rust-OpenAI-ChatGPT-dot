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

## v0.15 profile selection

Re-ran the same fixture with the linked locations/factions implementation and included opt-level 2 (add it to the shell loop above).

| opt-level | WASM bytes | 50,000 dice rolls | 1,000 campaign edits |
|---|---:|---:|---:|
| 3 | 921,782 | 41.25 ms | 115.27 ms |
| 2 | 909,673 | 41.41 ms | 113.86 ms |
| s | 843,020 | 65.83 ms | 203.52 ms |
| z | 754,388 | 80.84 ms | 348.82 ms |

The response digests were identical. Opt-level 3 and 2 exceed the existing 900 KB gate. Use `web-release` (opt-level s) for web WASM only, with approximately 0.204 ms per representative collection edit rather than 0.115 ms. Native release remains opt-level 3; the 900 KB WASM and 1.5 MB payload limits remain unchanged.

## v0.17 profile selection

| opt-level | WASM bytes | 50,000 dice rolls | 1,000 campaign edits |
|---|---:|---:|---:|
| s | 903,311 | 65.90 ms | 203.89 ms |
| z | 805,616 | 80.40 ms | 346.49 ms |

The same deterministic response digests match. Opt-level s now exceeds the budget, so use z for web only. A representative collection edit remains below 0.35 ms on this host, and native release retains opt-level 3. Further growth requires reducing engine serialization/code duplication; do not increase existing budgets silently.

## v0.22 reference payload representation

Full creature actions expand the canonical creature JSON while retaining all
330 original core stat prefixes. The two canonical JSON files remain readable
under `web/reference/`; the build writes deterministic gzip data assets and
checks byte-for-byte decoding. The browser uses native DecompressionStream,
without a new package. The service worker caches the actual gzip assets; the
existing budget still counts every stored distribution file, not HTTP transfer
compression. No raw duplicate is shipped.

On Omarchy, both expanded reference files total 737,182 B as JSON versus
165,742 B as gzip assets (77.5% smaller). A 60-run Node median in-memory parse
of both files was 1.345 ms raw, 2.557 ms with gzip decoding; excludes network
and rendering. Browser tests exercise actual offline loading of both catalogs.
For the bounded (12 entries) participant resource counter, a vector of named
pairs reduced the WASM from 891,361 B (map implementation) to 880,253 B;
duplicate names and limits are explicitly validated. No dependency or budget
gate changes.

## v0.23 post-link WebAssembly optimization

The new encounter conditions bring the raw Rust `web-release` WASM to
898,829 B. Fat LTO with four codegen units yielded 923,359 B; thin LTO with one
unit was byte-size-identical (898,829 B), and thin/four was 923,359 B.
Retain the existing Rust profile.

Measured upstream WebAssembly Binaryen `version_134.a`, native ARM64/Linux,
from the official release (SHA-256 verified:
`9dee1c7735f4aaff2a18bd62b6087147f49dff66e709de436ffa7560a208c4df`).
The pinned npm `binaryen@134.0.0` build-only distribution produced byte-for-byte
identical optimized output for this fixture (SHA-256
`a2a953ca65f821e4dfeef9d474580ad19e9c0384898b4672a45295c92659be65`).
It adds one dev package, approximately 24 MiB compressed / 109 MiB unpacked,
no runtime dependency, and `npm audit --audit-level=moderate` found zero
vulnerabilities. Native builds are unchanged. The optimizer uses only stable
Rust target features and the existing gate still counts actual delivered
WASM and the complete offline payload.

| Artifact | WASM bytes | 50,000 dice rolls | 1,000 campaign edits |
|---|---:|---:|---:|
| Raw Rust | 898,829 | 80.37 ms | 344.73 ms |
| Binaryen -Oz | 708,001 | 81.58 ms | 261.67 ms |

Median of three serial warmed Node trials, original deterministic workload;
both response SHA-256 digests identical. A 21.2% smaller engine and faster
campaign edits justify the extra build tool. Reproduce by building
`wayfarer-wasm` with the existing web profile, running `npm run build`
in `web/`, then passing the raw WASM and generated optimized WASM to
`scripts/benchmark-wasm.mjs`. Browser tests run against the actual optimized
distribution, not the unoptimized input.

After the v0.23 version bump, the actual delivery artifact was still 708,001 B
and the two path builds produced identical engine SHA-256
`97192876033c334b5116b3ad63b15c76a946423651b63c03b0597c6edbb5a377`.
Re-running the same benchmark on this exact raw/optimized pair confirmed both
response digests match: dice 79.38 / 81.18 ms; campaign edits 344.89 / 266.77 ms
(raw / optimized median). Both browser suites passed 41/41.
