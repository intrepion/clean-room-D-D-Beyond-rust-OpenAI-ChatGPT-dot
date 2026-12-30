# Wayfarer Ledger: v0.11–v0.50

Goal: run an actual tabletop campaign, from private prep to a live session and its aftermath. Build one tested increment at a time on codex/v11-v50, commit/push checkpoints, and open exactly one integration PR only after v0.1000 passes (see [continued roadmap](roadmap-v100.md) and [long-term roadmap](roadmap-v1000.md)); v0.50 and v0.100 are local checkpoints. v0.10 remains the public live baseline until then. No downloadable release without approval. Prioritize the browser/tablet experience, offline saves and user-controlled exports, and preserve compatibility with existing backups. Do not claim proprietary D&D Beyond content, accounts, purchases, or exact parity. Use only the CC BY 4.0 SRD 5.2.1 with attribution or original content; rule overrides remain visible.

| Version | Deliverable | Acceptance |
|---|---|---|
| 0.11 | Dated session journal | Multiple named notes, chronological history, isolated campaigns, migration and backup |
| 0.12 | Campaign party roster | Persistent player-character membership, custom NPCs and party summary, missing character handled |
| 0.13 | DM preparation dashboard | Session agenda, prep checklist, secrets vs player-visible notes |
| 0.14 | NPC directory | Named NPCs, roles, locations, attitude, search, cross references |
| 0.15 | Locations and factions | Linked locations/factions and relationship descriptions |
| 0.16 | Quests and objectives | Open/completed/failed statuses, task progress and rewards |
| 0.17 | Session timeline | Events, in-world date/time, encounter and quest links |
| 0.18 | Campaign export/import | Self-contained shareable campaign bundle, remapped IDs, collision handling |
| 0.19 | Encounter templates | Save, duplicate and reset encounters without corrupting current play |
| 0.20 | Encounter difficulty | SRD 5.2.1 XP budget, party levels, monster XP, explicit limitations |
| 0.21 | DM combat console | Fast start, active turn, previous/next, initiative ties and reversible changes |
| 0.22 | Monster actions | Licensed stat block attacks/actions, roll shortcuts, resource tracking |
| 0.23 | Combat conditions | Per-combatant conditions, durations, concentration, removal, visible status |
| 0.24 | Combat health | Temp HP, damage/healing controls, death saves and manual overrides |
| 0.25 | Encounter history | Timestamped action log, undo/redo, finish encounters and keep results |
| 0.26 | Party rewards | XP/coin distribution, loot ledger, undoable grants |
| 0.27 | Character resources | Inspiration, hit dice, limited-use features and rest refresh |
| 0.28 | Advancement workflow | ASI/feat decisions, prerequisites and level-up review |
| 0.29 | Multiclass progression | Level allocation, proficiency and prerequisite rules; distinguish unsupported options |
| 0.30 | Subclasses | Licensed SRD subclass choices and feature summaries with source tags |
| 0.31 | Feats and species traits | Licensed feature references, explicit mechanically supported subset |
| 0.32 | Equipment management | SRD item search, quantities, weight, attunement and custom gear |
| 0.33 | Character actions | Versatile/finesse/ranged weapons, mastery display, limited-use buttons |
| 0.34 | Spell management | Class-specific preparation/known limits, ritual and flexible slots |
| 0.35 | Cast resolution | Saving throw and attack prompts, damage dice, concentration and manual effects |
| 0.36 | Rest and downtime | Rest party workflows, recovery review, custom activity/expense log |
| 0.37 | Exploration | Travel pace, watches, supplies, exhaustion, time advancement |
| 0.38 | Tables and dice | Saved dice expressions, random tables with reproducible rolls and logs |
| 0.39 | Rules reference | Complete licensed rules index, cross links, source provenance and favorites |
| 0.40 | Homebrew author tools | Structured monsters/items/spells/feats with validation and portable exports |
| 0.41 | Player dashboard | Compact character actions, read-only campaign summary, safe player exports |
| 0.42 | Tactical maps | Local original/uploaded maps, grid scale, tokens and movement |
| 0.43 | DM map tools | Initiative-linked tokens, measurement, fog of war and separate player view |
| 0.44 | Local multiplayer foundation | Explicit opt-in LAN session, authenticated DM/player roles, no public cloud |
| 0.45 | Campaign collaboration | Invite/join, authorized views and commands, stale state handling and reconnect tests |
| 0.46 | Offline sync | Conflict-safe revision history, explicit resolution, no silent overwrite |
| 0.47 | Touch/mobile tabletop UX | Responsive player/DM navigation, keyboard accessibility, tablet and phone workflows |
| 0.48 | Native clients and portability | Extend tested native views/operations; disclose scope and untested platforms |
| 0.49 | Campaign rehearsal | Full original sample adventure and reproducible multi-session DM/player workflow |
| 0.50 | Integration and polish | Migration from live v0.10; bug fixing, exact-test quality and performance gates, end-to-end rehearsal, local integration and rehearsal; no PR or deployment |

Every increment must have real functional acceptance tests, regressions, deterministic rules and safe bounds. Do not increment version solely for documentation or placeholders. Revisit sequencing if a prerequisite needs to move earlier, preserving all 40 functional milestones. No system installs, public sync endpoint or releases without separate approval. User data stays local/private unless explicitly shared. Keep performance budgets and coverage gates intact; document limitations, not speculative parity claims.
