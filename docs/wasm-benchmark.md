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

## v0.37 compact reference distribution

The ordinary engine continues to return all four native Rust catalog responses.
The opt-in `web-catalog-assets` feature, enabled only for the web distribution,
omits those response serializers and display-only fields in the WASM target.
Spell eligibility, ritual/concentration flags, weapon calculations, subclass
class identity, reference keys, and all saved document validation remain in
Rust. `web/prepare-reference.mjs` generates the full canonical catalog from the
ordinary native CLI, gzip-compresses it (69,758 → 9,618 B), verifies decoding,
and names it by content hash. The browser reads it locally, and the service
worker includes it in the offline cache. `npm test` checks all four catalogs
against the ordinary native API and verifies compact WASM explicitly directs
catalog requests to the bundled asset.

Measured on Omarchy ARM64, Node 26, exact v0.37 source, both binaries compiled
using web-release and the existing Binaryen -Oz flags. Three serial warmed
trials per workload, medians below:

| Build | Optimized WASM bytes | 50,000 dice rolls | 1,000 campaign edits |
|---|---:|---:|---:|
| Ordinary complete WASM (comparison only) | 914,780 | 77.30 ms | 263.29 ms |
| Compact web distribution | 897,437 | 77.39 ms | 261.15 ms |

Both response SHA-256 digests match. The ordinary WASM also returned all four
full catalogs matching the generated asset exactly. The delivered browser
engine saves 17,343 B with the feature enabled, or 7,725 B after counting the
additional compressed catalog. The full Pages offline payload is 1,289,922 B
(10 files). No size budget or test was relaxed; 60/60 browser tests passed at
root and Pages bases.

To reproduce: build the web app via `cd web && npm run build`; preserve its
optimized engine file. From repo root, build the ordinary comparison with
`cargo build --locked --profile web-release --target wasm32-unknown-unknown -p wayfarer-wasm`;
optimize that binary using the exact flags in `web/prepare-wasm.mjs` into a
separate output file (do not copy it into the distribution). Run
`node scripts/benchmark-wasm.mjs ordinary.optimized.wasm web/dist/generated/engine-*.wasm`.

## v0.38 compact mechanical identities

Before adding saved rolls, keep the v0.37 feature set and replace compact
spell class slices with a const-generated internal 12-bit class mask, and
creature name pointers with a single concatenated string and checked 16-bit
byte ranges. The ordinary spell catalog still has the complete class lists;
no serialized category/identity changed. Creature membership still uses
binary search. The intermediate optimized engine was 894,683 B versus v0.37
897,437 B (2,754 B saved). The new validated homebrew roll variant and shared
dice expression validation bring the shipped v0.38 engine to 899,586 B.
The exact Pages offline payload is 1,298,024 B (10 files). All gates remain
unchanged. An exhaustive compact engine test checks 4,044 spell/class
eligibility pairs and 330 creature bookmark identities against canonical
native reference data.

Serial warmed benchmark using the same fixture, Omarchy ARM64 / Node 26:
50,000 rolls median 77.40 ms and 1,000 campaign edits median 262.28 ms. Both
response digests match the v0.37 compact and ordinary benchmarks.

## v0.39 compact command transport and complete glossary

Code-section diagnostics on v0.38 found the largest optimized function bodies
in internally tagged Serde command deserialization (campaign Change ~105 KB,
combat Change ~35 KB, collection Change ~28 KB). The existing compact web-only
feature now decodes *command-only enums* with external tags. The small browser
adapter in `web/src/lib/command-transport.mjs` converts just the top-level
action and explicit nested operation fields; it does not touch persisted
characters, campaigns, homebrew, keys, nested data enums, or response JSON.
Ordinary/default builds keep the original tagged JSON command API. The compact
WASM exports `wl_transport_version() == 2`; the benchmark adapts only for
that explicitly identified build.

