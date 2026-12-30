# The Ferry at Reedwater

An original two-session tabletop adventure for two level-one characters. It is
intentionally compact: budget about an hour per session, or combine both into
one longer meeting. Adapt the pace and difficulty to your table. Nothing here
requires a particular outcome or a fight.

## Before play

In Wayfarer Ledger, choose **DM tools** (or All tools), open Campaigns → Try an
original sample adventure → Load Reedwater sample. Confirm the independent
copy. It creates Sable Reed (fighter) and Neri Vale (cleric), a private campaign,
two planning journal entries, NPCs, objectives and a tactical map. It does not
overwrite existing sheets or campaigns. For a fresh copy, load it again;
identities are remapped each time.

Select Sable or Neri from the character roster. Player tools shows the explicit
player brief; it is safe to preview and export that projection, not the
private campaign backup. All scene facts and names here are original. The
wolf's statistics and standard character rules are from SRD 5.2.1 (CC BY 4.0;
see NOTICE).

## Session one: The broken mooring

### Read aloud

The river is running high. A length of frayed rope hangs from the ferry dock,
and there is no boat on the other end. Bera has set a coil of spare line beside
her boots. She turns when she hears footsteps.

"Have you seen Nella? She was on the ferry when the lantern went out last
night. I've been waiting since dawn."

Ask each adventurer why they are at the dock and what they want to do first.

### Private DM notes

Bera is a dockhand who knows the river but fears the current. She saw the
lantern go out, not the accident. Tovin, a salvage worker, opened the sluice at
Silt Gate to clear a timber jam without telling Nella. The resulting surge
tore the ferry loose. Nella survived and sheltered above the water in the
bell house.

The party may secure a spare rope, borrow a skiff from the villagers, or wait
for the river to recede. Suggested checks are DC 10 Perception to spot the
spare rope, DC 12 Athletics to secure it, and DC 12 Persuasion to persuade
Tovin to help. A failure costs time, food, or a useful position; it does not
have to stop play. For swimming, falling, spell effects and difficult
terrain, adjudicate at the table.

At the gate, a frightened wolf is trapped by the water. It wants a way out.
Players can calm it, give it space, use a spell, take another route, or fight.
The encounter and grid are prepared in the ledger: start initiative using
the displayed example totals, or roll and edit your own. Reveal squares
and share the wolf token when the characters discover it. Move tokens
manually. Hit points in the encounter are snapshots, separate from each
character's sheet; apply actual character damage on the sheet as appropriate.
Record the outcome in the session timeline. Award 50 XP total once for
resolving the obstacle whether peacefully or by combat.

### Run one route, not all three

Open Session planner for The broken mooring. The route cards offer three
alternatives: repair the rope (risk a delay or supply), borrow the skiff
(risk a witness or repayment request), or wait on high ground (cost
daylight). Mark only the chosen card complete; the planner total is the
sum of alternative estimates, not a mandatory schedule. No card
automatically edits HP, grants rewards or resolves an encounter.

The Dock notice and Bell-house signal are separate draft handouts.
Preview then share only when the party discovers the clue. The player
projection excludes the private notes and the still-unshared card.
Use Private GM encounter status export when pausing a tactical scene;
never treat that report as player-safe.

## Session two: The evening bell

### Read aloud

From the bell house, the river looks almost silver in the late light. The
door downstairs is wedged against the stone, but a window above it stands
open. Someone calls from inside.

"Is that Bera? I'm all right. I could use a blanket, though."

### Private DM notes

Nella is cold but safe. The party needs to bring her home and decide how to
repair the crossing. Tovin can admit what he did, help repair the ferry, or
avoid taking responsibility if the party refuses to hear him out. Nella is
angry about the danger but would rather have the ferry working again than
punish him forever.

Let the adventurers choose whether to confront Tovin, negotiate a repair,
or ask the Reedwater Watch to mediate. A successful rescue earns 12 gp total
from the village (split once in Party rewards); give the players room to
accept, refuse, or spend part of it on repairs. The adventure can end with
the first evening ferry, or with the dock closed until morning.

Record the actual quest outcome and journal events, complete the relevant
rest if the table agrees, and export a fresh private campaign backup.
The prefilled journals and timeline entries are **plans**, not fabricated
completed sessions.

## Rehearsal and limitations

The automated browser rehearsal loads a private copy, uses the prepared
party and encounter, reveals and moves a token, rolls a wolf attack, edits
encounter and character health separately, records an event and grants a
reward, completes a rest, then reloads offline and copies the campaign.
This is scripted verification of the actual application workflow, not a
claim that a human group has played the adventure. The app does not enforce
all SRD rules, automate story choices or replace the DM's judgment.

The release-server smoke suite also rehearses this same authored fixture
using two separate synthetic player invitations, independently scoped HP
changes, a DM map reveal, and exact retained-revision recovery. It verifies
that private material remains outside the player projections, that stale
writes fail, and that the restored collection survives a restart. The contention extension runs two same-HP requests concurrently (exactly
one succeeds), independent player adjustments, a stale whole-document DM
write, native-reviewed route and reward, and restart/explicit restore.
These are local automated tests; the browser does not connect to the
server, and multi-device gameplay is not yet implemented.

```sh
cargo build --locked --release --workspace
python3 scripts/server-smoke.py
```

The authored fixture can be reproduced with the actual shared Rust CLI:

```sh
cargo build --locked -p wayfarer-cli
python3 scripts/generate-sample.py
```

The default script verifies the canonical checked-in bytes. After an
intentional scenario edit, pass `--write` and review the fixture diff.
