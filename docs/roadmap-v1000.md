# Wayfarer Ledger: historical long-term v0.1000 backlog

**Superseded December 30, 2026:** the owner set [v0.128 as the stopping point](roadmap-v128.md). The remaining long-term work below is a deferred backlog, not an active commitment. One integration PR at v0.128 only.

Oliver previously extended the development target on December 29, 2026. The historical plan kept the original
[0.11–0.50](roadmap-v50.md) and [0.51–0.100](roadmap-v100.md) milestones as
internal checkpoints, not release gates. The old target was v0.1000 and 990 increments; the current target is v0.128 and 118 increments. The public app remains v0.10 until the current integration PR passes.

The next 900 increments are grouped into the following 50-milestone work
streams. Expand each stream into numbered, independently testable acceptance
criteria before implementing it; use real play rehearsals and observed
coverage/UX gaps to choose the next concrete improvements. Never bump a version
merely to fill the count. Preserve the existing architecture, strict gates,
privacy, accessible offline workflows and lawful original/SRD 5.2.1 content.
Each range completes a reviewed vertical integration and regression run.

| Versions | Work stream | Concrete areas |
|---|---|---|
| 0.101–0.150 | Character lifecycle | Creation, custom origins, choices, feature interactions, advancement, leveling, equipment, sheet editing, reversible decisions, import |
| 0.151–0.200 | Campaign and adventure authoring | Prep, scene planning, branching events, templates, factions, quests, NPC relationships, private notes, handouts, export |
| 0.201–0.250 | Combat rules and DM pacing | Action economy, targeting, typed damage, conditions, reactions, initiative, linked snapshots, temporary effects, reversible adjudication |
| 0.251–0.300 | Spell and feature automation | Casting prerequisites, concentration, upcast, duration, damage/save previews, charges, resource sharing, subclasses, explicit rule limits |
| 0.301–0.350 | Compendium and source fidelity | Indexed licensed rules, search, source anchors, cross-links, spell/monster verification, reference navigation, bookmark tools |
| 0.351–0.400 | Homebrew and extensibility | Original authoring, typed stat blocks, features, custom items, rules presets, schema validation, versioning, import and conflict handling |
| 0.401–0.450 | Inventory and rewards | Containers, weight, coins, attunement, magic item charges, purchases/sales, party loot, ledger reconciliation, reversible rewards |
| 0.451–0.500 | Local maps and scene design | Grid/hex, terrain, tokens, layers, movement/elevation, labels, lighting previews, encounter previews, originals/local imports, undo |
| 0.501–0.550 | Virtual tabletop interaction | Keyboard/touch token moves, selection, area effects, player-visible views, turn cues, optional shared table, accessible alternatives |
| 0.551–0.600 | Exploration and long campaigns | Calendar, travel, rests, downtime, projects, supply, event clocks, encounter tables, journals, relationships and campaign archive |
| 0.601–0.650 | Private group play | Local/LAN owner and player roles, invitation lifecycle, per-record permissions, spoiler-safe projection, verified isolation, no public server |
| 0.651–0.700 | Persistence and recovery | Concurrent edits, offline queues, explicit conflicts, safe merges, schema migration, validated incremental backup, recovery and import rehearsal |
| 0.701–0.750 | Accessibility and usability | Screen reader order, keyboard-only, focus, contrast, typography, reduced motion, touch, scalable interfaces, print, usability fixtures |
| 0.751–0.800 | Native workflows | Shared Rust rules, desktop/player and GM workflow parity, native iOS/Android views, lifecycle, local file import, offline testing; no unapproved personal hardware use |
| 0.801–0.850 | International and customization | Locale-safe UI, Unicode search, number/date handling, opt-in translations, units, rule presets, user-configurable views; no fabricated localization |
| 0.851–0.900 | Performance and reliability | Profile measured bottlenecks in large campaigns, incremental views, bounded storage, startup, memory, bundle size, mutation/property tests, deterministic workloads |
| 0.901–0.950 | Original playable campaign suite | Diverse original adventures, different party sizes, advancement, treasure, exploration, encounters, player/GM evidence, complete playthrough and recovery |
| 0.951–0.1000 | Production hardening and integration | Independent parity/accuracy review, cross-platform test matrix, migrations from v0.10, accessibility, packaging and security checks, docs, exact artifact verification, final approved PR and deployment |

The first internal integration checkpoint at v0.100 is not a release.
The character lifecycle next ten acceptance targets are listed in
[roadmap-v110.md](roadmap-v110.md).

The old final verification target was v0.1000. The active v0.128 target now requires all 118 meaningful increments and cumulative regressions. Complete the exact-head CI review, rebase merge, main CI and Pages
deployment, verify deployed artifacts and full live rehearsal including the
actual v0.10 offline migration. No intermediate public release or deployment
without further user authorization. No claim of proprietary content, accounts,
purchases, or exact commercial-product parity.

### Verified internal v0.100 checkpoint

First 90 development increments verified locally, without opening a PR or
deploying. The final checkpoint runs the same native rules and coverage
gates (rules 4,796/4,796 lines, 1,622/1,622 branches), all 120 browser
scenarios on both root and Pages paths, 195 JS mutation cases, strict
native/compact transport parity, three synthetic loopback release smokes
and the actual live v0.10 offline migration. Root and Pages payload
checks passed before their regressions, and the original final check
passed: 860,216 B WASM, 1,494,558 B offline payload. Public main and
Pages remained v0.10. This is local evidence, not a claim of hosted CI
completion or human multiplayer testing. Continue only to the current v0.128 stopping point.
