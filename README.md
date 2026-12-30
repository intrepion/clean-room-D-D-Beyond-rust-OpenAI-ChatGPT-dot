# Wayfarer Ledger

An independent tabletop role-playing companion with original code and visual identity, inspired by digital character builders. 5E compatible, using only the licensed SRD subset documented in [NOTICE](NOTICE.md).

**[Open the web app](https://intrepion.github.io/clean-room-D-D-Beyond-rust-OpenAI-ChatGPT-dot/)**

## Development milestone: v0.25 encounter history and completed results

The live app remains v0.10 until the [v0.1000 integration](docs/roadmap-v1000.md). Each campaign now supports up to 24 dated private journal entries (1,200 UTF-8 bytes each), editable and chronologically ordered with offline backups. Link up to ten party members per campaign, see live character levels/HP, or add guests/NPCs. Deleted characters retain their roster name. Prepare private agendas, separate player briefs with spoiler-safe text exports, and persistent checklists. Search and edit up to 50 NPCs per campaign, with roles, locations, attitude, private notes and a party-member relationship. Record locations and factions, link relationships and NPC affiliations, and retain the original location text when a link is removed. Track up to 40 quests per campaign with open/completed/failed status, notes, promised rewards and 20 reversible objective checkmarks per quest. Rewards are not automatically applied. Each dated session can include up to 20 ordered events with in-world time, private notes, and optional links to quests and encounters. Export a private standalone campaign and its linked characters; validated imports make independent copies with fresh internal IDs and preserve linked records. Do not share private campaign bundles with players; export the player brief instead. Save up to 12 reusable encounter templates per campaign, start fresh copies at full snapshot HP, duplicate encounters, or explicitly reset an existing fight without modifying character sheets. An aggregate storage guard rejects growth beyond the 4 MiB protocol budget without overwriting the ledger.
- All twelve SRD classes, levels 1–20, fixed hit point advancement, XP and proficiency progression, standard array and 27-point buy or manual final ability scores. Guided SRD species, backgrounds, language choices, ability bonuses and class skill training. Origin feature names and notes are reference material; size, speed, darkvision, Dwarven Toughness and skill effects are calculated. Other special abilities are not yet automated.
- Derived ability modifiers, saving throws, skill checks, passive perception, initiative and armor class.
- Hit points, armor/shield and simple inventory.
- d4 through d100, advantage/disadvantage, bounded roll history and unbiased browser-generated entropy.
- Local auto-save, validated JSON import/export, responsive and offline-capable web shell.
- Searchable compendium of 337 complete licensed SRD spell descriptions, 38 weapons, 330 full SRD creature stat blocks and 21 rules/condition summaries; offline reference, bookmarks, typed local homebrew spells/items/creatures/rules, whole-collection backup. Homebrew is descriptive, not executable.
- Spellbook: 337 distinct SRD spells with class memberships and school/ritual/concentration/material flags, class-level slots, prepared limits, attacks & DC, rituals, upcasting, concentration, Pact Magic short-rest recovery. Base single-class spellcasting; special subclass/feat spells and Mystic Arcanum, actual spell effects, Wizard copying rules are not automated.
- Combat tracking: 38 SRD weapons, derived attack/damage and critical dice, five coin denominations, temporary HP, death saves, stabilization, spent Hit Dice, long rests, manual conditions/exhaustion tracking. No automatic target adjudication, resistances, mastery or special class abilities.
- Up to ten local campaigns and four encounters per campaign (30 participants each), campaign notes, 330 licensed creature stat blocks including AC/HP/initiative/CR/XP, traits and actions, independent character/homebrew/manual snapshots, deterministic initiative and round tracker, bounded healing and damage. Plan encounter difficulty using the SRD 5.2.1 per-character XP budgets for mixed-level parties. Linked character levels populate the editable planning input, SRD creature XP is prefilled, NPC/homebrew/custom XP can be set or excluded at zero, and unknown XP prevents a complete estimate. Planning levels are temporary; participant XP survives copies, templates and offline reloads. No legacy XP multipliers. Actual difficulty and conditional monster effects remain GM-adjudicated. Each renamed SRD monster snapshot keeps its canonical creature identity. Browse full creature traits/actions, roll listed attack bonuses and individual dice components, and track limited base uses, recharge and custom counters per combatant. Resources are persistent and independent, refreshed manually or via a successful recharge roll; reset and fresh templates restore availability. No automatic targeting, damage application, spell-list automation or lair variants. The DM console previews the following turn, supports previous/next navigation with round boundaries and deterministic initiative ties, and saves one reversible health or initiative edit per encounter. Undo restores exact previous HP, temporary HP, death-save and initiative values without changing other encounters, character sheets, or campaign notes. Roster changes and explicit full reset clear the undo slot; it survives offline reload and private campaign imports. Previous turn does not undo unrelated combat effects. Each encounter participant tracks the 14 standard conditions, a remaining-round counter or an indefinite duration, and one named concentration effect. Explicit countdown expires timed conditions without affecting other combatants or character sheets; initiative navigation does not consume durations. The GM manually adjudicates saving throws and effect changes. Fresh templates and full reset clear conditions, concentration and spent resources. Encounter combatants now use the same tested damage, temporary HP and death-save mechanics as character sheets, without changing those sheets. Character snapshots default to death-save tracking; other creatures default to GM adjudication at zero HP, and the GM can enable tracking or explicitly set life status and HP. Normal or critical damage uses the manually entered damage amount. Stabilization, recorded/rolled death saves, and manual overrides are reversible health edits. The GM adjudicates condition and concentration consequences separately. The last health/initiative edit supports exact undo and redo, including offline reload and private imports. Each encounter also records the latest 256 meaningful changes with device timestamps (or an explicit missing time for older API commands). Finish with an outcome note, keep final HP/initiative and history read-only until reopening, or explicitly reset; fresh copies and templates start without the original history. Export a private encounter record as text. No-op and rejected edits create no history entries.
- Up to 20 independently saved characters, stable IDs, select/duplicate/delete, compact collection backups and automatic v0.1 migration. Corrupt saves are preserved for raw export; quota failures are recoverable in the open tab; another tab's newer save triggers a reload warning rather than a silent overwrite. This is best-effort local conflict detection, not simultaneous multi-tab transactions.
- Quick ability checks, saves, skills and initiative with normal/advantage/disadvantage rolls; section navigation, mobile-friendly layouts and a printable character summary. No copied D&D Beyond interface.

### Platform foundations

The web app has the complete current character, library and campaign experience. Native clients are deliberately small previews, not full web feature parity.

- Desktop: original winit/raw-wgpu collection reader and d20 roller. Export your whole collection from the web app, then run `cargo run --locked --release -p wayfarer-desktop --features native -- path/to/collection.json`. Arrow keys switch characters; R rolls; Esc closes. No changes to the exported file.
- iOS and Android: native SwiftUI/Kotlin sample builder, local single-character saves and d20 roller use the same Rust byte protocol. Run `ios/host-test.sh` or `android/host-test.sh` for host bridge evidence; see their build scripts for SDK-specific previews.
- Optional local server: bearer-authenticated Axum/official ConnectRPC snapshot API backed by SQLite; no accounts, hosted service, multiplayer or automatic cloud sync. See [server and native previews](docs/platforms.md). The offline web client does not contact it.

This is an independent tabletop companion, not a complete rules implementation or official product. Class features, spells, equipment restrictions, all species/background mechanics and server sync are later milestones.

## Run
Use the pinned Rust stable toolchain and Node 26.15.1. Install Playwright Chromium if running the browser tests.

```sh
cargo test --locked --workspace
cd web
npm ci
npm run build
npm run preview
```
Use the localhost URL printed by Astro. No database, API key or account needed. Export backups before clearing browser storage.

CLI:
```sh
echo '{"action":"roll","sides":20,"count":1,"bonus":2,"mode":"normal","entropy":[19]}' | cargo run --locked -p wayfarer-cli
```

See [architecture decisions](docs/architecture.md), [testing and benchmarks](docs/testing.md), and [rules attribution](NOTICE.md). Original software: MIT; attributed SRD material: CC BY 4.0.