The complete licensed 155-entry glossary was added to the canonical reference
catalog with printed source pages, 83 navigable related-rule links, and all
21 older bookmark identities intact. Native reference catalog 153,158 B
compresses to 32,908 B. The final compact Pages distribution is 1,121,603 B
(10 files), within both existing uncompressed caps.

Omarchy ARM64 / Node 26, same deterministic workloads, three warmed serial
trials; engine-only median elapsed times. Both ordinary and compact v0.39
use web-release + identical Binaryen -Oz flags:

| Build | Optimized WASM bytes | 50,000 rolls | 1,000 campaign edits |
|---|---:|---:|---:|
| v0.38 shipped compact (before transport change) | 899,586 | 80.24 ms | 269.61 ms |
| v0.39 shipped compact | 697,820 | 64.76 ms | 255.17 ms |
| v0.39 ordinary full (comparison only) | 991,601 | 79.95 ms | 269.48 ms |
| v0.39 compact, same-source comparison | 697,820 | 65.20 ms | 257.62 ms |

All four runs returned identical output SHA-256 digests for each workload.
The earlier compact transport-only experiment (before glossary expansion)
measured 695,564 B. The shipped result adds the glossary while reducing
the previous shipped WASM by 201,766 B (22.4%). The ordinary full engine
independently returned every complete catalog and original-format commands
correctly; it is not a distributed web artifact. Strict malformed command
checks cover duplicate/unknown fields, extra tags and malformed unit
operations. Both pure JS modules have 100% line/branch coverage, and all
six targeted JS mutations fail their expected assertions. 62/62 browser
tests pass from both bases. No coverage or payload cap has changed.

## v0.40 structured author records

The added structured homebrew and portable library API increase the compact
optimized WASM to 751,947 B (54,127 B over v0.39), with a 1,187,039 B Pages
offline payload (10 files). All caps remain unchanged. Same deterministic
serial warmed benchmark, Omarchy ARM64 / Node 26: medians 64.65 ms for
50,000 rolls and 265.22 ms for 1,000 campaign edits. Both response SHA-256
digests match v0.39 and v0.38. All 63 browser tests pass at both deployment
bases; the exact live v0.10 artifact was upgraded to v0.40 offline with
character/campaign/homebrew identities and bookmarks retained.

## v0.56 convergence experiment

The exact v0.56 raw artifact was optimized independently with the already pinned
Binaryen 134.0.0, using the same target feature flags and `-Oz --converge` instead
of `-Oz`. Serial Node benchmark digests remained identical to the delivered
artifact for both workloads.

| Artifact | WASM bytes | 50,000 dice rolls | 1,000 campaign edits |
|---|---:|---:|---:|
| Delivered -Oz | 878,789 | 65.85 ms | 260.47 ms |
| -Oz --converge | 878,232 | 65.53 ms | 257.26 ms |

Only 557 bytes (0.063%) saved, with essentially unchanged runtime. Do not add an
extra optimizer convergence cycle to every build for this negligible gain.
The existing size gate remains intact. Continue measuring larger structural
reductions before the budget is exhausted.

## v0.59 similar-function merging experiment

Using the final v0.59 optimized module as input, pinned Binaryen 134.0.0
`--merge-similar-functions -Oz` with the same target feature flags produced
889,436 B instead of 890,031 B (595 B saved, 0.067%). Both deterministic
response digests matched. Serial medians were 66.11/66.15 ms (50,000 rolls)
and 261.81/259.70 ms (1,000 campaign edits), delivered/candidate. This
negligible reduction does not justify another optimizer pass. Existing
WASM and offline size limits remain unchanged.

## v0.62 compact diagnostic catalog experiment

