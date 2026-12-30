# Character lifecycle, first ten acceptance milestones (after v0.100)

The v0.100 application has a single basic identity form, separate guided SRD
origin/class training/advancement controls, separate gear and spell lists.
It can create real sheets; it does not yet present a cohesive guided
start-to-ready workflow. Keep all expert/manual paths and native rules
validation, document unsupported automation, avoid importing proprietary
content/branding. Reorder only if prerequisite emerges, never count a
version-only change.

* v0.101 **Read-only creation readiness**: visible Builder checklist for
  identity, ability-generation mode, guided origin vs manual, starting
  training, equipment and spell preparation where applicable. Derive from
  exact current sheet and authoritative native derived values. Distinguish
  optional/manual from missing, no auto edits, two tested character types.
* v0.102 **Missing-step navigation**: each checklist item focuses the actual
  accessible control; responsive layout, keyboard/touch tests, no unexpected
  save. Existing expert tools unaffected.
* v0.103 **New-character draft review**: preview current identity and ability
  method through native create/ability validation, without adding/selecting
  any sheet. Exact signature; change a score/name invalidates old review.
  Create only upon explicit approval; cancel/reload cannot create a sheet.
* v0.104 **Draft guided origin**: preview validated species/background and
  ability bonuses on the new draft before committing, distinguish final vs
  base scores, no double application. Native accepted/errors exactly match
  direct builder; manual path still valid.
* v0.105 **Draft class training**: preview legal starting skill choices,
  reconcile background skills via existing native validation. Test invalid
  duplicate, unsupported class, exact selection. No auto choices.
* v0.106 **Draft starting equipment**: choose armor/shield and example
  original equipment selection from SRD catalog references, preview AC,
  carried weight and inventory; no purchase or charge. Apply once at draft
  commit, no changes to other sheets.
* v0.107 **Draft spell preparation**: optional selected caster, limited to
  known supported rules; noncasters skip; show existing native spellbook
  validation and slot summary; exact selection. No auto casting.
* v0.108 **Atomic reviewed create**: commit explicit complete draft into
  collection once using native validation; preserve existing active sheet
  until accepted; test stale/double-click, cancel, error, hostile/malformed
  data. No durable draft unless explicitly added later.
* v0.109 **Draft save/resume**: only local optional draft separate from actual
  character collection, names/IDs never conflated, validate schema version;
  explicit discard, old ledger unaffected; actual offline reload test.
* v0.110 **Guided lifecycle integration**: two original sheets (martial and
  caster), review → creation → play → advancement, offline restore/export,
  accessibility checks, exact budgets/coverage, no fictional real-user test.

At each milestone one real behavioral acceptance and exact branch commit;
no intermediate PR/deploy. Design details subject to inspection of actual
current API. Preserve hard 900k WASM / 1.5M asset budgets: if UI costs push
over, measure actual improvements (e.g. more lazy DOM or current transport)
rather than moving features outside offline or weakening limits.
