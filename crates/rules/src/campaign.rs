//! Local campaign notes and isolated encounter snapshots.
use crate::{
    Error,
    combat::{CONDITIONS, Condition, Vitality},
    notes_ok,
};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

compact_record! {
pub struct Campaigns {
    pub next_id: u32,
    pub campaigns: Vec<Campaign>,
}
}
impl Default for Campaigns {
    fn default() -> Self {
        Self {
            next_id: 1,
            campaigns: Vec::new(),
        }
    }
}
compact_record! {
pub struct Campaign {
    pub id: u32,
    #[serde(default, skip_serializing_if = "crate::false_value")]
    pub archived: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub dm_pins: Vec<DmPin>,
    pub name: String,
    pub notes: String,
    pub encounters: Vec<Encounter>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sessions: Vec<Session>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub party: Vec<PartyMember>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub companions: Vec<Companion>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub prep: Option<Preparation>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub npcs: Vec<Npc>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub world: Vec<WorldEntry>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub quests: Vec<Quest>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub templates: Vec<Encounter>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub rewards: Vec<Reward>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub maps: Vec<crate::maps::TacticalMap>,
}
}
compact_data_enum! {
/// Private, ordered campaign screen shortcuts. A roll never modifies state.
pub enum DmPin, CompactDmPin, "DmPin" {
    Note {
        title: String,
        body: String,
    },
    Rule {
        key: String,
    },
    Roll {
        title: String,
        sides: u32,
        count: u8,
        bonus: i16,
        mode: crate::RollMode,
    },
}
}
fn validate_dm_pins(pins: &[DmPin]) -> Result<(), Error> {
    if pins.len() > 12 {
        return Err(invalid!("DM screen limit exceeded"));
    }
    let mut rules = BTreeSet::new();
    for pin in pins {
        match pin {
            DmPin::Note { title, body } => {
                if !crate::text_ok(title, 80) || body.trim().is_empty() || !notes_ok(body, 1200) {
                    return Err(invalid!("Invalid DM screen note"));
                }
            }
            DmPin::Rule { key } => {
                if !crate::library::RULES.iter().any(|r| r.key == key) || !rules.insert(key) {
                    return Err(invalid!("Unknown or duplicate pinned rule"));
                }
            }
            DmPin::Roll {
                title,
                sides,
                count,
                bonus,
                mode,
            } => {
                if !crate::text_ok(title, 80) {
                    return Err(invalid!("Invalid DM roll name"));
                }
                crate::dice_samples(*sides, *count, *bonus, mode)?;
            }
        }
    }
    Ok(())
}
/// Exact awards, not balance snapshots. Reversal subtracts only recorded deltas.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Reward {
    pub id: u32,
    pub title: String,
    pub loot: String,
    pub shares: Vec<RewardShare>,
    pub reversed: bool,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RewardShare {
    pub character_id: u32,
    pub name: String,
    pub xp: u32,
    pub coins: [u32; 5],
}
impl Reward {
    fn validate(&self) -> Result<(), Error> {
        if !crate::text_ok(&self.title, 80)
            || !notes_ok(&self.loot, 1200)
            || self.shares.is_empty()
            || self.shares.len() > 10
        {
            return Err(invalid!("Invalid reward"));
        }
        let mut recipients = BTreeSet::new();
        for share in &self.shares {
            if share.character_id == 0
                || !recipients.insert(share.character_id)
                || !crate::text_ok(&share.name, 80)
                || share.coins.iter().any(|&n| n > 999999)
            {
                return Err(invalid!("Invalid reward recipient"));
            }
        }
        if self.loot.trim().is_empty() && self.shares.iter().all(|s| s.xp == 0 && s.coins == [0; 5])
        {
            return Err(invalid!("Reward has no XP, coins or loot"));
        }
        Ok(())
    }
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Attitude {
    Friendly,
    Neutral,
    Hostile,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NpcProfile {
    pub name: String,
    pub role: String,
    pub location: String,
    pub attitude: Attitude,
    pub notes: String,
    pub party_member: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub location_id: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub faction_id: Option<u32>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Npc {
    pub id: u32,
    pub profile: NpcProfile,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorldKind {
    Location,
    Faction,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WorldProfile {
    pub kind: WorldKind,
    pub name: String,
    pub notes: String,
    pub related: Option<u32>,
    pub relationship: String,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WorldEntry {
    pub id: u32,
    pub profile: WorldProfile,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuestStatus {
    Open,
    Completed,
    Failed,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct QuestProfile {
    pub name: String,
    pub notes: String,
    pub reward: String,
    pub status: QuestStatus,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Quest {
    pub id: u32,
    pub profile: QuestProfile,
    pub objectives: Vec<PrepTask>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(deny_unknown_fields)]
pub struct Preparation {
    pub agenda: String,
    pub brief: String,
    pub tasks: Vec<PrepTask>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PrepTask {
    pub id: u32,
    pub title: String,
    pub done: bool,
}

/// Campaign-private reusable creature baselines, not live character sheets.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CompanionProfile {
    pub name: String,
    pub owner: Option<u32>,
    pub summoned: bool,
    pub ac: u8,
    pub max_hp: u16,
    pub initiative: i16,
    pub creature: Option<String>,
    pub notes: String,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Companion {
    pub id: u32,
    pub profile: CompanionProfile,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PartyMember {
    pub id: u32,
    pub name: String,
    pub character_id: Option<u32>,
}
compact_record! {
pub struct Session {
    pub id: u32,
    pub date: String,
    pub title: String,
    pub notes: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub events: Vec<TimelineEvent>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub scenes: Vec<Scene>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub handouts: Vec<Handout>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recap: Option<PlayerRecap>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub journals: Vec<JournalEntry>,
}
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PlayerRecap {
    pub text: String,
    pub revision: u32,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct JournalEntry {
    pub member: u32,
    pub notes: String,
    pub acknowledged: Option<u32>,
}
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct PlayerJournal {
    pub format: &'static str,
    pub version: u8,
    pub recap: String,
    pub revision: u32,
    pub notes: String,
    pub acknowledged: Option<u32>,
}
impl Session {
    fn journal_mut(&mut self, member: u32) -> &mut JournalEntry {
        if let Some(index) = self.journals.iter().position(|j| j.member == member) {
            return &mut self.journals[index];
        }
        self.journals.push(JournalEntry {
            member,
            notes: String::new(),
            acknowledged: None,
        });
        self.journals.last_mut().unwrap()
    }
    pub(crate) fn journal_projection(&self, member: u32) -> PlayerJournal {
        let entry = self.journals.iter().find(|j| j.member == member);
        PlayerJournal {
            format: "wayfarer-player-journal",
            version: 1,
            recap: self
                .recap
                .as_ref()
                .map_or_else(String::new, |r| r.text.clone()),
            revision: self.recap.as_ref().map_or(0, |r| r.revision),
            notes: entry.map_or_else(String::new, |j| j.notes.clone()),
            acknowledged: entry.and_then(|j| j.acknowledged),
        }
    }
}
impl Campaign {
    pub(crate) fn linked_member(&self, character: u32) -> Result<u32, Error> {
        self.party
            .iter()
            .find(|m| m.character_id == Some(character))
            .map(|m| m.id)
            .ok_or(invalid!("Character is not linked to this campaign"))
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Handout {
    pub id: u32,
    pub profile: HandoutProfile,
    pub shared: bool,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HandoutProfile {
    pub title: String,
    pub body: String,
    pub private_notes: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub png: Option<String>,
}
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct PlayerHandout {
    pub format: &'static str,
    pub version: u8,
    pub title: String,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub png: Option<String>,
}
impl Handout {
    pub(crate) fn player_projection(&self) -> PlayerHandout {
        PlayerHandout {
            format: "wayfarer-player-handout",
            version: 1,
            title: self.profile.title.clone(),
            body: self.profile.body.clone(),
            png: self.profile.png.clone(),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Scene {
    pub id: u32,
    pub profile: SceneProfile,
    pub done: bool,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SceneProfile {
    pub title: String,
    pub minutes: u16,
    pub notes: String,
    pub encounter: Option<u32>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EventProfile {
    pub title: String,
    pub world_time: String,
    pub notes: String,
    pub quest: Option<u32>,
    pub encounter: Option<u32>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct TimelineEvent {
    pub id: u32,
    pub profile: EventProfile,
}
fn valid_date(date: &str) -> bool {
    let b = date.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return false;
    }
    if !b
        .iter()
        .enumerate()
        .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
    {
        return false;
    }
    let number = |bytes: &[u8]| bytes.iter().fold(0u16, |n, b| n * 10 + u16::from(b - b'0'));
    let y = number(&b[..4]);
    let m = number(&b[5..7]);
    let d = number(&b[8..]);
    let days = match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if y.is_multiple_of(4) && (!y.is_multiple_of(100) || y.is_multiple_of(400)) => 29,
        2 => 28,
        _ => 0,
    };
    y > 0 && d > 0 && d <= days
}
fn session_order(s: &Session) -> (&str, u32) {
    (&s.date, s.id)
}
compact_record! {
pub struct Encounter {
    pub id: u32,
    pub name: String,
    pub round: u32,
    pub turn: Option<u32>,
    pub participants: Vec<Participant>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub spell_effects: Vec<SpellEffect>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undo_edit: Option<CombatUndo>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub redo_edit: Option<CombatUndo>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub history: Vec<EncounterEvent>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub completion: Option<EncounterCompletion>,
}
}
compact_record! {
/// Encounter-local bookkeeping; no automatic spell effects or slot spending.
pub struct SpellEffectProfile {
    pub name: String,
    pub source: Option<u32>,
    pub targets: Vec<u32>,
    /// Zero = indefinite, or expired when active is false.
    pub rounds: u16,
    pub concentration: bool,
    pub active: bool,
}
}
compact_record! {
pub struct SpellEffect {
    pub id: u32,
    pub profile: SpellEffectProfile,
}
}
const HISTORY_LIMIT: usize = 256;
const MAX_TIMESTAMP: u64 = 253_402_300_799_999;
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EncounterEvent {
    pub round: u32,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timestamp_ms: Option<u64>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EncounterCompletion {
    pub notes: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub timestamp_ms: Option<u64>,
}
fn valid_timestamp(value: Option<u64>) -> bool {
    value.is_none_or(|ms| ms <= MAX_TIMESTAMP)
}
compact_record! {
/// Explicit GM bookkeeping only; no implicit attacks, movement or turn reset.
#[derive(Copy)]
pub struct ActionEconomy {
    pub action: bool,
    pub bonus: bool,
    pub reaction: bool,
    pub movement_limit: u16,
    pub movement_used: u16,
}
}
impl ActionEconomy {
    fn valid(self) -> bool {
        self.movement_limit <= 1000 && self.movement_used <= self.movement_limit
    }
}
compact_record! {
#[derive(Copy)]
pub struct CombatUndo {
    pub id: u32,
    pub hp: u16,
    pub initiative: i16,
    #[serde(default, skip_serializing_if = "Vitality::is_default")]
    pub vitality: Vitality,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub death_saves: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub economy: Option<ActionEconomy>,
}
}
compact_record! {
pub struct GroupDamageTarget {
    pub expected: CombatUndo,
    pub amount: u16,
    pub critical: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub restore: Option<GroupHealthRestore>,
}
}
compact_record! {
pub struct GroupHealthRestore {
    pub hp: u16,
    pub vitality: Vitality,
}
}
impl From<&Participant> for CombatUndo {
    fn from(p: &Participant) -> Self {
        Self {
            id: p.id,
            hp: p.hp,
            initiative: p.initiative,
            vitality: p.vitality,
            death_saves: p.death_saves,
            economy: p.economy,
        }
    }
}
compact_record! {
pub struct Participant {
    pub id: u32,
    pub name: String,
    pub ac: u8,
    pub max_hp: u16,
    pub hp: u16,
    pub initiative: i16,
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub xp: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub creature: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub companion: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub homebrew_snapshot: Option<HomebrewCreatureSnapshot>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub resources: Vec<(String, u8)>,
    // Zero rounds means the condition is explicitly removed by the GM.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub conditions: Vec<(Condition, u8)>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub concentration: Option<String>,
    #[serde(default, skip_serializing_if = "Vitality::is_default")]
    pub vitality: Vitality,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub death_saves: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub economy: Option<ActionEconomy>,
}
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HomebrewCreatureSnapshot {
    pub name: String,
    pub description: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub details: Option<crate::library::CreatureDetails>,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LifeStatus {
    Active,
    Unstable,
    Stable,
    Dead,
}
#[derive(Debug, Deserialize)]
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum VitalityChange {
    Damage { amount: u16, critical: bool },
    Heal { amount: u16 },
    TemporaryHp { amount: u16 },
    DeathSave { roll: u8 },
    Stabilize,
    OverrideHealth { hp: u16, life: LifeStatus },
    TrackDeathSaves { enabled: bool },
}
impl Participant {
    // Keep legacy/manual counters at 20. Only a saved, typed homebrew
    // snapshot can supply a different bound for its exact resource identity.
    fn resource_max(&self, name: &str) -> u8 {
        if let Some(details) = self
            .homebrew_snapshot
            .as_ref()
            .and_then(|s| s.details.as_ref())
        {
            if name == "Homebrew legendary uses" {
                return details
                    .lair_legendary_uses
                    .or(details.legendary_uses)
                    .unwrap_or(20);
            }
            if let Some(action) = name
                .strip_prefix("Homebrew action: ")
                .and_then(|n| details.actions.iter().find(|a| a.name == n))
            {
                return if action.recharge_min.is_some() {
                    1
                } else {
                    action.uses_per_day.unwrap_or(20)
                };
            }
        }
        20
    }
    pub fn tracks_death_saves(&self) -> bool {
        self.death_saves
            .unwrap_or(self.source == "Character snapshot")
    }
    fn apply_vitality(&mut self, change: VitalityChange) -> Result<(), Error> {
        let mut hp = self.hp as i16;
        let max = self.max_hp as i16;
        let track = self.tracks_death_saves();
        match change {
            VitalityChange::Damage { amount, critical } => self
                .vitality
                .damage(&mut hp, max, amount, critical, track)?,
            VitalityChange::Heal { amount } => self.vitality.heal(&mut hp, max, amount)?,
            VitalityChange::TemporaryHp { amount } => self.vitality.temporary_hp = amount,
            VitalityChange::DeathSave { roll } => {
                if !track {
                    return Err(invalid!("Enable death save tracking first"));
                }
                self.vitality.death_save(&mut hp, roll)?;
            }
            VitalityChange::Stabilize => {
                if !track {
                    return Err(invalid!("Enable death save tracking first"));
                }
                self.vitality.stabilize(hp)?;
            }
            VitalityChange::OverrideHealth { hp: value, life } => {
                if value > self.max_hp || (value > 0) != (life == LifeStatus::Active) {
                    return Err(invalid!("Manual life status must match HP"));
                }
                hp = value as i16;
                self.vitality.reset_death();
                match life {
                    LifeStatus::Stable => self.vitality.stable = true,
                    LifeStatus::Dead => self.vitality.die(),
                    _ => {}
                }
            }
            VitalityChange::TrackDeathSaves { enabled } => {
                self.death_saves = Some(enabled);
                if !enabled && !self.vitality.dead {
                    self.vitality.reset_death();
                }
            }
        }
        self.hp = hp as u16;
        Ok(())
    }
}
fn one_participant() -> u8 {
    1
}
fn order(p: &Participant) -> (std::cmp::Reverse<i16>, u32) {
    (std::cmp::Reverse(p.initiative), p.id)
}
fn replace_participant_condition(p: &mut Participant, condition: Condition, rounds: Option<u8>) {
    p.conditions.retain(|(old, _)| *old != condition);
    if let Some(value) = rounds {
        p.conditions.push((condition, value));
    }
}
impl Encounter {
    fn sort(&mut self) {
        self.participants.sort_by_key(order);
    }
    fn advance(&mut self) {
        let index = self
            .participants
            .iter()
            .position(|p| Some(p.id) == self.turn);
        self.turn = match index {
            Some(i) if i + 1 < self.participants.len() => Some(self.participants[i + 1].id),
            _ => {
                self.round = self.round.saturating_add(1);
                self.participants.first().map(|p| p.id)
            }
        }
    }
    fn previous(&mut self) -> Result<(), Error> {
        let i = self
            .participants
            .iter()
            .position(|p| Some(p.id) == self.turn)
            .ok_or(invalid!("Start encounter first"))?;
        let previous = if i != 0 {
            i - 1
        } else {
            if self.round == 1 {
                return Err(invalid!("Already at first turn"));
            }
            self.round -= 1;
            self.participants.len() - 1
        };
        self.turn = Some(self.participants[previous].id);
        Ok(())
    }
    fn participant_mut(&mut self, id: u32) -> Result<&mut Participant, Error> {
        self.participants
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or(invalid!("Unknown participant"))
    }
    fn group_health_review(
        &self,
        round: u32,
        turn: Option<u32>,
        count: usize,
        ids: BTreeSet<u32>,
    ) -> Result<(), Error> {
        if self.round != round
            || self.turn != turn
            || !(1..=10).contains(&count)
            || ids.len() != count
        {
            return Err(invalid!("Invalid or stale group health review"));
        }
        Ok(())
    }
    fn reviewed_health_target(&mut self, expected: CombatUndo) -> Result<&mut Participant, Error> {
        let p = self.participant_mut(expected.id)?;
        if CombatUndo::from(&*p) != expected {
            return Err(invalid!("Reviewed health target changed"));
        }
        Ok(p)
    }
    fn clear_partial_group_undo(&mut self, changed: bool) {
        if changed {
            self.undo_edit = None;
            self.redo_edit = None;
        }
    }
    fn edit_participant(
        &mut self,
        id: u32,
        apply: impl FnOnce(&mut Participant) -> Result<(), Error>,
    ) -> Result<(), Error> {
        let p = self.participant_mut(id)?;
        let before = CombatUndo::from(&*p);
        apply(p)?;
        if before != CombatUndo::from(&*p) {
            self.undo_edit = Some(before);
            self.redo_edit = None;
        }
        Ok(())
    }
    fn undo_combat_edit(&mut self) -> Result<(), Error> {
        let undo = self
            .undo_edit
            .take()
            .ok_or(invalid!("No combat edit to undo"))?;
        let p = self.participant_mut(undo.id)?;
        let redo = CombatUndo::from(&*p);
        p.hp = undo.hp;
        p.initiative = undo.initiative;
        p.vitality = undo.vitality;
        p.death_saves = undo.death_saves;
        p.economy = undo.economy;
        self.redo_edit = Some(redo);
        self.sort();
        Ok(())
    }
    fn redo_combat_edit(&mut self) -> Result<(), Error> {
        let redo = self
            .redo_edit
            .take()
            .ok_or(invalid!("No combat edit to redo"))?;
        let p = self.participant_mut(redo.id)?;
        let undo = CombatUndo::from(&*p);
        p.hp = redo.hp;
        p.initiative = redo.initiative;
        p.vitality = redo.vitality;
        p.death_saves = redo.death_saves;
        p.economy = redo.economy;
        self.undo_edit = Some(undo);
        self.sort();
        Ok(())
    }
    fn valid_saved_edit(&self, edit: Option<CombatUndo>) -> bool {
        edit.is_none_or(|undo| {
            (-100..=100).contains(&undo.initiative)
                && undo.vitality.validate(undo.hp as i16).is_ok()
                && undo.economy.is_none_or(ActionEconomy::valid)
                && self
                    .participants
                    .iter()
                    .any(|p| p.id == undo.id && undo.hp <= p.max_hp)
        })
    }
    fn append_history(&mut self, text: String, timestamp_ms: Option<u64>) {
        if self.history.len() == HISTORY_LIMIT {
            self.history.remove(0);
        }
        self.history.push(EncounterEvent {
            round: self.round,
            text,
            timestamp_ms,
        });
    }
}
impl Campaigns {
    pub fn validate(&self) -> Result<(), Error> {
        if self.next_id == 0 || self.campaigns.len() > 10 {
            return Err(invalid!("Campaign capacity or ID invalid"));
        }
        let mut ids = BTreeSet::new();
        let mut id = |n| n > 0 && n < self.next_id && ids.insert(n);
        for c in &self.campaigns {
            validate_dm_pins(&c.dm_pins)?;
            if !id(c.id)
                || !crate::text_ok(&c.name, 80)
                || c.notes.chars().count() > 1000
                || c.encounters.len() > 4
            {
                return Err(invalid!("Invalid campaign"));
            }
            if c.maps.len() > 4 {
                return Err(invalid!("Map capacity exceeded"));
            }
            for map in &c.maps {
                if !id(map.id) {
                    return Err(invalid!("Invalid map ID"));
                }
                map.validate(&mut id)?;
                map.validate_links(&c.encounters)?;
            }
            if c.sessions.len() > 24
                || c.sessions
                    .windows(2)
                    .any(|p| session_order(&p[0]) > session_order(&p[1]))
            {
                return Err(invalid!("Invalid session journal"));
            }
            for session in &c.sessions {
                if !id(session.id)
                    || !valid_date(&session.date)
                    || !crate::text_ok(&session.title, 80)
                    || !notes_ok(&session.notes, 1200)
                    || session.events.len() > 20
                    || session.scenes.len() > 20
                    || session.handouts.len() > 12
                    || session.journals.len() > 10
                {
                    return Err(invalid!("Invalid session entry"));
                }
                let revision = session.recap.as_ref().map_or(0, |r| r.revision);
                if session
                    .recap
                    .as_ref()
                    .is_some_and(|r| r.revision == 0 || !notes_ok(&r.text, 1200))
                {
                    return Err(invalid!("Invalid player recap"));
                }
                let mut members = BTreeSet::new();
                for entry in &session.journals {
                    if !members.insert(entry.member)
                        || !c.party.iter().any(|m| m.id == entry.member)
                        || !notes_ok(&entry.notes, 1200)
                        || entry.acknowledged.is_some_and(|r| r == 0 || r > revision)
                    {
                        return Err(invalid!("Invalid player journal"));
                    }
                }
                for handout in &session.handouts {
                    let p = &handout.profile;
                    if !id(handout.id)
                        || !crate::text_ok(&p.title, 80)
                        || !notes_ok(&p.body, 4000)
                        || !notes_ok(&p.private_notes, 1200)
                        || (p.body.trim().is_empty() && p.png.is_none())
                        || p.png
                            .as_ref()
                            .is_some_and(|png| !crate::handout_image::valid_png(png))
                    {
                        return Err(invalid!("Invalid handout"));
                    }
                }
                for scene in &session.scenes {
                    let p = &scene.profile;
                    if !id(scene.id)
                        || !crate::text_ok(&p.title, 80)
                        || !(1..=240).contains(&p.minutes)
                        || !notes_ok(&p.notes, 1200)
                        || p.encounter
                            .is_some_and(|id| !c.encounters.iter().any(|e| e.id == id))
                    {
                        return Err(invalid!("Invalid planned scene"));
                    }
                }
                for event in &session.events {
                    let p = &event.profile;
                    if !id(event.id)
                        || !crate::text_ok(&p.title, 80)
                        || !crate::text_ok(&p.world_time, 80)
                        || !notes_ok(&p.notes, 2048)
                        || p.quest
                            .is_some_and(|id| !c.quests.iter().any(|q| q.id == id))
                        || p.encounter
                            .is_some_and(|id| !c.encounters.iter().any(|e| e.id == id))
                    {
                        return Err(invalid!("Invalid timeline event"));
                    }
                }
            }
            if c.party.len() > 10 {
                return Err(invalid!("Party capacity exceeded"));
            }
            let mut linked = BTreeSet::new();
            for member in &c.party {
                if !id(member.id)
                    || !crate::text_ok(&member.name, 80)
                    || member
                        .character_id
                        .is_some_and(|n| n == 0 || !linked.insert(n))
                {
                    return Err(invalid!("Invalid or duplicate party member"));
                }
            }
            if c.companions.len() > 20 {
                return Err(invalid!("Companion directory is full"));
            }
            for companion in &c.companions {
                let p = &companion.profile;
                if !id(companion.id)
                    || !crate::text_ok(&p.name, 80)
                    || !notes_ok(&p.notes, 1024)
                    || !(1..=40).contains(&p.ac)
                    || !(1..=10000).contains(&p.max_hp)
                    || !(-100..=100).contains(&p.initiative)
                    || p.owner
                        .is_some_and(|owner| !c.party.iter().any(|member| member.id == owner))
                    || p.creature
                        .as_ref()
                        .is_some_and(|name| !crate::creature_names::contains(name))
                {
                    return Err(invalid!("Invalid companion profile"));
                }
            }
            if c.rewards.len() > 80 {
                return Err(invalid!("Reward ledger is full"));
            }
            for reward in &c.rewards {
                if !id(reward.id) {
                    return Err(invalid!("Invalid reward ID"));
                }
                reward.validate()?;
            }
            if c.quests.len() > 40 {
                return Err(invalid!("Quest capacity exceeded"));
            }
            for q in &c.quests {
                let p = &q.profile;
                if !id(q.id)
                    || !crate::text_ok(&p.name, 80)
                    || !notes_ok(&p.notes, 4096)
                    || !notes_ok(&p.reward, 1024)
                    || q.objectives.len() > 20
                {
                    return Err(invalid!("Invalid quest"));
                }
                for objective in &q.objectives {
                    if !id(objective.id) || !crate::text_ok(&objective.title, 80) {
                        return Err(invalid!("Invalid objective"));
                    }
                }
            }
            if c.world.len() > 60 {
                return Err(invalid!("World directory is full"));
            }
            for w in &c.world {
                let p = &w.profile;
                if !id(w.id)
                    || !crate::text_ok(&p.name, 80)
                    || !notes_ok(&p.notes, 4096)
                    || !notes_ok(&p.relationship, 1024)
                    || p.related.is_some_and(|other| {
                        other == w.id || !c.world.iter().any(|entry| entry.id == other)
                    })
                {
                    return Err(invalid!("Invalid world entry"));
                }
            }
            if c.npcs.len() > 50 {
                return Err(invalid!("NPC directory is full"));
            }
            for n in &c.npcs {
                let p = &n.profile;
                if !id(n.id)
                    || !crate::text_ok(&p.name, 80)
                    || !crate::text_ok(&p.role, 80)
                    || !crate::text_ok(&p.location, 80)
                    || !notes_ok(&p.notes, 2048)
                    || p.party_member
                        .is_some_and(|member| !c.party.iter().any(|m| m.id == member))
                    || p.location_id.is_some_and(|id| {
                        !c.world
                            .iter()
                            .any(|w| w.id == id && w.profile.kind == WorldKind::Location)
                    })
                    || p.faction_id.is_some_and(|id| {
                        !c.world
                            .iter()
                            .any(|w| w.id == id && w.profile.kind == WorldKind::Faction)
                    })
                {
                    return Err(invalid!("Invalid NPC profile"));
                }
            }
            if let Some(prep) = &c.prep {
                if !notes_ok(&prep.agenda, 8192)
                    || !notes_ok(&prep.brief, 8192)
                    || prep.tasks.len() > 20
                {
                    return Err(invalid!("Invalid session preparation"));
                }
                for task in &prep.tasks {
                    if !id(task.id) || !crate::text_ok(&task.title, 80) {
                        return Err(invalid!("Invalid preparation task"));
                    }
                }
            }
            if c.templates.len() > 12
                || c.templates.iter().any(|e| {
                    e.round != 1
                        || e.turn.is_some()
                        || e.undo_edit.is_some()
                        || e.redo_edit.is_some()
                        || !e.history.is_empty()
                        || !e.spell_effects.is_empty()
                        || e.completion.is_some()
                        || e.participants.iter().any(|p| {
                            p.hp != p.max_hp
                                || !p.vitality.is_default()
                                || !p.resources.is_empty()
                                || !p.conditions.is_empty()
                                || p.concentration.is_some()
                                || p.economy.is_some()
                        })
                })
            {
                return Err(invalid!("Invalid encounter template"));
            }
            for e in c.encounters.iter().chain(&c.templates) {
                if !id(e.id)
                    || !crate::text_ok(&e.name, 80)
                    || e.participants.len() > 30
                    || e.round == 0
                    || !e.valid_saved_edit(e.undo_edit)
                    || !e.valid_saved_edit(e.redo_edit)
                    || (e.undo_edit.is_some() && e.redo_edit.is_some())
                    || e.history.len() > HISTORY_LIMIT
                    || e.history.iter().any(|event| {
                        event.round == 0
                            || !crate::text_ok(&event.text, 300)
                            || !valid_timestamp(event.timestamp_ms)
                    })
                    || e.completion.as_ref().is_some_and(|completion| {
                        !crate::text_ok(&completion.notes, 240)
                            || !valid_timestamp(completion.timestamp_ms)
                    })
                    || e.turn
                        .is_some_and(|t| !e.participants.iter().any(|p| p.id == t))
                    || e.participants
                        .windows(2)
                        .any(|p| order(&p[0]) > order(&p[1]))
                {
                    return Err(invalid!("Invalid encounter"));
                }
                if e.spell_effects.len() > 16 {
                    return Err(invalid!("Spell effect capacity exceeded"));
                }
                let mut concentrating = BTreeSet::new();
                for effect in &e.spell_effects {
                    let profile = &effect.profile;
                    let member = |id| e.participants.iter().any(|p| p.id == id);
                    let mut targets = BTreeSet::new();
                    if !id(effect.id)
                        || !crate::text_ok(&profile.name, 80)
                        || profile.rounds > 999
                        || profile.targets.is_empty()
                        || profile
                            .targets
                            .iter()
                            .any(|&target| !member(target) || !targets.insert(target))
                        || profile.source.is_some_and(|source| !member(source))
                        || (profile.concentration && profile.source.is_none())
                        || (profile.active
                            && profile.concentration
                            && !concentrating.insert(profile.source))
                    {
                        return Err(invalid!(
                            "Invalid spell effect or duplicate active concentration"
                        ));
                    }
                }
                let mut linked_companions = BTreeSet::new();
                for p in &e.participants {
                    if p.companion.is_some_and(|id| {
                        !c.companions.iter().any(|companion| companion.id == id)
                            || !linked_companions.insert(id)
                    }) || !id(p.id)
                        || !crate::text_ok(&p.name, 100)
                        || !crate::text_ok(&p.source, 100)
                        || !(1..=40).contains(&p.ac)
                        || !(1..=10000).contains(&p.max_hp)
                        || p.hp > p.max_hp
                        || p.vitality.validate(p.hp as i16).is_err()
                        || p.economy.is_some_and(|economy| !economy.valid())
                        || !(-100..=100).contains(&p.initiative)
                        || p.xp.is_some_and(|xp| xp > MAX_THREAT_XP)
                        || p.creature
                            .as_ref()
                            .is_some_and(|name| !crate::creature_names::contains(name))
                        || p.homebrew_snapshot.as_ref().is_some_and(|snapshot| {
                            p.source != "Homebrew snapshot"
                                || p.creature.is_some()
                                || !crate::library::valid_homebrew_text(
                                    &snapshot.name,
                                    &snapshot.description,
                                )
                                || snapshot
                                    .details
                                    .as_ref()
                                    .is_some_and(|d| d.validate().is_err())
                        })
                        || p.concentration
                            .as_ref()
                            .is_some_and(|name| !crate::text_ok(name, 100))
                        || p.conditions.len() > CONDITIONS.len()
                        || p.conditions
                            .iter()
                            .enumerate()
                            .any(|(i, (condition, rounds))| {
                                *rounds > 99
                                    || p.conditions[..i]
                                        .iter()
                                        .any(|(other, _)| other == condition)
                            })
                        || p.resources.len() > 12
                        || p.resources
                            .iter()
                            .enumerate()
                            .any(|(i, (name, remaining))| {
                                !crate::text_ok(name, 100)
                                    || *remaining > p.resource_max(name)
                                    || p.resources[..i].iter().any(|(other, _)| name == other)
                            })
                    {
                        return Err(invalid!("Invalid participant"));
                    }
                }
            }
        }
        Ok(())
    }
    pub(crate) fn allocate(&mut self) -> Result<u32, Error> {
        let id = self.next_id;
        self.next_id = id
            .checked_add(1)
            .ok_or(invalid!("Campaign ID space exhausted"))?;
        Ok(id)
    }
    // Only called with a validated standalone campaign.
    pub(crate) fn import(&mut self, mut c: Campaign) -> Result<(), Error> {
        let mut ids = BTreeMap::new();
        let mut assign = |old: &mut u32| -> Result<(), Error> {
            let new = self.allocate()?;
            ids.insert(*old, new);
            *old = new;
            Ok(())
        };
        assign(&mut c.id)?;
        for map in &mut c.maps {
            assign(&mut map.id)?;
            for token in &mut map.tokens {
                assign(&mut token.id)?;
            }
        }
        for member in &mut c.party {
            assign(&mut member.id)?;
        }
        for companion in &mut c.companions {
            assign(&mut companion.id)?;
        }
        for reward in &mut c.rewards {
            assign(&mut reward.id)?;
        }
        if let Some(prep) = &mut c.prep {
            for task in &mut prep.tasks {
                assign(&mut task.id)?;
            }
        }
        for n in &mut c.npcs {
            assign(&mut n.id)?;
        }
        for w in &mut c.world {
            assign(&mut w.id)?;
        }
        for q in &mut c.quests {
            assign(&mut q.id)?;
            for o in &mut q.objectives {
                assign(&mut o.id)?;
            }
        }
        for e in c.encounters.iter_mut().chain(&mut c.templates) {
            assign(&mut e.id)?;
            // Allocate in insertion order, not current initiative order, so a
            // future initiative tie (including an undo) keeps its original order.
            e.participants.sort_by_key(|p| p.id);
            for p in &mut e.participants {
                assign(&mut p.id)?;
            }
            for effect in &mut e.spell_effects {
                assign(&mut effect.id)?;
            }
            e.sort();
        }
        for s in &mut c.sessions {
            assign(&mut s.id)?;
            for e in &mut s.events {
                assign(&mut e.id)?;
            }
            for scene in &mut s.scenes {
                assign(&mut scene.id)?;
            }
            for handout in &mut s.handouts {
                assign(&mut handout.id)?;
            }
        }
        let remap = |link: &mut Option<u32>| {
            *link = link.map(|old| ids[&old]);
        };
        for map in &mut c.maps {
            remap(&mut map.encounter);
            for token in &mut map.tokens {
                remap(&mut token.participant);
            }
        }
        for w in &mut c.world {
            remap(&mut w.profile.related);
        }
        for n in &mut c.npcs {
            remap(&mut n.profile.party_member);
            remap(&mut n.profile.location_id);
            remap(&mut n.profile.faction_id);
        }
        for companion in &mut c.companions {
            remap(&mut companion.profile.owner);
        }
        for e in c.encounters.iter_mut().chain(&mut c.templates) {
            for p in &mut e.participants {
                remap(&mut p.companion);
            }
            remap(&mut e.turn);
            for effect in &mut e.spell_effects {
                remap(&mut effect.profile.source);
                for target in &mut effect.profile.targets {
                    *target = ids[target];
                }
            }
            if let Some(undo) = &mut e.undo_edit {
                undo.id = ids[&undo.id];
            }
            if let Some(redo) = &mut e.redo_edit {
                redo.id = ids[&redo.id];
            }
        }
        for s in &mut c.sessions {
            for e in &mut s.events {
                remap(&mut e.profile.quest);
                remap(&mut e.profile.encounter);
            }
            for scene in &mut s.scenes {
                remap(&mut scene.profile.encounter);
            }
            for entry in &mut s.journals {
                entry.member = ids[&entry.member];
            }
        }
        self.campaigns.push(c);
        self.validate()
    }
    pub(crate) fn campaign(&mut self, id: u32) -> Result<&mut Campaign, Error> {
        self.campaigns
            .iter_mut()
            .find(|c| c.id == id)
            .ok_or(invalid!("Unknown campaign"))
    }
    fn map(&mut self, campaign: u32, map: u32) -> Result<&mut crate::maps::TacticalMap, Error> {
        self.campaign(campaign)?
            .maps
            .iter_mut()
            .find(|m| m.id == map)
            .ok_or(invalid!("Unknown tactical map"))
    }
    fn session(&mut self, campaign: u32, id: u32) -> Result<&mut Session, Error> {
        self.campaign(campaign)?
            .sessions
            .iter_mut()
            .find(|s| s.id == id)
            .ok_or(invalid!("Unknown session"))
    }
    fn quest(&mut self, campaign: u32, id: u32) -> Result<&mut Quest, Error> {
        self.campaign(campaign)?
            .quests
            .iter_mut()
            .find(|q| q.id == id)
            .ok_or(invalid!("Unknown quest"))
    }
    fn encounter(&mut self, campaign: u32, id: u32) -> Result<&mut Encounter, Error> {
        self.campaign(campaign)?
            .encounters
            .iter_mut()
            .find(|e| e.id == id)
            .ok_or(invalid!("Unknown encounter"))
    }
    pub fn apply(&mut self, change: Change) -> Result<(), Error> {
        self.apply_internal(change, None)
    }
    pub fn apply_at(&mut self, change: Change, timestamp_ms: Option<u64>) -> Result<(), Error> {
        self.apply_internal(change, timestamp_ms)
    }
    fn apply_internal(&mut self, change: Change, timestamp_ms: Option<u64>) -> Result<(), Error> {
        if !valid_timestamp(timestamp_ms) {
            return Err(invalid!("Invalid encounter timestamp"));
        }
        let info = change.history_info();
        let before = if let Some(info) = &info {
            let e = self
                .campaigns
                .iter()
                .find(|c| c.id == info.campaign)
                .and_then(|c| c.encounters.iter().find(|e| e.id == info.encounter))
                .ok_or(invalid!("Unknown encounter"))?;
            if e.completion.is_some() && !info.allow_finished {
                return Err(invalid!("Encounter is finished; reopen it to make changes",));
            }
            Some(e)
        } else {
            None
        };
        let mut next = self.clone();
        match change {
            Change::AddCampaign { name } => {
                let id = next.allocate()?;
                next.campaigns.push(Campaign {
                    id,
                    archived: false,
                    dm_pins: Vec::new(),
                    name,
                    notes: String::new(),
                    encounters: Vec::new(),
                    sessions: Vec::new(),
                    party: Vec::new(),
                    companions: Vec::new(),
                    prep: None,
                    npcs: Vec::new(),
                    world: Vec::new(),
                    quests: Vec::new(),
                    templates: Vec::new(),
                    rewards: Vec::new(),
                    maps: Vec::new(),
                });
            }
            Change::EditCampaign { id, name, notes } => {
                let c = next.campaign(id)?;
                c.name = name;
                c.notes = notes;
            }
            Change::SetDmPins { campaign, pins } => {
                next.campaign(campaign)?.dm_pins = pins;
            }
            Change::SetCampaignArchived { id, archived } => {
                next.campaign(id)?.archived = archived;
            }
            Change::DeleteCampaign { id } => {
                next.campaign(id)?;
                next.campaigns.retain(|c| c.id != id);
            }
            Change::AddMap {
                campaign,
                name,
                width,
                height,
                feet,
                layout,
            } => {
                let id = next.allocate()?;
                next.campaign(campaign)?
                    .maps
                    .push(crate::maps::TacticalMap::new(
                        id, name, width, height, feet, &layout,
                    )?);
            }
            Change::DeleteMap { campaign, id } => {
                next.map(campaign, id)?;
                next.campaign(campaign)?.maps.retain(|m| m.id != id);
            }
            Change::PaintMap {
                campaign,
                map,
                x,
                y,
                tile,
            } => next.map(campaign, map)?.paint(x, y, tile)?,
            Change::SetMapOverlay {
                campaign,
                map,
                x,
                y,
                obstacle,
                elevation,
            } => next
                .map(campaign, map)?
                .set_overlay(x, y, obstacle, elevation)?,
            Change::UndoMapCell { campaign, map } => next.map(campaign, map)?.undo_cell()?,
            Change::AddMapToken {
                campaign,
                map,
                name,
                x,
                y,
                size,
                color,
            } => {
                let id = next.allocate()?;
                next.map(campaign, map)?.tokens.push(crate::maps::Token {
                    id,
                    name,
                    x,
                    y,
                    size,
                    color,
                    participant: None,
                    shared: false,
                });
            }
            Change::MoveMapToken {
                campaign,
                map,
                id,
                x,
                y,
            } => {
                let token = next.map(campaign, map)?.token(id)?;
                token.x = x;
                token.y = y;
            }
            Change::SetTrackedMapPosition {
                campaign,
                map,
                id,
                encounter,
                participant,
                from,
                to,
                expected,
                movement_used,
                round,
                turn,
            } => {
                let m = next.map(campaign, map)?;
                if m.encounter != Some(encounter) {
                    return Err(invalid!("Map encounter changed"));
                }
                let token = m.token(id)?;
                if token.participant != Some(participant) || [token.x, token.y] != from {
                    return Err(invalid!("Map token link or position changed"));
                }
                if movement_used > expected.movement_limit
                    || (from == to && movement_used == expected.movement_used)
                {
                    return Err(invalid!("Invalid tracked movement or no change"));
                }
                token.x = to[0];
                token.y = to[1];
                let e = next.encounter(campaign, encounter)?;
                if e.round != round || e.turn != turn {
                    return Err(invalid!("Encounter turn changed"));
                }
                let p = e.participant_mut(participant)?;
                if p.economy != Some(expected) {
                    return Err(invalid!("Movement tracker changed"));
                }
                p.economy = Some(ActionEconomy {
                    movement_used,
                    ..expected
                });
                // The ordinary encounter-only undo could restore the movement
                // counter without the map position. Only a paired reversal is safe.
                e.undo_edit = None;
                e.redo_edit = None;
            }
            Change::RemoveMapToken { campaign, map, id } => {
                let map = next.map(campaign, map)?;
                map.token(id)?;
                map.tokens.retain(|t| t.id != id);
            }
            Change::LinkMapEncounter {
                campaign,
                map,
                encounter,
            } => next.map(campaign, map)?.link_encounter(encounter),
            Change::LinkMapToken {
                campaign,
                map,
                id,
                participant,
            } => next.map(campaign, map)?.token(id)?.participant = participant,
            Change::ShareMapToken {
                campaign,
                map,
                id,
                shared,
            } => next.map(campaign, map)?.token(id)?.shared = shared,
            Change::SetMapFog {
                campaign,
                map,
                cell,
                hidden,
            } => next.map(campaign, map)?.set_fog(cell, hidden)?,
            Change::SetQuest {
                campaign,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    next.quest(campaign, id)?.profile = profile;
                } else {
                    let id = next.allocate()?;
                    next.campaign(campaign)?.quests.push(Quest {
                        id,
                        profile,
                        objectives: Vec::new(),
                    });
                }
            }
            Change::DeleteQuest { campaign, id } => {
                let c = next.campaign(campaign)?;
                let index = c
                    .quests
                    .iter()
                    .position(|q| q.id == id)
                    .ok_or(invalid!("Unknown quest"))?;
                c.quests.remove(index);
                for event in c.sessions.iter_mut().flat_map(|s| &mut s.events) {
                    if event.profile.quest == Some(id) {
                        event.profile.quest = None;
                    }
                }
            }
            Change::SetObjective {
                campaign,
                quest,
                id,
                title,
                done,
            } => {
                if let Some(id) = id {
                    let objective = next
                        .quest(campaign, quest)?
                        .objectives
                        .iter_mut()
                        .find(|t| t.id == id)
                        .ok_or(invalid!("Unknown objective"))?;
                    *objective = PrepTask { id, title, done };
                } else {
                    let id = next.allocate()?;
                    next.quest(campaign, quest)?
                        .objectives
                        .push(PrepTask { id, title, done });
                }
            }
            Change::DeleteObjective {
                campaign,
                quest,
                id,
            } => {
                let q = next.quest(campaign, quest)?;
                let index = q
                    .objectives
                    .iter()
                    .position(|t| t.id == id)
                    .ok_or(invalid!("Unknown objective"))?;
                q.objectives.remove(index);
            }
            Change::SetWorldEntry {
                campaign,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    next.campaign(campaign)?
                        .world
                        .iter_mut()
                        .find(|w| w.id == id)
                        .ok_or(invalid!("Unknown world entry"))?
                        .profile = profile;
                } else {
                    let id = next.allocate()?;
                    next.campaign(campaign)?
                        .world
                        .push(WorldEntry { id, profile });
                }
            }
            Change::DeleteWorldEntry { campaign, id } => {
                let c = next.campaign(campaign)?;
                let index = c
                    .world
                    .iter()
                    .position(|w| w.id == id)
                    .ok_or(invalid!("Unknown world entry"))?;
                c.world.remove(index);
                for w in &mut c.world {
                    if w.profile.related == Some(id) {
                        w.profile.related = None;
                    }
                }
                for n in &mut c.npcs {
                    if n.profile.location_id == Some(id) {
                        n.profile.location_id = None;
                    }
                    if n.profile.faction_id == Some(id) {
                        n.profile.faction_id = None;
                    }
                }
            }
            Change::SetNpc {
                campaign,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    next.campaign(campaign)?
                        .npcs
                        .iter_mut()
                        .find(|n| n.id == id)
                        .ok_or(invalid!("Unknown NPC"))?
                        .profile = profile;
                } else {
                    let id = next.allocate()?;
                    next.campaign(campaign)?.npcs.push(Npc { id, profile });
                }
            }
            Change::DeleteNpc { campaign, id } => {
                let c = next.campaign(campaign)?;
                let index = c
                    .npcs
                    .iter()
                    .position(|n| n.id == id)
                    .ok_or(invalid!("Unknown NPC"))?;
                c.npcs.remove(index);
            }
            Change::SetPrep {
                campaign,
                agenda,
                brief,
            } => {
                let p = next
                    .campaign(campaign)?
                    .prep
                    .get_or_insert_with(Preparation::default);
                p.agenda = agenda;
                p.brief = brief;
            }
            Change::AddPrepTask { campaign, title } => {
                let id = next.allocate()?;
                next.campaign(campaign)?
                    .prep
                    .get_or_insert_with(Preparation::default)
                    .tasks
                    .push(PrepTask {
                        id,
                        title,
                        done: false,
                    });
            }
            Change::TogglePrepTask { campaign, id, done } => {
                let task = next
                    .campaign(campaign)?
                    .prep
                    .as_mut()
                    .and_then(|p| p.tasks.iter_mut().find(|t| t.id == id))
                    .ok_or(invalid!("Unknown preparation task"))?;
                task.done = done;
            }
            Change::RemovePrepTask { campaign, id } => {
                let p = next
                    .campaign(campaign)?
                    .prep
                    .as_mut()
                    .ok_or(invalid!("Unknown preparation task"))?;
                let index = p
                    .tasks
                    .iter()
                    .position(|t| t.id == id)
                    .ok_or(invalid!("Unknown preparation task"))?;
                p.tasks.remove(index);
            }
            Change::AddPartyMember {
                campaign,
                name,
                character_id,
            } => {
                let id = next.allocate()?;
                next.campaign(campaign)?.party.push(PartyMember {
                    id,
                    name,
                    character_id,
                });
            }
            Change::RemovePartyMember { campaign, id } => {
                let c = next.campaign(campaign)?;
                let index = c
                    .party
                    .iter()
                    .position(|m| m.id == id)
                    .ok_or(invalid!("Unknown party member"))?;
                c.party.remove(index);
                for companion in &mut c.companions {
                    if companion.profile.owner == Some(id) {
                        companion.profile.owner = None;
                    }
                }
                for s in &mut c.sessions {
                    s.journals.retain(|j| j.member != id);
                }
                for n in &mut c.npcs {
                    if n.profile.party_member == Some(id) {
                        n.profile.party_member = None;
                    }
                }
            }
            Change::SetCompanion {
                campaign,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    let companion = next
                        .campaign(campaign)?
                        .companions
                        .iter_mut()
                        .find(|c| c.id == id)
                        .ok_or(invalid!("Unknown companion"))?;
                    companion.profile = profile;
                } else {
                    let id = next.allocate()?;
                    next.campaign(campaign)?
                        .companions
                        .push(Companion { id, profile });
                }
            }
            Change::DeleteCompanion { campaign, id } => {
                let c = next.campaign(campaign)?;
                let index = c
                    .companions
                    .iter()
                    .position(|companion| companion.id == id)
                    .ok_or(invalid!("Unknown companion"))?;
                c.companions.remove(index);
                for e in c.encounters.iter_mut().chain(&mut c.templates) {
                    for p in &mut e.participants {
                        if p.companion == Some(id) {
                            p.companion = None;
                        }
                    }
                }
            }
            Change::SetPlayerRecap {
                campaign,
                session,
                text,
            } => {
                let s = next.session(campaign, session)?;
                if s.recap.as_ref().map_or("", |r| r.text.as_str()) != text {
                    let revision = s
                        .recap
                        .as_ref()
                        .map_or(0, |r| r.revision)
                        .checked_add(1)
                        .ok_or(invalid!("Recap revision limit exceeded"))?;
                    s.recap = Some(PlayerRecap { text, revision });
                }
            }
            Change::SetPlayerJournal {
                campaign,
                session,
                character,
                notes,
            } => {
                let member = next.campaign(campaign)?.linked_member(character)?;
                next.session(campaign, session)?.journal_mut(member).notes = notes;
            }
            Change::AcknowledgePlayerRecap {
                campaign,
                session,
                character,
                revision,
            } => {
                let member = next.campaign(campaign)?.linked_member(character)?;
                let s = next.session(campaign, session)?;
                if !s
                    .recap
                    .as_ref()
                    .is_some_and(|r| r.revision == revision && !r.text.trim().is_empty())
                {
                    return Err(invalid!("Player recap changed or is unavailable"));
                }
                s.journal_mut(member).acknowledged = Some(revision);
            }
            Change::SetHandout {
                campaign,
                session,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    let h = next
                        .session(campaign, session)?
                        .handouts
                        .iter_mut()
                        .find(|h| h.id == id)
                        .ok_or(invalid!("Unknown handout"))?;
                    h.profile = profile;
                    h.shared = false;
                } else {
                    let id = next.allocate()?;
                    next.session(campaign, session)?.handouts.push(Handout {
                        id,
                        profile,
                        shared: false,
                    });
                }
            }
            Change::SetHandoutShared {
                campaign,
                session,
                id,
                shared,
            } => {
                next.session(campaign, session)?
                    .handouts
                    .iter_mut()
                    .find(|h| h.id == id)
                    .ok_or(invalid!("Unknown handout"))?
                    .shared = shared;
            }
            Change::DeleteHandout {
                campaign,
                session,
                id,
            } => {
                let list = &mut next.session(campaign, session)?.handouts;
                let index = list
                    .iter()
                    .position(|h| h.id == id)
                    .ok_or(invalid!("Unknown handout"))?;
                list.remove(index);
            }
            Change::SetScene {
                campaign,
                session,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    next.session(campaign, session)?
                        .scenes
                        .iter_mut()
                        .find(|s| s.id == id)
                        .ok_or(invalid!("Unknown planned scene"))?
                        .profile = profile;
                } else {
                    let id = next.allocate()?;
                    next.session(campaign, session)?.scenes.push(Scene {
                        id,
                        profile,
                        done: false,
                    });
                }
            }
            Change::SetSceneDone {
                campaign,
                session,
                id,
                done,
            } => {
                next.session(campaign, session)?
                    .scenes
                    .iter_mut()
                    .find(|s| s.id == id)
                    .ok_or(invalid!("Unknown planned scene"))?
                    .done = done;
            }
            Change::MoveScene {
                campaign,
                session,
                id,
                earlier,
            } => {
                let scenes = &mut next.session(campaign, session)?.scenes;
                let index = scenes
                    .iter()
                    .position(|s| s.id == id)
                    .ok_or(invalid!("Unknown planned scene"))?;
                let other = if earlier {
                    index.checked_sub(1)
                } else {
                    Some(index + 1)
                }
                .filter(|&i| i < scenes.len())
                .ok_or(invalid!("Scene is already at the edge of the plan"))?;
                scenes.swap(index, other);
            }
            Change::DeleteScene {
                campaign,
                session,
                id,
            } => {
                let scenes = &mut next.session(campaign, session)?.scenes;
                let index = scenes
                    .iter()
                    .position(|s| s.id == id)
                    .ok_or(invalid!("Unknown planned scene"))?;
                scenes.remove(index);
            }
            Change::SetEvent {
                campaign,
                session,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    next.session(campaign, session)?
                        .events
                        .iter_mut()
                        .find(|e| e.id == id)
                        .ok_or(invalid!("Unknown event"))?
                        .profile = profile;
                } else {
                    let id = next.allocate()?;
                    next.session(campaign, session)?
                        .events
                        .push(TimelineEvent { id, profile });
                }
            }
            Change::DeleteEvent {
                campaign,
                session,
                id,
            } => {
                let s = next.session(campaign, session)?;
                let index = s
                    .events
                    .iter()
                    .position(|e| e.id == id)
                    .ok_or(invalid!("Unknown event"))?;
                s.events.remove(index);
            }
            Change::AddSession {
                campaign,
                date,
                title,
                notes,
            } => {
                let id = next.allocate()?;
                let c = next.campaign(campaign)?;
                c.sessions.push(Session {
                    id,
                    date,
                    title,
                    notes,
                    events: Vec::new(),
                    scenes: Vec::new(),
                    handouts: Vec::new(),
                    recap: None,
                    journals: Vec::new(),
                });
                c.sessions
                    .sort_by(|a, b| session_order(a).cmp(&session_order(b)));
            }
            Change::EditSession {
                campaign,
                id,
                date,
                title,
                notes,
            } => {
                let c = next.campaign(campaign)?;
                let entry = c
                    .sessions
                    .iter_mut()
                    .find(|s| s.id == id)
                    .ok_or(invalid!("Unknown session"))?;
                entry.date = date;
                entry.title = title;
                entry.notes = notes;
                c.sessions
                    .sort_by(|a, b| session_order(a).cmp(&session_order(b)));
            }
            Change::DeleteSession { campaign, id } => {
                let c = next.campaign(campaign)?;
                let index = c
                    .sessions
                    .iter()
                    .position(|s| s.id == id)
                    .ok_or(invalid!("Unknown session"))?;
                c.sessions.remove(index);
            }
            Change::CopyEncounter {
                campaign,
                source,
                from_template,
                to_template,
                name,
            } => {
                let source = if from_template {
                    next.campaign(campaign)?
                        .templates
                        .iter()
                        .find(|e| e.id == source)
                        .ok_or(invalid!("Unknown template"))?
                        .clone()
                } else {
                    next.encounter(campaign, source)?.clone()
                };
                let id = next.allocate()?;
                let mut copy = Encounter {
                    id,
                    name,
                    round: 1,
                    turn: None,
                    participants: source.participants,
                    spell_effects: Vec::new(),
                    undo_edit: None,
                    redo_edit: None,
                    history: Vec::new(),
                    completion: None,
                };
                for p in &mut copy.participants {
                    p.id = next.allocate()?;
                    p.hp = p.max_hp;
                    p.resources.clear();
                    p.conditions.clear();
                    p.concentration = None;
                    p.vitality = Vitality::default();
                    p.economy = None;
                }
                let c = next.campaign(campaign)?;
                if to_template {
                    c.templates.push(copy);
                } else {
                    c.encounters.push(copy);
                }
            }
            Change::DeleteTemplate { campaign, id } => {
                let c = next.campaign(campaign)?;
                let index = c
                    .templates
                    .iter()
                    .position(|e| e.id == id)
                    .ok_or(invalid!("Unknown template"))?;
                c.templates.remove(index);
            }
            Change::ResetEncounter {
                campaign,
                encounter,
            } => {
                let e = next.encounter(campaign, encounter)?;
                e.round = 1;
                e.turn = None;
                e.undo_edit = None;
                e.redo_edit = None;
                e.completion = None;
                e.spell_effects.clear();
                for p in &mut e.participants {
                    p.hp = p.max_hp;
                    p.resources.clear();
                    p.conditions.clear();
                    p.concentration = None;
                    p.vitality = Vitality::default();
                    p.economy = None;
                }
            }
            Change::AddEncounter { campaign, name } => {
                let id = next.allocate()?;
                next.campaign(campaign)?.encounters.push(Encounter {
                    id,
                    name,
                    round: 1,
                    turn: None,
                    participants: Vec::new(),
                    spell_effects: Vec::new(),
                    undo_edit: None,
                    redo_edit: None,
                    history: Vec::new(),
                    completion: None,
                });
            }
            Change::DeleteEncounter { campaign, id } => {
                next.encounter(campaign, id)?;
                let c = next.campaign(campaign)?;
                c.encounters.retain(|e| e.id != id);
                for map in &mut c.maps {
                    if map.encounter == Some(id) {
                        map.link_encounter(None);
                    }
                }
                for event in c.sessions.iter_mut().flat_map(|s| &mut s.events) {
                    if event.profile.encounter == Some(id) {
                        event.profile.encounter = None;
                    }
                }
                for scene in c.sessions.iter_mut().flat_map(|s| &mut s.scenes) {
                    if scene.profile.encounter == Some(id) {
                        scene.profile.encounter = None;
                    }
                }
            }
            Change::AddParticipant {
                campaign,
                encounter,
                name,
                ac,
                max_hp,
                hp,
                initiative,
                source,
                xp,
                creature,
                homebrew_snapshot,
                quantity,
            } => {
                let count = usize::from(quantity);
                if !(1..=30).contains(&quantity)
                    || (quantity > 1 && source == "Character snapshot")
                    || next.encounter(campaign, encounter)?.participants.len() + count > 30
                {
                    return Err(invalid!("Invalid mob quantity or encounter capacity"));
                }
                let ids = (0..count)
                    .map(|_| next.allocate())
                    .collect::<Result<Vec<_>, _>>()?;
                let e = next.encounter(campaign, encounter)?;
                e.undo_edit = None;
                e.redo_edit = None;
                for (index, id) in ids.into_iter().enumerate() {
                    e.participants.push(Participant {
                        id,
                        name: if quantity == 1 {
                            name.clone()
                        } else {
                            format!("{name} #{}", index + 1)
                        },
                        ac,
                        max_hp,
                        hp,
                        initiative,
                        source: source.clone(),
                        xp,
                        creature: creature.clone(),
                        companion: None,
                        homebrew_snapshot: homebrew_snapshot.clone(),
                        resources: Vec::new(),
                        conditions: Vec::new(),
                        concentration: None,
                        vitality: Vitality::default(),
                        death_saves: None,
                        economy: None,
                    });
                }
                e.sort();
            }
            Change::AddCompanionParticipant {
                campaign,
                encounter,
                companion,
            } => {
                let profile = next
                    .campaign(campaign)?
                    .companions
                    .iter()
                    .find(|c| c.id == companion)
                    .ok_or(invalid!("Unknown companion"))?
                    .profile
                    .clone();
                let id = next.allocate()?;
                let e = next.encounter(campaign, encounter)?;
                e.undo_edit = None;
                e.redo_edit = None;
                e.participants.push(Participant {
                    id,
                    name: profile.name,
                    ac: profile.ac,
                    max_hp: profile.max_hp,
                    hp: profile.max_hp,
                    initiative: profile.initiative,
                    source: if profile.summoned {
                        "Summon snapshot".into()
                    } else {
                        "Companion snapshot".into()
                    },
                    xp: None,
                    creature: profile.creature,
                    companion: Some(companion),
                    homebrew_snapshot: None,
                    resources: Vec::new(),
                    conditions: Vec::new(),
                    concentration: None,
                    vitality: Vitality::default(),
                    death_saves: None,
                    economy: None,
                });
                e.sort();
            }
            Change::SetSpellEffect {
                campaign,
                encounter,
                id,
                profile,
            } => {
                if let Some(id) = id {
                    let effect = next
                        .encounter(campaign, encounter)?
                        .spell_effects
                        .iter_mut()
                        .find(|e| e.id == id)
                        .ok_or(invalid!("Unknown spell effect"))?;
                    effect.profile = profile;
                } else {
                    let id = next.allocate()?;
                    next.encounter(campaign, encounter)?
                        .spell_effects
                        .push(SpellEffect { id, profile });
                }
            }
            Change::DeleteSpellEffect {
                campaign,
                encounter,
                id,
            } => {
                let effects = &mut next.encounter(campaign, encounter)?.spell_effects;
                let index = effects
                    .iter()
                    .position(|effect| effect.id == id)
                    .ok_or(invalid!("Unknown spell effect"))?;
                effects.remove(index);
            }
            Change::TickSpellEffects {
                campaign,
                encounter,
            } => {
                for effect in &mut next.encounter(campaign, encounter)?.spell_effects {
                    let profile = &mut effect.profile;
                    if profile.active && profile.rounds > 0 {
                        profile.rounds -= 1;
                        if profile.rounds == 0 {
                            profile.active = false;
                        }
                    }
                }
            }
            Change::SetActionEconomy {
                campaign,
                encounter,
                id,
                economy,
            } => {
                next.encounter(campaign, encounter)?
                    .edit_participant(id, |p| {
                        p.economy = economy;
                        Ok(())
                    })?;
            }
            Change::SetResource {
                campaign,
                encounter,
                id,
                name,
                remaining,
            } => {
                let p = next.encounter(campaign, encounter)?.participant_mut(id)?;
                p.resources.retain(|(key, _)| key != &name);
                if let Some(value) = remaining {
                    p.resources.push((name, value));
                }
            }
            Change::SetCondition {
                campaign,
                encounter,
                id,
                condition,
                rounds,
            } => {
                let p = next.encounter(campaign, encounter)?.participant_mut(id)?;
                replace_participant_condition(p, condition, rounds);
            }
            Change::SetGroupCondition {
                campaign,
                encounter,
                ids,
                condition,
                rounds,
            } => {
                let selected_count = ids.len();
                let unique = ids.into_iter().collect::<BTreeSet<_>>();
                if !(1..=30).contains(&selected_count) || unique.len() != selected_count {
                    return Err(invalid!("Invalid group condition selection"));
                }
                let e = next.encounter(campaign, encounter)?;
                for id in unique {
                    replace_participant_condition(e.participant_mut(id)?, condition, rounds);
                }
            }
            Change::TickConditions {
                campaign,
                encounter,
                id,
            } => {
                let p = next.encounter(campaign, encounter)?.participant_mut(id)?;
                p.conditions.retain_mut(|(_, rounds)| match *rounds {
                    0 => true,
                    1 => false,
                    _ => {
                        *rounds -= 1;
                        true
                    }
                });
            }
            Change::SetConcentration {
                campaign,
                encounter,
                id,
                concentration,
            } => {
                next.encounter(campaign, encounter)?
                    .participant_mut(id)?
                    .concentration = concentration;
            }
            Change::SetXp {
                campaign,
                encounter,
                id,
                xp,
            } => {
                next.encounter(campaign, encounter)?.participant_mut(id)?.xp = xp;
            }
            Change::Initiative {
                campaign,
                encounter,
                id,
                initiative,
            } => {
                let e = next.encounter(campaign, encounter)?;
                e.edit_participant(id, |p| {
                    p.initiative = initiative;
                    Ok(())
                })?;
                e.sort();
            }
            Change::GroupInitiative {
                campaign,
                encounter,
                ids,
                initiative,
            } => {
                let count = ids.len();
                let distinct = ids.into_iter().collect::<BTreeSet<_>>();
                if !(2..=30).contains(&count)
                    || distinct.len() != count
                    || !(-100..=100).contains(&initiative)
                {
                    return Err(invalid!("Invalid group initiative selection"));
                }
                let e = next.encounter(campaign, encounter)?;
                let mut changed = false;
                for id in distinct {
                    let p = e.participant_mut(id)?;
                    changed |= p.initiative != initiative;
                    p.initiative = initiative;
                }
                if changed {
                    e.undo_edit = None;
                    e.redo_edit = None;
                    e.sort();
                }
            }
            Change::Health {
                campaign,
                encounter,
                id,
                delta,
            } => {
                let e = next.encounter(campaign, encounter)?;
                e.edit_participant(id, |p| {
                    p.hp =
                        (i32::from(p.hp) + i32::from(delta)).clamp(0, i32::from(p.max_hp)) as u16;
                    if p.hp > 0 {
                        p.vitality.reset_death();
                    }
                    Ok(())
                })?;
            }
            Change::Vitality {
                campaign,
                encounter,
                id,
                change,
            } => {
                next.encounter(campaign, encounter)?
                    .edit_participant(id, |p| p.apply_vitality(change))?;
            }
            Change::ApplyGroupDamage {
                campaign,
                encounter,
                round,
                turn,
                targets,
            } => {
                let e = next.encounter(campaign, encounter)?;
                e.group_health_review(
                    round,
                    turn,
                    targets.len(),
                    targets.iter().map(|t| t.expected.id).collect(),
                )?;
                let reversing = targets.first().is_some_and(|t| t.restore.is_some());
                let mut changed = false;
                for target in targets {
                    if target.restore.is_some() != reversing
                        || (reversing && (target.amount != 0 || target.critical))
                    {
                        return Err(invalid!("Do not mix damage and health reversal"));
                    }
                    let p = e.reviewed_health_target(target.expected)?;
                    if let Some(restore) = target.restore {
                        p.hp = restore.hp;
                        p.vitality = restore.vitality;
                    } else {
                        p.apply_vitality(VitalityChange::Damage {
                            amount: target.amount,
                            critical: target.critical,
                        })?;
                    }
                    changed |= CombatUndo::from(&*p) != target.expected;
                }
                e.clear_partial_group_undo(changed);
            }
            Change::RemoveParticipant {
                campaign,
                encounter,
                id,
            } => {
                let e = next.encounter(campaign, encounter)?;
                let i = e
                    .participants
                    .iter()
                    .position(|p| p.id == id)
                    .ok_or(invalid!("Unknown participant"))?;
                if e.turn == Some(id) {
                    if e.participants.len() == 1 {
                        e.turn = None;
                    } else {
                        e.advance();
                    }
                }
                e.undo_edit = None;
                e.redo_edit = None;
                e.participants.remove(i);
                for effect in &mut e.spell_effects {
                    let profile = &mut effect.profile;
                    if profile.source == Some(id) {
                        profile.source = None;
                        if profile.concentration {
                            profile.active = false;
                            profile.concentration = false;
                        }
                    }
                    profile.targets.retain(|&target| target != id);
                }
                e.spell_effects
                    .retain(|effect| !effect.profile.targets.is_empty());
                for map in &mut next.campaign(campaign)?.maps {
                    if map.encounter == Some(encounter) {
                        for token in &mut map.tokens {
                            if token.participant == Some(id) {
                                token.participant = None;
                            }
                        }
                    }
                }
            }
            Change::Start {
                campaign,
                encounter,
            } => {
                let e = next.encounter(campaign, encounter)?;
                e.round = 1;
                e.turn = Some(
                    e.participants
                        .first()
                        .ok_or(invalid!("Add participants before starting"))?
                        .id,
                );
            }
            Change::Previous {
                campaign,
                encounter,
            } => {
                next.encounter(campaign, encounter)?.previous()?;
            }
            Change::UndoCombatEdit {
                campaign,
                encounter,
            } => {
                next.encounter(campaign, encounter)?.undo_combat_edit()?;
            }
            Change::RedoCombatEdit {
                campaign,
                encounter,
            } => {
                next.encounter(campaign, encounter)?.redo_combat_edit()?;
            }
            Change::FinishEncounter {
                campaign,
                encounter,
                notes,
            } => {
                let e = next.encounter(campaign, encounter)?;
                if e.completion.is_some() {
                    return Err(invalid!("Encounter is already finished"));
                }
                e.completion = Some(EncounterCompletion {
                    notes,
                    timestamp_ms,
                });
            }
            Change::ReopenEncounter {
                campaign,
                encounter,
            } => {
                let e = next.encounter(campaign, encounter)?;
                if e.completion.take().is_none() {
                    return Err(invalid!("Encounter is not finished"));
                }
            }
            Change::Next {
                campaign,
                encounter,
            } => {
                let e = next.encounter(campaign, encounter)?;
                if e.turn.is_none() {
                    return Err(invalid!("Start encounter first"));
                }
                e.advance();
            }
        }
        if let (Some(info), Some(before)) = (info, before) {
            let e = next.encounter(info.campaign, info.encounter)?;
            if before != e {
                let text = info.describe(before, e);
                e.append_history(text, timestamp_ms);
            }
        }
        next.validate()?;
        *self = next;
        Ok(())
    }
}
#[derive(Debug, Deserialize)]
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    AddCampaign {
        name: String,
    },
    EditCampaign {
        id: u32,
        name: String,
        notes: String,
    },
    SetDmPins {
        campaign: u32,
        pins: Vec<DmPin>,
    },
    SetCampaignArchived {
        id: u32,
        archived: bool,
    },
    DeleteCampaign {
        id: u32,
    },
    AddMap {
        campaign: u32,
        name: String,
        width: u8,
        height: u8,
        feet: u8,
        layout: String,
    },
    DeleteMap {
        campaign: u32,
        id: u32,
    },
    PaintMap {
        campaign: u32,
        map: u32,
        x: u8,
        y: u8,
        tile: u8,
    },
    SetMapOverlay {
        campaign: u32,
        map: u32,
        x: u8,
        y: u8,
        obstacle: bool,
        elevation: i16,
    },
    UndoMapCell {
        campaign: u32,
        map: u32,
    },
    AddMapToken {
        campaign: u32,
        map: u32,
        name: String,
        x: u8,
        y: u8,
        size: u8,
        color: crate::maps::TokenColor,
    },
    MoveMapToken {
        campaign: u32,
        map: u32,
        id: u32,
        x: u8,
        y: u8,
    },
    SetTrackedMapPosition {
        campaign: u32,
        map: u32,
        id: u32,
        encounter: u32,
        participant: u32,
        from: [u8; 2],
        to: [u8; 2],
        expected: ActionEconomy,
        movement_used: u16,
        round: u32,
        turn: Option<u32>,
    },
    RemoveMapToken {
        campaign: u32,
        map: u32,
        id: u32,
    },
    LinkMapEncounter {
        campaign: u32,
        map: u32,
        encounter: Option<u32>,
    },
    LinkMapToken {
        campaign: u32,
        map: u32,
        id: u32,
        participant: Option<u32>,
    },
    ShareMapToken {
        campaign: u32,
        map: u32,
        id: u32,
        shared: bool,
    },
    SetMapFog {
        campaign: u32,
        map: u32,
        cell: Option<[u8; 2]>,
        hidden: bool,
    },
    SetQuest {
        campaign: u32,
        id: Option<u32>,
        profile: QuestProfile,
    },
    DeleteQuest {
        campaign: u32,
        id: u32,
    },
    SetObjective {
        campaign: u32,
        quest: u32,
        id: Option<u32>,
        title: String,
        done: bool,
    },
    DeleteObjective {
        campaign: u32,
        quest: u32,
        id: u32,
    },
    SetWorldEntry {
        campaign: u32,
        id: Option<u32>,
        profile: WorldProfile,
    },
    DeleteWorldEntry {
        campaign: u32,
        id: u32,
    },
    SetNpc {
        campaign: u32,
        id: Option<u32>,
        profile: NpcProfile,
    },
    DeleteNpc {
        campaign: u32,
        id: u32,
    },
    SetPrep {
        campaign: u32,
        agenda: String,
        brief: String,
    },
    AddPrepTask {
        campaign: u32,
        title: String,
    },
    TogglePrepTask {
        campaign: u32,
        id: u32,
        done: bool,
    },
    RemovePrepTask {
        campaign: u32,
        id: u32,
    },
    AddPartyMember {
        campaign: u32,
        name: String,
        character_id: Option<u32>,
    },
    RemovePartyMember {
        campaign: u32,
        id: u32,
    },
    SetCompanion {
        campaign: u32,
        id: Option<u32>,
        profile: CompanionProfile,
    },
    DeleteCompanion {
        campaign: u32,
        id: u32,
    },
    SetPlayerRecap {
        campaign: u32,
        session: u32,
        text: String,
    },
    SetPlayerJournal {
        campaign: u32,
        session: u32,
        character: u32,
        notes: String,
    },
    AcknowledgePlayerRecap {
        campaign: u32,
        session: u32,
        character: u32,
        revision: u32,
    },
    SetHandout {
        campaign: u32,
        session: u32,
        id: Option<u32>,
        profile: HandoutProfile,
    },
    SetHandoutShared {
        campaign: u32,
        session: u32,
        id: u32,
        shared: bool,
    },
    DeleteHandout {
        campaign: u32,
        session: u32,
        id: u32,
    },
    SetScene {
        campaign: u32,
        session: u32,
        id: Option<u32>,
        profile: SceneProfile,
    },
    SetSceneDone {
        campaign: u32,
        session: u32,
        id: u32,
        done: bool,
    },
    MoveScene {
        campaign: u32,
        session: u32,
        id: u32,
        earlier: bool,
    },
    DeleteScene {
        campaign: u32,
        session: u32,
        id: u32,
    },
    SetEvent {
        campaign: u32,
        session: u32,
        id: Option<u32>,
        profile: EventProfile,
    },
    DeleteEvent {
        campaign: u32,
        session: u32,
        id: u32,
    },
    AddSession {
        campaign: u32,
        date: String,
        title: String,
        notes: String,
    },
    EditSession {
        campaign: u32,
        id: u32,
        date: String,
        title: String,
        notes: String,
    },
    DeleteSession {
        campaign: u32,
        id: u32,
    },
    CopyEncounter {
        campaign: u32,
        source: u32,
        from_template: bool,
        to_template: bool,
        name: String,
    },
    DeleteTemplate {
        campaign: u32,
        id: u32,
    },
    ResetEncounter {
        campaign: u32,
        encounter: u32,
    },
    AddEncounter {
        campaign: u32,
        name: String,
    },
    DeleteEncounter {
        campaign: u32,
        id: u32,
    },
    AddParticipant {
        campaign: u32,
        encounter: u32,
        name: String,
        ac: u8,
        max_hp: u16,
        hp: u16,
        initiative: i16,
        source: String,
        #[serde(default)]
        xp: Option<u32>,
        #[serde(default)]
        creature: Option<String>,
        #[serde(default)]
        homebrew_snapshot: Option<HomebrewCreatureSnapshot>,
        #[serde(default = "one_participant")]
        quantity: u8,
    },
    AddCompanionParticipant {
        campaign: u32,
        encounter: u32,
        companion: u32,
    },
    SetSpellEffect {
        campaign: u32,
        encounter: u32,
        id: Option<u32>,
        profile: SpellEffectProfile,
    },
    DeleteSpellEffect {
        campaign: u32,
        encounter: u32,
        id: u32,
    },
    TickSpellEffects {
        campaign: u32,
        encounter: u32,
    },
    SetActionEconomy {
        campaign: u32,
        encounter: u32,
        id: u32,
        economy: Option<ActionEconomy>,
    },
    SetResource {
        campaign: u32,
        encounter: u32,
        id: u32,
        name: String,
        remaining: Option<u8>,
    },
    SetCondition {
        campaign: u32,
        encounter: u32,
        id: u32,
        condition: Condition,
        rounds: Option<u8>,
    },
    SetGroupCondition {
        campaign: u32,
        encounter: u32,
        ids: Vec<u32>,
        condition: Condition,
        rounds: Option<u8>,
    },
    TickConditions {
        campaign: u32,
        encounter: u32,
        id: u32,
    },
    SetConcentration {
        campaign: u32,
        encounter: u32,
        id: u32,
        concentration: Option<String>,
    },
    SetXp {
        campaign: u32,
        encounter: u32,
        id: u32,
        xp: Option<u32>,
    },
    Initiative {
        campaign: u32,
        encounter: u32,
        id: u32,
        initiative: i16,
    },
    GroupInitiative {
        campaign: u32,
        encounter: u32,
        ids: Vec<u32>,
        initiative: i16,
    },
    Health {
        campaign: u32,
        encounter: u32,
        id: u32,
        delta: i16,
    },
    Vitality {
        campaign: u32,
        encounter: u32,
        id: u32,
        change: VitalityChange,
    },
    ApplyGroupDamage {
        campaign: u32,
        encounter: u32,
        round: u32,
        turn: Option<u32>,
        targets: Vec<GroupDamageTarget>,
    },
    RemoveParticipant {
        campaign: u32,
        encounter: u32,
        id: u32,
    },
    Start {
        campaign: u32,
        encounter: u32,
    },
    Previous {
        campaign: u32,
        encounter: u32,
    },
    UndoCombatEdit {
        campaign: u32,
        encounter: u32,
    },
    RedoCombatEdit {
        campaign: u32,
        encounter: u32,
    },
    FinishEncounter {
        campaign: u32,
        encounter: u32,
        notes: String,
    },
    ReopenEncounter {
        campaign: u32,
        encounter: u32,
    },
    Next {
        campaign: u32,
        encounter: u32,
    },
}

#[derive(Clone, Copy)]
enum HistoryActor {
    None,
    Participant(u32),
    Turn,
    Undo,
    Redo,
}
struct HistoryInfo {
    campaign: u32,
    encounter: u32,
    text: String,
    actor: HistoryActor,
    allow_finished: bool,
}
impl HistoryInfo {
    fn describe(self, before: &Encounter, after: &Encounter) -> String {
        let id = match self.actor {
            HistoryActor::None => None,
            HistoryActor::Participant(id) => Some(id),
            HistoryActor::Turn => after.turn,
            HistoryActor::Undo => before.undo_edit.map(|u| u.id),
            HistoryActor::Redo => before.redo_edit.map(|u| u.id),
        };
        if let Some(p) = id.and_then(|id| {
            after
                .participants
                .iter()
                .chain(&before.participants)
                .find(|p| p.id == id)
        }) {
            format!("{}: {}", p.name, self.text)
        } else {
            self.text
        }
    }
}
impl Change {
    fn history_info(&self) -> Option<HistoryInfo> {
        use Change::*;
        use HistoryActor::{None as NoActor, Participant as Actor, Redo, Turn, Undo};
        let (campaign, encounter, text, actor, allow_finished) = match self {
            AddCompanionParticipant {
                campaign,
                encounter,
                ..
            } => (
                *campaign,
                *encounter,
                "Added companion snapshot".into(),
                NoActor,
                false,
            ),
            AddParticipant {
                campaign,
                encounter,
                name,
                quantity,
                ..
            } => (
                *campaign,
                *encounter,
                if *quantity == 1 {
                    format!("Added {name}")
                } else {
                    format!("Added {quantity} × {name}")
                },
                NoActor,
                false,
            ),
            ApplyGroupDamage {
                campaign,
                encounter,
                targets,
                ..
            } => (
                *campaign,
                *encounter,
                format!(
                    "Reviewed {} for {} participants",
                    if targets.first().is_some_and(|t| t.restore.is_some()) {
                        "health reversal"
                    } else {
                        "damage"
                    },
                    targets.len()
                ),
                NoActor,
                false,
            ),
            RemoveParticipant {
                campaign,
                encounter,
                id,
            } => (
                *campaign,
                *encounter,
                "Removed participant".into(),
                Actor(*id),
                false,
            ),
            Initiative {
                campaign,
                encounter,
                id,
                initiative,
            } => (
                *campaign,
                *encounter,
                format!("Initiative set to {initiative}"),
                Actor(*id),
                false,
            ),
            GroupInitiative {
                campaign,
                encounter,
                ids,
                initiative,
            } => (
                *campaign,
                *encounter,
                format!(
                    "Group initiative set to {initiative} for {} participants",
                    ids.len()
                ),
                NoActor,
                false,
            ),
            Health {
                campaign,
                encounter,
                id,
                delta,
            } => (
                *campaign,
                *encounter,
                format!("HP adjustment {delta:+}"),
                Actor(*id),
                false,
            ),
            Vitality {
                campaign,
                encounter,
                id,
                change,
            } => {
                let label = match change {
                    VitalityChange::Damage { amount, critical } => format!(
                        "{} damage {amount}",
                        if *critical { "Critical" } else { "Normal" }
                    ),
                    VitalityChange::Heal { amount } => format!("Healing {amount}"),
                    VitalityChange::TemporaryHp { amount } => format!("Temporary HP {amount}"),
                    VitalityChange::DeathSave { roll } => format!("Death save rolled {roll}"),
                    VitalityChange::Stabilize => "Stabilized".into(),
                    VitalityChange::OverrideHealth { hp, life } => {
                        format!("GM override: {hp} HP, {life:?}")
                    }
                    VitalityChange::TrackDeathSaves { enabled } => {
                        format!("Death saves tracking: {enabled}")
                    }
                };
                (*campaign, *encounter, label, Actor(*id), false)
            }
            SetXp {
                campaign,
                encounter,
                id,
                xp,
            } => (
                *campaign,
                *encounter,
                format!(
                    "Hostile XP: {}",
                    xp.map_or("unknown".into(), |v| v.to_string())
                ),
                Actor(*id),
                false,
            ),
            SetSpellEffect {
                campaign,
                encounter,
                profile,
                ..
            } => (
                *campaign,
                *encounter,
                format!("Spell effect updated: {}", profile.name),
                NoActor,
                false,
            ),
            DeleteSpellEffect {
                campaign,
                encounter,
                ..
            } => (
                *campaign,
                *encounter,
                "Spell effect removed".into(),
                NoActor,
                false,
            ),
            TickSpellEffects {
                campaign,
                encounter,
            } => (
                *campaign,
                *encounter,
                "Spell effects advanced one round".into(),
                NoActor,
                false,
            ),
            SetTrackedMapPosition {
                campaign,
                encounter,
                participant,
                expected,
                movement_used,
                ..
            } => (
                *campaign,
                *encounter,
                format!(
                    "Map movement used {} → {movement_used} ft",
                    expected.movement_used
                ),
                Actor(*participant),
                false,
            ),
            SetActionEconomy {
                campaign,
                encounter,
                id,
                ..
            } => (
                *campaign,
                *encounter,
                "Action economy updated".into(),
                Actor(*id),
                false,
            ),
            SetResource {
                campaign,
                encounter,
                id,
                name,
                remaining,
            } => (
                *campaign,
                *encounter,
                format!(
                    "Resource {name}: {}",
                    remaining.map_or("reset".into(), |v| v.to_string())
                ),
                Actor(*id),
                false,
            ),
            SetCondition {
                campaign,
                encounter,
                id,
                condition,
                rounds,
            } => (
                *campaign,
                *encounter,
                format!(
                    "Condition {condition:?}: {}",
                    rounds.map_or("removed".into(), |v| format!("{v} rounds (0 indefinite)"))
                ),
                Actor(*id),
                false,
            ),
            SetGroupCondition {
                campaign,
                encounter,
                ids,
                condition,
                rounds,
            } => (
                *campaign,
                *encounter,
                format!(
                    "Condition {condition:?} for {} participants: {}",
                    ids.len(),
                    rounds.map_or("removed".into(), |v| format!("{v} rounds (0 indefinite)"))
                ),
                NoActor,
                false,
            ),
            TickConditions {
                campaign,
                encounter,
                id,
            } => (
                *campaign,
                *encounter,
                "Counted down timed conditions".into(),
                Actor(*id),
                false,
            ),
            SetConcentration {
                campaign,
                encounter,
                id,
                concentration,
            } => (
                *campaign,
                *encounter,
                format!(
                    "Concentration: {}",
                    concentration.as_deref().unwrap_or("none")
                ),
                Actor(*id),
                false,
            ),
            Start {
                campaign,
                encounter,
            } => (
                *campaign,
                *encounter,
                "Started initiative".into(),
                Turn,
                false,
            ),
            Next {
                campaign,
                encounter,
            } => (*campaign, *encounter, "Next turn".into(), Turn, false),
            Previous {
                campaign,
                encounter,
            } => (*campaign, *encounter, "Previous turn".into(), Turn, false),
            UndoCombatEdit {
                campaign,
                encounter,
            } => (
                *campaign,
                *encounter,
                "Undid health/initiative edit".into(),
                Undo,
                false,
            ),
            RedoCombatEdit {
                campaign,
                encounter,
            } => (
                *campaign,
                *encounter,
                "Redid health/initiative edit".into(),
                Redo,
                false,
            ),
            ResetEncounter {
                campaign,
                encounter,
            } => (
                *campaign,
                *encounter,
                "Reset encounter".into(),
                NoActor,
                true,
            ),
            FinishEncounter {
                campaign,
                encounter,
                notes,
            } => (
                *campaign,
                *encounter,
                format!("Finished: {notes}"),
                NoActor,
                true,
            ),
            ReopenEncounter {
                campaign,
                encounter,
            } => (
                *campaign,
                *encounter,
                "Reopened encounter".into(),
                NoActor,
                true,
            ),
            _ => return None,
        };
        Some(HistoryInfo {
            campaign,
            encounter,
            text,
            actor,
            allow_finished,
        })
    }
}

// SRD 5.2.1, Combat Encounters, XP budget per character (level 1–20).
const MAX_THREAT_XP: u32 = 1_000_000;
const XP_TARGETS: [[u32; 3]; 20] = [
    [50, 75, 100],
    [100, 150, 200],
    [150, 225, 400],
    [250, 375, 500],
    [500, 750, 1100],
    [600, 1000, 1400],
    [750, 1300, 1700],
    [1000, 1700, 2100],
    [1300, 2000, 2600],
    [1600, 2300, 3100],
    [1900, 2900, 4100],
    [2200, 3700, 4700],
    [2600, 4200, 5400],
    [2900, 4900, 6200],
    [3300, 5400, 7800],
    [3800, 6100, 9800],
    [4500, 7200, 11700],
    [5000, 8700, 14200],
    [5500, 10700, 17200],
    [6400, 13200, 22000],
];
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct EncounterBudget {
    pub targets: [u32; 3],
    pub known_xp: u32,
    pub unknown: usize,
    pub band: Option<&'static str>,
}
pub fn encounter_budget(levels: &[u8], xp: &[Option<u32>]) -> Result<EncounterBudget, Error> {
    if levels.is_empty() || levels.len() > 10 || xp.len() > 30 {
        return Err(invalid!("Use 1–10 party levels and up to 30 participants",));
    }
    let mut targets = [0; 3];
    for &level in levels {
        if !(1..=20).contains(&level) {
            return Err(invalid!("Party levels must be 1–20"));
        }
        for (total, amount) in targets.iter_mut().zip(XP_TARGETS[usize::from(level) - 1]) {
            *total += amount;
        }
    }
    let mut known_xp = 0;
    let mut unknown = 0;
    for value in xp {
        if let Some(value) = value {
            if *value > MAX_THREAT_XP {
                return Err(invalid!("Participant XP exceeds limit"));
            }
            known_xp += value;
        } else {
            unknown += 1;
        }
    }
    let band = if unknown > 0 {
        None
    } else if known_xp <= targets[0] {
        Some("Within low budget")
    } else if known_xp <= targets[1] {
        Some("Within moderate budget")
    } else if known_xp <= targets[2] {
        Some("Within high budget")
    } else {
        Some("Above high budget")
    };
    Ok(EncounterBudget {
        targets,
        known_xp,
        unknown,
        band,
    })
}