An isolated source-only comparison of the final v0.61 engine used the same
stable compiler, web-release profile, and pinned Binaryen -Oz feature flags.
Replacing the 256 literal diagnostic callsites with compile-time FNV-1a
identifiers in the compact browser build reduced optimized engine bytes from
895,687 to 886,557 (9,130 B, 1.02%). FNV here is just a deterministic catalog
identity, not a security hash. Both response digests for successful workloads
were identical. Serial medians were 65.60/67.53 ms for 50,000 dice rolls and
259.30/261.87 ms for 1,000 campaign edits (old/candidate); the small difference
is within normal trial variance. The same original diagnostic strings are
compressed into the existing content-addressed, offline-cached reference asset
with a collision-checked generator. The native/default command API retains the
literal message; the compact browser transport explicitly identifies version 3
and resolves identifiers back to exact messages before UI logic sees them.
Malformed or unknown identifiers use an explicit reload message. All offline
artifact bytes remain counted, and the existing size caps are unchanged.

## v0.65 compact data deserialization

The four remaining internally tagged persisted enums (feat choices, homebrew
records, reference keys, and private DM pins) were measured in a source-only
v0.64 comparison. Compact externally tagged **input only** reduced the
optimized engine from 898,817 to 849,108 B (49,709 B, 5.53%). Both original
workload digests matched, with median 65.90/67.21 ms for 50,000 dice rolls
and 259.60/262.34 ms for 1,000 campaign edits (delivered/candidate). The
native/default engine and serializers retain the original kind-tagged document
schema. A single Rust macro defines both deserializers to prevent schema drift;
compact web transport v4 maps only explicit schema positions in transient
commands, not localStorage, portable backups, return objects, or free text.
Malformed and already externally-tagged data entering the browser adapter are
rejected rather than silently normalized. An end-to-end native/compact parity
fixture exercises all four enum families, import paths, exact original output,
and malformed rejection. Benchmark the actual shipping candidate with
`node scripts/benchmark-wasm.mjs --tagged old.wasm new.wasm` to compare populated
tagged documents and separately time transport encoding. Size and coverage
gates remain unchanged.

The verified v0.65 shipping artifact includes persistent spell effects and is
867,322 B (31,495 B below v0.64), with 1,395,828 B total offline payload.
Populated tagged fixture (12 homebrew creatures, a feat, three DM pins and a
bookmark), warmed serial medians v0.64 / v0.65: 320.88 / 315.71 ms for 1,000
campaign edits, 9.86 / 20.33 ms for 1,000 encodings, and 67.13 / 67.27 ms for
50,000 rolls. Both success digests match exactly. Encoding cost rose about
0.010 ms per request; this is a measured tradeoff for smaller WASM and
unchanged native/saved schema, not a claim of end-to-end speedup. All 86 browser
tests on both paths and the exact v0.10 offline migration passed.

### v0.68 target-specific allocation-only dependencies

On the exact v0.67 baseline, selecting the already-locked serde_json 1.0.157
and base64 0.22.1 allocation-only features for the WASM target reduced the
optimized engine from 894,251 to 877,728 B (16,523 B saved). Native dependencies
retain their original standard-library features. The isolated candidate kept
both deterministic success digests identical. Warm serial medians for
50,000 rolls were 64.71 / 64.41 ms and for 1,000 campaign edits 259.20 /
248.72 ms (baseline / candidate). This is a size optimization, not a claim
of general speedup; the existing 900,000 B engine and 1,500,000 B offline
budgets are unchanged.

The complete v0.68 engine, including nested inventory containers, is 879,970 B
with 1,417,843 B total offline payload. Both baseline response digests are still
identical; warm serial medians were 63.44 ms for rolls and 246.95 ms for
campaign edits. All 89 web tests on both paths, compact/native catalog parity,
malformed input checks, and actual v0.10 offline migration passed.

### v0.75 compact positional records experiment

Exact v0.74 baseline 897,902 B. An isolated browser-only no-inline experiment
on repeated lookup/validation accessors saved just 443 B (897,459 B), with
matching deterministic digests and campaign medians 246.09 / 246.14 ms; not
adopted.

