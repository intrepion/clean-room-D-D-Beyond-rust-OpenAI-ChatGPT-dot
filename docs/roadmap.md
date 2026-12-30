# v0.2–v0.10: single integration PR

The v0.1 live site is the baseline. Milestones v0.1 through v0.10 are implemented incrementally with local regression tests and coverage, and integrated with one PR. Do not open a PR until v0.10 is complete. No new downloadable releases without separate approval.

| Milestone | User experience | Acceptance |
|---|---|---|
| v0.2 | Character collection, multiple named local characters, switch/create/duplicate/delete; versioned backup and migration | v0.1 save preserved, collections isolated, reload/offline and invalid import atomic |
| v0.3 | Level 1–20 single-class progression for all twelve SRD classes; ability generation and level-derived bonuses | all levels and class stats; no silently enforced unsupported class features |
| v0.4 | Guided ancestry/background choices, proficiencies, languages, feats/features and advancement | sourced SRD subset or original freeform data; rules restrictions explicit |
| v0.5 | Equipment, actions and combat sheet, rests, conditions, attacks, death saves | bounded tracked state, rules-derived damage/rolls, health and resource regression |
| v0.6 | Spellbook, spell slots, prepared and known spells, spell attack/DC, casting and rest | original catalog of only explicitly licensed SRD material, independent slot and DC reference tests |
| v0.7 | Searchable rules compendium, bookmarks and structured homebrew | typed validated content, clear source/license and no proprietary compendium |
| v0.8 | Encounter builder, initiative/turn tracker, creature stat blocks and campaign notes | deterministic round/state transitions, portable offline campaigns |
| v0.9 | Native and optional server foundations following approved architecture | actual tested functionality and explicit limitations; no mock native parity claims |
| v0.10 | Cohesive experience, accessibility, responsive UI, reliability and import/export, performance docs | all milestone regression checks and migrations, final single PR and live verification |

Do not represent a version-specific subset as full rules parity. Keep all rule logic portable and deterministic. Use original branding and the official CC BY 4.0 SRD 5.2.1 only for adapted rules data. 
