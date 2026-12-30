# v0.128 integration acceptance

This is the planned end of the current development sequence, not a
claim that all commercial D&D Beyond features or physical device
workflows are supported. This release is a public web app for local
private table play. Native candidates and the optional authenticated
loopback server remain independently tested previews. No public server,
downloadable release, or physical mobile/desktop claim is implied.

## Before the single integration pull request

Use exactly the final v0.128 commit for the following checks. Record
actual outputs, not just attempted jobs. Keep the 900,000-byte engine
and 1,500,000-byte offline bundle limits and existing CI gates.

- Validate coherent version metadata and lockfile:
  `python3 scripts/bump-milestone.py --check 128`.
- Run `cargo fmt --all --check`, `cargo clippy --locked --workspace --all-targets -- -D warnings`,
  `cargo test --locked --workspace`, and `cargo build --locked --release --workspace`.
- Run `python3 scripts/coverage.py`, `python3 scripts/check-reference.py`,
  `python3 scripts/mutation-smoke.py`, and `python3 scripts/server-smoke.py`.
  The native mutation sweep is an existing hosted CI gate.
- Run the existing checked-in dependency audits in CI. Do not replace
  any required passing check with a local approximation.
- In `web/`, execute `WAYFARER_BASE=/ npm run build` and `WAYFARER_BASE=/ npm test`;
  repeat with `WAYFARER_BASE=/clean-room-D-D-Beyond-rust-OpenAI-ChatGPT-dot/`.
  Check the build budget after each path using `python3 ../scripts/check-web-budget.py`.
- The browser suite includes the original Glassmere and Reedwater
  synthetic rehearsals, exact reviewed creation/advancement and undo,
  public packet and private backup/recovery, offline repair, and mobile
  viewport checks. These are automated fixtures, not human sessions.
- Run `node scripts/benchmark-wasm.mjs web/dist/generated/engine-*.wasm`.
  Keep deterministic benchmark inputs and record actual build sizes.
- With the retained, verified v0.10 Pages artifact and exact current
  Pages artifact, run `node scripts/check-upgrade.mjs OLD_ARTIFACT NEW_ARTIFACT 0.128`.
  It tests real old data, the new version, and an offline reload.

## After opening the integration PR

Wait for all exact-head required CI, including security checks. If a
check is red, fix the concrete issue without weakening gates and rerun
the exact candidate. Merge the verified PR, then verify that the
merged source tree matches the tested tree. Wait for main CI and Pages.

Download the exact Pages artifact, extract it, and compare its files
against the deployed app using:

```sh
python3 -B scripts/check-deployed-test.py
python3 scripts/check-deployed.py PATH_TO_EXTRACTED_ARTIFACT https://intrepion.github.io/clean-room-D-D-Beyond-rust-OpenAI-ChatGPT-dot/
```

The check compares bytes from the exact artifact with the actual
deployment, refuses redirects and reports every verified SHA-256.
It does not claim to enumerate server-only files. Then run the complete
browser suite on the actual deployed URL and the exact old-artifact
offline migration. Report the counts, tested commit, link and limitations,
and stop at v0.128. No additional features or intermediate PRs.

For practical use, see the [guided lifecycle](from-draft-to-table.md),
[Glassmere rehearsal](glassmere-table-rehearsal.md), and
[the project README](../README.md). Save a private collection backup
before changing devices; a player packet is not a private backup.