A separate isolated candidate uses v5 transient positional decoding for
Campaign, Encounter, Participant, TacticalMap and Token only. Native and
persisted kind/object JSON serialization stays unchanged. The browser maps
only these exact schema paths, preserving defaults and rejecting unknown
record shapes; the engine reads typed tuples and rejects missing/extra fields.
It yielded 888,046 B (9,856 B smaller) with identical benchmark digests.
Warm serial populated/typed medians baseline / candidate: 64.03 / 65.02 ms
for 50,000 rolls; 295.56 / 292.93 ms for 1,000 campaign edits; browser
encoding alone 20.48 / 20.96 ms for 1,000 encodings. This is a measured size
optimization, not a general speed claim. Existing 900,000 B engine and
1,500,000 B offline budgets unchanged. The full v0.75 artifact and
native/compact validation will be recorded after its final verification.

A second isolated candidate expands positional encoding to Collection,
Campaigns and Entry (v6), retaining all v5 field order and old compatibility
paths in the benchmark adapter. On the completed v0.75 layer/undo code, the
v5 engine was 900,723 B (over the gate); v6 measured 897,637 B, a further
3,086 B saved. Populated deterministic roll and campaign output digests
match. Medians v5/v6: 65.14 / 65.57 ms for 50,000 rolls; 299.45 / 299.34 ms
for 1,000 campaign edits; encode alone 21.66 / 21.38 ms per 1,000. Typed
tuple field order is checked against the actual Rust structs in CI, and
the web input adapter retains explicit native defaults and rejects unknown
or malformed record shapes. No gate change.

Final v0.75: 897,637 B WASM and 1,462,226 B offline payload, including
the new map layers and reversible cell edits. Standard benchmark medians:
62.03 ms for 50,000 rolls and 242.08 ms for 1,000 campaign edits. Tagged
baseline/current medians 63.39/63.29 ms and 291.78/290.67 ms respectively;
identical tagged result digests, encoder medians 20.16/22.13 ms. Both
97-test browser suites passed; native and positional validation passed
with full coverage and the actual deployed v0.10 offline upgrade passed.

## Additional compact Character transport (v0.78)

Isolated exact v0.77 source with only transient Character positional decode
(v7): 897,637 B baseline → 891,940 B (5,697 B saved). Native/persisted
object JSON remains unchanged. Prior v4–v6 benchmark encoders retained.
Identical populated tagged roll/campaign response digests. Warm serial
medians baseline/candidate: 63.81/64.21 ms for 50,000 rolls,
299.63/295.84 ms for 1,000 campaign edits, and 22.77/23.89 ms for 1,000
encodings. The same-tree candidate is a size improvement, not a general
speed claim. Full v0.78 candidate must pass native/compact, actual old-save
upgrade and existing gates before counting.

Final v0.78: 891,940 B engine and 1,466,656 B offline payload;
100/100 browser cases on both paths. The regression suite caught the numeric
character ID in player journal commands being unintentionally tuple-adapted.
The adapter now restricts Character tuple conversion to the exact Rust
Command record paths, verified by a schema guard plus native/compact and
browser journal regressions. Native persisted objects and the actual v0.10
offline migration passed. Final standard medians 63.74/247.24 ms (roll/
campaign); tagged baseline/current 65.30/65.06 ms and 297.41/295.86 ms,
encoder 21.88/25.49 ms, identical tagged response digests. Existing budgets
and gates unchanged.

## Nested Character combat and spellbook tuples (v0.80)

Same-tree isolated v0.79 baseline 897,436 B → 893,032 B (4,404 B saved)
using v8 only for transient Combat and Spellbook records at Character
schema paths. Native serde defaults, saved JSON and responses stay
unchanged, older benchmark codecs retained. Tagged deterministic roll
and populated campaign digests match. Serial warm medians baseline/
candidate 63.68/65.01 ms (50,000 rolls), 290.04/289.42 ms (1,000 campaign
edits), 25.57/32.47 ms (1,000 encodings; an additional 6.90 μs per
encoding). Adopted for size headroom, not a speed claim. Full final
verification required before counting.

