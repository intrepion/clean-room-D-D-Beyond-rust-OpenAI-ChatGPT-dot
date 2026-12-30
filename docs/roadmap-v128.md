# Wayfarer Ledger: v0.128 finishing roadmap

Oliver set v0.128 as the stopping point on December 30, 2026. This
supersedes the prior v0.1000 target. The 118 increments (v0.11–v0.128)
are the current scope; one integration pull request only when v0.128
has passed exact local checks. No intermediate PR or deployment.
The public v0.10 version remains unchanged until then.

The first 90 increments are checkpointed in the [earlier roadmap](roadmap-v50.md),
[second roadmap](roadmap-v100.md) and [historical backlog](roadmap-v1000.md).
Complete the current character creation lifecycle ([v0.101–v0.110](roadmap-v110.md))
and next advancement lifecycle ([v0.111–v0.120](roadmap-v120.md)) with
independently verified native rules, accessible local choices, exact
stale guards, and original synthetic play rehearsals.

## Last eight increments

Focus on the experience of actually running a private offline game,
rather than new platform infrastructure or broad commercial parity.

* **v0.121: campaign table readiness.** Read-only selected campaign review:
  linked character availability, selected session, prep tasks and encounters,
  and explicit manual/optional stages. Distinguish missing linked sheets
  from intentional unlinked NPC/retired entries. No auto changes.
* **v0.122: table readiness navigation.** Open/focus the relevant actual
  roster, prep, session or encounter control by stable identity. Handle
  duplicate names, archived campaigns and stale links without writing
  unrelated records or changing the selected scope silently.
* **v0.123: spoiler-safe player packet review.** Compose the existing
  authorized native player projections for a selected linked character
  and explicit session/map, including public recap and explicitly shared
  handouts. Nothing private, unshared or from another scope is included;
  exact selection and fresh review are required.
* **v0.124: offline player packet export.** Explicitly export the reviewed
  packet in an accessible, self-contained readable format, with selected
  scope and appropriate size bounds; no private backup is exposed.
  Test malicious-looking source text, stale review, duplicate names,
  independent offline use and privacy boundaries.
* **v0.125: table handoff and recovery.** Read-only private end-of-session
  review verifies exact selected campaign/session, pending conditions,
  encounter state and outstanding prep/reward choices; optional manual
  choices never silently modify ledger. Link existing private backups
  and explicit recovery flow without confusing them with player exports.
* **v0.126: original integrated tabletop rehearsal.** Play an original
  synthetic multi-character, multi-session scenario from guided creation
  to prep, combat and noncombat routing, advancement, player packet and
  private recovery. Include cancellation, stale review, offline continuation
  and independent restore. Use the existing original adventure where
  practical; no claim of actual human play or networked collaboration.
* **v0.127: compatibility and reliability hardening.** Verify archived
  and active collections, mobile and keyboard accessibility, v0.10
  upgrade and corrupt-file preservation, boundary-size behavior and
  targeted performance regressions with exact acceptance tests. Fix only
  observed issues; maintain all original coverage, security and size gates.
* **v0.128: final integration freeze.** Complete exact reproducible
  checklist, expanded cumulative regression and native mutation evidence,
  practical table-use documentation, and complete live/deployment
  acceptance fixture. Freeze the exact commit and open the single real
  integration PR. Wait for all required exact-head CI, including GitGuardian,
  rebase-merge the passing PR, verify the merged tree, main checks and
  Pages deployment, compare generated files, run full live browser
  regression and actual v0.10 offline migration. Stop feature development
  and updates after reporting the verified outcome.

Refine details to match observed native API/UX and keep each increment
meaningful rather than version-only. Preserve the existing original
architecture, 900 KB WASM/1.5 MB offline limits, security/performance gates
and per-component coverage. Use only original work and attributed CC BY
4.0 SRD 5.2.1 content; no proprietary D&D Beyond assets or exact commercial
parity claim. The long-term backlog is deferred, not an active task.
No personal Mac/Windows use, public server or downloadable release.