Final v0.80: 893,032 B WASM and 1,476,271 B offline payload; both
102-case browser suites, native/compact schema/default/malformed parity and
the real v0.10 offline upgrade passed. Standard medians 63.84/244.41 ms
(roll/campaign). Populated tagged baseline/current medians 64.54/65.74 ms,
295.62/295.87 ms and 27.07/32.80 ms encoding, identical tagged response
digests. Browser-only turn review does not mutate game state until the
explicit ordinary next-turn command. Budgets unchanged.

## Session and Library transient tuples (v0.83)

Exact v0.82 isolated source: v9 Session/Library typed positional records
896,819 B → 892,904 B (3,915 B saved). Native/saved object JSON preserved.
Existing v4–v8 benchmark encoders retained. Exact tagged roll and populated
campaign response digests, baseline/candidate warm serial medians
63.44/65.05 ms for 50,000 rolls; 293.26/290.84 ms for 1,000 campaign edits;
38.35/37.27 ms per 1,000 encodings. Adopt for size headroom subject to final
native/compact schema validation, regression and exact old-save migration.

The combined apply-plus-paired-reversal candidate exceeded both gates
(907,184 B WASM, 1,503,185 B offline), so v0.83 deliberately ships the
independently useful atomic reviewed damage apply only, with no batch
undo claim and no partial encounter-only undo. A future milestone can
add exact paired reversal after measured savings. The accepted candidate
also compacts transient CombatUndo and GroupDamageTarget records at
their exact encounter and campaign command locations, retaining native
object defaults and strict malformed-record rejection. Final application
candidate root preflight: 897,946 B WASM and 1,493,153 B offline;
existing budgets unchanged.

Final v0.83: 897,946 B WASM, 1,493,895 B offline payload; 105/105
browser cases on both paths, all native/compact gates and actual v0.10
offline migration passed. Standard medians 63.00/242.02 ms. Tagged
baseline/current medians 64.70/65.18 ms roll, 294.26/294.01 ms campaign,
32.89/38.50 ms encoding, with identical tagged response digests.

## Effect, economy and portable homebrew tuples (v0.84)

Isolated exact v0.83 baseline 897,946 B → 892,397 B (5,549 B saved).
Transient v10 positional encoding for ActionEconomy, SpellEffect and its
profile, HomebrewEntry and HomebrewBundle at exact persisted/command
locations; native object defaults, saves and responses unchanged. Tagged
roll and populated campaign digests identical. Warm medians 64.73/65.43
ms (50,000 rolls), 293.93/288.43 ms (1,000 campaign edits), 37.19/44.06 ms
(1,000 encodings), baseline/candidate. Adopt for measured size headroom
subject to complete final verification, not as a general speed claim.

Final v0.84: 893,922 B WASM, 1,492,468 B offline payload; 106/106
browser cases on both paths, all native/compact gates and actual v0.10
offline migration passed. Standard roll/campaign medians 64.10/241.15 ms.
Tagged baseline/current medians 65.01/64.58 ms roll, 292.89/287.28 ms
campaign, 37.14/38.30 ms encoding, with identical tagged response digests.

## Campaign and session profile tuples (v0.86)

Isolated exact v0.85 baseline 893,922 B → 877,478 B (16,444 B saved).
Transient v11 positional encoding for NPC, world, quest, companion, handout,
scene and timeline-event profiles and wrappers at exact persisted and command
locations. Native saves and responses remain objects; old adapter versions
remain intact. The tagged workload now includes all seven record types.
Identical native-result digests; warm baseline/candidate medians 64.40/64.56
ms for 50,000 rolls; 315.78/312.48 ms for 1,000 campaign edits; 41.29/45.85
ms for 1,000 request encodings. Adopt for size headroom, not a speed claim,
subject to final native, malformed tuple, browser and upgrade gates.

Final v0.86: 877,478 B WASM, 1,484,750 B offline payload; 108/108
browser tests on both paths, native/compact parity (all seven new profile
and wrapper layouts), full coverage gates and actual v0.10 offline migration
passed. Standard medians 63.65/244.33 ms. Tagged baseline/current medians
63.69/65.59 ms roll, 319.76/317.11 ms populated campaign,
40.98/45.22 ms encoding, identical response digests.

## Auxiliary campaign records (v0.92)

Isolated exact v0.91 baseline 877,478 B → 868,252 B (9,226 B saved).
Transient v12 positional encoding for party membership, preparation and
objectives, rewards and shares, recaps and private journals, encounter
completion. Native saved/response object layouts remain unchanged and prior
transport adapters remain intact. Tagged workload now populates these
records through native operations. Exact tagged response digests match.
Warm baseline/candidate medians: 65.16/65.17 ms (50,000 rolls),
332.04/327.21 ms (1,000 populated campaign edits), 49.60/52.89 ms
(1,000 request encodings). Adopt for measured size savings, not a general
speed claim, subject to final native, malformed tuple, browser and upgrade
gates.

Final v0.92: 868,252 B WASM, 1,486,916 B offline payload; 114/114
browser tests on both paths, exact native/compact auxiliary parity,
coverage gates and actual v0.10 offline migration passed. Standard
medians 63.86/245.00 ms. Tagged baseline/current medians 65.73/66.14 ms
roll, 335.33/334.38 ms populated campaign, 48.41/53.15 ms encoding;
identical response digests.

## Lazy independent D20 panel rendering (v0.93)

Exact v0.92 and v0.93 Pages builds, headless Chromium on Omarchy, synthetic
30-participant encounter at 390 × 844, five warm-up turns then three serial
samples of 30 turn changes. Both detail panels closed. Baseline created
300 save and 360 attack descendant nodes; candidate created zero. Total
document nodes 8,508 → 7,840; both builds hydrate exactly 300/360 nodes
when opened. Final round/turn, participant identities, HP and initiatives
match. Warm sample medians 954.7 → 829.4 ms (about 13.1% lower on this
specific workload); individual samples 954.7/978.6/934.7 vs
829.4/848.7/801.5 ms. Reproduce with
`node scripts/benchmark-group-panels.mjs BASELINE_PAGES CANDIDATE_PAGES`
using uninstrumented built artifacts; no general FPS claim.
Final WASM 868,252 B, offline payload 1,487,306 B; 115/115 root and Pages
tests, actual v0.10 offline upgrade and original gates pass. Standard
roll/campaign medians 64.63/243.73 ms, identical digests.

## Transient life, encounter history and map layers (v0.96)

Isolated v0.95 baseline 874,098 B → 870,911 B (3,187 B saved).
V13 positional transport extends the prior codecs to vitality (including
legacy native defaults), encounter events, map overlays and cell undo,
and nested direct group-damage restoration records. Persisted native
objects and response layouts are unchanged; older adapters remain.
The tagged workload now includes actual native temporary HP/history and
map-layer edits. Baseline/candidate response digests match exactly.
Warm medians: 64.04/65.84 ms (50,000 rolls), 356.12/353.40 ms
(1,000 populated campaign edits), 56.09/58.08 ms (1,000 encodings);
request sizes 19,243/19,007 B. Adopt for size savings, not a general speed
claim, subject to final parity, malformed tuple, coverage and offline gates.

Final v0.96: 870,960 B WASM, 1,497,934 B offline payload; 118/118
browser tests on both paths, strict native/compact parity, all coverage
gates and actual v0.10 offline update passed. Standard roll/campaign
medians 64.32/240.08 ms. Tagged baseline/current medians 65.37/65.92 ms
roll, 358.34/358.23 ms populated campaign and 57.00/62.04 ms encoding;
identical response digests.

## Transient character record fields (v0.97)

Isolated exact v0.96 WASM 870,960 B → 860,216 B (10,744 B saved).
V14 positional transport covers nested progression, feat decisions, class
levels, biography, origin, inventory and charges, combat attacks, features,
modifiers and spell choices. Existing native saved objects, responses,
validation, and previous adapters remain unchanged. The tagged workload
now populates actual nested inventory charges, attacks, resources and
modifiers; baseline/candidate exact response digests match. Warm medians:
64.41/64.61 ms (50,000 rolls), 365.73/362.44 ms (1,000 populated campaign
edits), 59.33/70.76 ms (1,000 encodings), request 19,427/19,099 B.
Adopt for measured size savings, not a general speed claim; the separate
encoding cost increased in this sample. Subject to final parity, mutation,
coverage, browser and offline migration gates.

Final v0.97: 860,216 B WASM, 1,491,974 B offline payload; 119/119
browser tests on both paths, exact native/compact parity, coverage gates
and actual v0.10 offline upgrade passed. Standard medians 63.18/243.81 ms.
Tagged baseline/current medians 66.00/63.73 ms roll, 370.12/370.12 ms
populated campaign, 59.75/69.94 ms encoding; identical response digests.

## Transient typed homebrew details (v0.101)

Isolated v0.100 baseline 860,216 B → 851,526 B (8,690 B saved).
V15 positional transport covers typed spell/item/creature details, creature
actions and nested save/damage prompts, and copied encounter homebrew
snapshots. Existing native objects, response layouts, validation and older
adapters remain intact. Populated tagged workload now uses actual native
typed homebrew records and a linked copied encounter snapshot. Exact
response digests match. Warm medians: 66.23/65.49 ms (50,000 rolls),
404.88/399.04 ms (1,000 populated campaign edits), 76.12/79.31 ms
(1,000 encodings), request 20,309/19,938 B. Adopt for measured size
savings, not a general speed claim; final parity, mutation, coverage,
browser and offline migration gates remain required.

Final v0.101: 851,526 B WASM, 1,489,397 B offline payload; 121/121
browser tests on both paths, exact native/compact typed detail and
snapshot parity, coverage gates and actual v0.10 offline migration
passed. Standard medians 64.80/240.44 ms. Tagged baseline/current
medians 65.15/65.20 ms roll, 407.45/402.47 ms populated campaign,
76.36/79.24 ms encoding; identical response digests.

## Transient journey, reward and HP-review records (v0.105)

The browser-only v16 transport now shares the existing strict typed tuple
visitor for the three remaining request-only records: journey estimates,
grant reward, and reviewed snapshot HP correction/reversal. Native request
objects retain their existing Debug/Deserialize API; backup documents and
responses are unchanged. All three exact native comparisons include
malformed extra/missing tuple fields and unknown object fields.

Omarchy ARM64, Rust 1.100.1, Node 26.15.1, identical pinned web-release
and Binaryen settings. Compare the v0.104 v15 engine and v0.105 v16 engine
serially using `node scripts/benchmark-wasm.mjs --transient old.wasm new.wasm`
and the existing `--tagged` run. Three warmed trials, median milliseconds;
commands repeat against the same synthetic input. All five transient
workload response digests, plus both tagged workload digests, match.

| Workload | Requests | v15 input bytes | v16 input bytes | v15 ms | v16 ms |
|---|---:|---:|---:|---:|---:|
| Roll | 50,000 | 72 | 72 | 65.12 | 66.27 |
| Campaign edit | 1,000 | 16,642 | 16,642 | 240.77 | 238.95 |
| Journey | 10,000 | 167 | 83 | 23.91 | 21.72 |
| Reward | 500 | 16,924 | 16,858 | 123.64 | 123.73 |
| Snapshot HP | 500 | 16,937 | 16,834 | 105.33 | 105.55 |
| Tagged campaign | 1,000 | 19,938 | 19,938 | 398.93 | 397.76 |

Optimized engine decreases from 851,526 to 845,851 bytes (5,675 bytes).
Tagged encoding median 79.46 → 78.36 ms. These are local engine timings,
not a general real-time or device performance claim. The 900,000 B WASM
and 1,500,000 B offline payload caps remain unchanged.

## Root command tuple transport (v0.107)

Browser v17 turns the 31 named root command payloads into typed positional
records, deriving both native named commands and compact WASM commands from
one Rust declaration. Unit tags are unchanged. Native request names, all
response/backup shapes and the previous JS codec versions remain unchanged.
The exact native parity corpus exercises every named root command and rejects
extra/missing positions, unknown fields, old wire payloads, duplicate tags and
all previous nested malformed-record fixtures.

Same Omarchy ARM64, stable Rust/web-release and pinned Binaryen flags.
Serial three-trial median comparison with the v0.106 v16 engine using
`--transient` and `--tagged`. All seven workload response digests match.

| Workload | Requests | v16 input bytes | v17 input bytes | v16 ms | v17 ms |
|---|---:|---:|---:|---:|---:|
| Roll | 50,000 | 72 | 31 | 64.54 | 60.06 |
| Campaign edit | 1,000 | 16,642 | 16,620 | 239.48 | 244.39 |
| Journey | 10,000 | 83 | 73 | 21.70 | 21.84 |
| Reward | 500 | 16,858 | 16,836 | 124.60 | 125.52 |
| Snapshot HP | 500 | 16,834 | 16,812 | 105.06 | 106.80 |
| Tagged campaign | 1,000 | 19,938 | 19,916 | 402.67 | 404.27 |

Engine size decreases from 845,851 to 840,760 B (5,091 B saved);
tagged encoding median 80.71 → 78.81 ms. This is a measured size/runtime
trade-off, not a general speed claim: campaign benchmarks are slightly
slower in this run. Existing payload budgets are unchanged.

## Campaign command tuple transport (v0.108)

Browser v18 extends the single-declaration typed input codec to all 79
campaign operations. The native named operation API and native
AddParticipant default quantity of one are unchanged; optional values,
explicit zero, and missing/extra fields stay distinct. Root v17 shapes
are unchanged. Persisted collections, backup documents and responses
are unchanged. The source field-order check covers all 79 operations,
with 32 valid actual campaign-operation parity fixtures including extra,
missing, old payload and unknown-field rejection; previous root and
nested tuple corruption tests remain in the suite.

Same Omarchy ARM64, stable Rust/web-release and pinned Binaryen flags.
Serial three-trial median comparison against the v0.107 v17 engine,
using `--transient` and `--tagged`. All seven workload response digests
match exactly.

| Workload | Requests | v17 input bytes | v18 input bytes | v17 ms | v18 ms |
|---|---:|---:|---:|---:|---:|
| Roll | 50,000 | 31 | 31 | 59.13 | 59.30 |
| Campaign edit | 1,000 | 16,620 | 16,597 | 245.32 | 244.11 |
| Journey | 10,000 | 73 | 73 | 21.36 | 21.76 |
| Reward | 500 | 16,836 | 16,836 | 124.71 | 125.27 |
| Snapshot HP | 500 | 16,812 | 16,812 | 107.61 | 106.88 |
| Tagged campaign | 1,000 | 19,916 | 19,893 | 399.97 | 406.00 |

Engine size decreases 840,760 → 746,823 B (93,937 B, about 11.2%).
Root-path offline payload, including the new creation confirmation UI,
decreases 1,496,292 → 1,408,064 B. Tagged encoding median 80.43 → 79.28 ms.
These are local deterministic engine measurements, not general speed
claims; the tagged campaign workload is slightly slower. Existing
900,000 B WASM/1,500,000 B payload caps remain unchanged.
