//! Versioned offline collection with stable identities and atomic validated commands.
use crate::{Character, Error, Sheet};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const MAX_CHARACTERS: usize = 20;
// Leave space for the JSON command envelope; preserve readable legacy collections
// and permit changes that do not grow them past the limit.
pub const MAX_SAVED_BYTES: usize = crate::MAX_DOCUMENT - 1024;

compact_record! {
pub struct Entry {
    pub id: u32,
    pub character: Character,
}
}
compact_record! {
pub struct Collection {
    pub version: u8,
    pub next_id: u32,
    pub active: Option<u32>,
    pub characters: Vec<Entry>,
    #[serde(default)]
    pub library: crate::library::Library,
    #[serde(default)]
    pub campaigns: crate::campaign::Campaigns,
}
}
impl Default for Collection {
    fn default() -> Self {
        Self {
            version: 1,
            next_id: 1,
            active: None,
            characters: Vec::new(),
            library: crate::library::Library::default(),
            campaigns: crate::campaign::Campaigns::default(),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CollectionView {
    pub collection: Collection,
    pub sheet: Option<Sheet>,
}
/// Deliberately non-restorable, shareable summary. Never serialize a full sheet,
/// party roster, campaign, library, stable ID or any private notes here.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct PlayerSnapshot {
    format: &'static str,
    version: u8,
    campaign: String,
    brief: String,
    character: PlayerStats,
}
#[derive(Debug, PartialEq, Eq, Serialize)]
struct PlayerStats {
    name: String,
    class: crate::Class,
    level: u8,
    hp: i16,
    max_hp: i16,
    ac: i16,
}
impl Collection {
    pub fn player_journal(
        &self,
        campaign: u32,
        session: u32,
        character: u32,
    ) -> Result<crate::campaign::PlayerJournal, Error> {
        self.validate()?;
        self.index(character)?;
        let c = self
            .campaigns
            .campaigns
            .iter()
            .find(|c| c.id == campaign)
            .ok_or(invalid!("Unknown campaign ID"))?;
        let member = c.linked_member(character)?;
        let s = c
            .sessions
            .iter()
            .find(|s| s.id == session)
            .ok_or(invalid!("Unknown session"))?;
        Ok(s.journal_projection(member))
    }
    /// A preview is available to the local DM; the player view/export requires
    /// an explicit shared state. This is not a server authorization mechanism.
    pub fn player_handout(
        &self,
        campaign: u32,
        session: u32,
        id: u32,
        preview: bool,
    ) -> Result<crate::campaign::PlayerHandout, Error> {
        self.validate()?;
        let h = self
            .campaigns
            .campaigns
            .iter()
            .find(|c| c.id == campaign)
            .and_then(|c| c.sessions.iter().find(|s| s.id == session))
            .and_then(|s| s.handouts.iter().find(|h| h.id == id))
            .filter(|h| preview || h.shared)
            .ok_or(invalid!("Handout unavailable"))?;
        Ok(h.player_projection())
    }
    pub fn player_map(&self, campaign: u32, map: u32) -> Result<crate::maps::PlayerMap, Error> {
        self.validate()?;
        let c = self
            .campaigns
            .campaigns
            .iter()
            .find(|c| c.id == campaign)
            .ok_or(invalid!("Unknown campaign ID"))?;
        let m = c
            .maps
            .iter()
            .find(|m| m.id == map)
            .ok_or(invalid!("Unknown tactical map"))?;
        Ok(m.player_view())
    }
    pub fn player_snapshot(
        &self,
        campaign: u32,
        character_id: u32,
    ) -> Result<PlayerSnapshot, Error> {
        self.validate()?;
        let campaign = self
            .campaigns
            .campaigns
            .iter()
            .find(|c| c.id == campaign)
            .ok_or(invalid!("Unknown campaign ID"))?;
        let c = &self.characters[self.index(character_id)?].character;
        if !campaign
            .party
            .iter()
            .any(|member| member.character_id == Some(character_id))
        {
            return Err(invalid!("Character is not linked to this campaign"));
        }
        let d = c.derived();
        Ok(PlayerSnapshot {
            format: "wayfarer-player-snapshot",
            version: 1,
            campaign: campaign.name.clone(),
            brief: campaign
                .prep
                .as_ref()
                .map(|prep| prep.brief.clone())
                .unwrap_or_default(),
            character: PlayerStats {
                name: c.name.clone(),
                class: c.class,
                level: c.progression.level,
                hp: c.hp,
                max_hp: d.max_hp,
                ac: d.ac,
            },
        })
    }
    pub fn validate(&self) -> Result<(), Error> {
        if self.version != 1 || self.next_id == 0 || self.characters.len() > MAX_CHARACTERS {
            return Err(invalid!("Invalid collection version, size or next ID",));
        }
        self.library.validate()?;
        self.campaigns.validate()?;
        for campaign in &self.campaigns.campaigns {
            for reward in &campaign.rewards {
                if reward.shares.iter().any(|s| s.character_id >= self.next_id) {
                    return Err(invalid!("Invalid reward character identity"));
                }
            }
        }
        let mut seen = BTreeSet::new();
        for e in &self.characters {
            if e.id == 0 || e.id >= self.next_id || !seen.insert(e.id) {
                return Err(invalid!("Invalid or duplicate character ID"));
            }
            e.character.validate()?;
        }
        match self.active {
            None if self.characters.is_empty() => Ok(()),
            Some(id) if seen.contains(&id) => Ok(()),
            _ => Err(invalid!("Invalid active character")),
        }
    }
    fn index(&self, id: u32) -> Result<usize, Error> {
        self.characters
            .iter()
            .position(|e| e.id == id)
            .ok_or(invalid!("Unknown character ID"))
    }
    fn add(&mut self, character: Character) -> Result<(), Error> {
        if self.characters.len() >= MAX_CHARACTERS {
            return Err(invalid!("Character collection is full"));
        }
        character.validate()?;
        let id = self.next_id;
        self.next_id = id
            .checked_add(1)
            .ok_or(invalid!("Character ID space exhausted"))?;
        self.characters.push(Entry { id, character });
        self.active = Some(id);
        Ok(())
    }
    fn import_campaign(&mut self, mut bundle: Collection) -> Result<(), Error> {
        bundle.validate()?;
        if bundle.campaigns.campaigns.len() != 1
            || bundle.library != crate::library::Library::default()
        {
            return Err(invalid!(
                "Expected a single campaign bundle with no global library",
            ));
        }
        let mut campaign = bundle
            .campaigns
            .campaigns
            .pop()
            .expect("single campaign invariant");
        let linked = campaign
            .party
            .iter()
            .filter_map(|m| m.character_id)
            .collect::<BTreeSet<_>>();
        if linked.iter().any(|id| *id >= bundle.next_id)
            || bundle
                .characters
                .iter()
                .any(|entry| !linked.contains(&entry.id))
        {
            return Err(invalid!("Invalid campaign character references"));
        }
        let active = self.active;
        let mut characters = BTreeMap::new();
        for entry in bundle.characters {
            let new = self.next_id;
            self.add(entry.character)?;
            characters.insert(entry.id, new);
        }
        // One mapping for live and historical links: absent IDs are reserved,
        // never pointed at an unrelated character in the destination collection.
        let mut remap = |old: u32| -> Result<u32, Error> {
            if let Some(id) = characters.get(&old) {
                return Ok(*id);
            }
            let id = self.next_id;
            self.next_id = id
                .checked_add(1)
                .ok_or(invalid!("Character ID space exhausted"))?;
            characters.insert(old, id);
            Ok(id)
        };
        for member in &mut campaign.party {
            if let Some(old) = member.character_id {
                member.character_id = Some(remap(old)?);
            }
        }
        for reward in &mut campaign.rewards {
            for share in &mut reward.shares {
                share.character_id = remap(share.character_id)?;
            }
        }
        self.active = active.or(self.active);
        self.campaigns.import(campaign)
    }
    fn campaign_change(
        &mut self,
        change: crate::campaign::Change,
        timestamp_ms: Option<u64>,
    ) -> Result<(), Error> {
        match &change {
            crate::campaign::Change::AddPartyMember {
                character_id: Some(id),
                ..
            }
            | crate::campaign::Change::SetPlayerJournal { character: id, .. }
            | crate::campaign::Change::AcknowledgePlayerRecap { character: id, .. } => {
                self.index(*id)?;
            }
            _ => {}
        }
        self.campaigns.apply_at(change, timestamp_ms)
    }
    fn adjust_reward(
        &mut self,
        reward: &crate::campaign::Reward,
        reverse: bool,
    ) -> Result<(), Error> {
        for share in &reward.shares {
            let i = self.index(share.character_id)?;
            let character = &mut self.characters[i].character;
            let adjust = |current: u32, delta: u32| {
                if reverse {
                    current.checked_sub(delta)
                } else {
                    current.checked_add(delta)
                }
                .ok_or(invalid!("Reward exceeds available balance"))
            };
            character.progression.experience = adjust(character.progression.experience, share.xp)?;
            for (balance, delta) in character.combat.coins.iter_mut().zip(share.coins) {
                *balance = adjust(*balance, delta)?;
            }
            character.validate()?;
        }
        Ok(())
    }
    fn selected_party(&mut self, campaign: u32, recipients: &[u32]) -> Result<Vec<u32>, Error> {
        let chosen = recipients.iter().copied().collect::<BTreeSet<_>>();
        if chosen.len() != recipients.len() || chosen.is_empty() || chosen.len() > 10 {
            return Err(invalid!("Select unique linked adventurers"));
        }
        let c = self.campaigns.campaign(campaign)?;
        let ordered = c
            .party
            .iter()
            .filter_map(|m| m.character_id)
            .filter(|id| chosen.contains(id))
            .collect::<Vec<_>>();
        if ordered.len() != chosen.len() {
            return Err(invalid!("Selected adventurers must belong to this party",));
        }
        Ok(ordered)
    }
    fn party_rest(&mut self, campaign: u32, recipients: Vec<u32>, long: bool) -> Result<(), Error> {
        for id in self.selected_party(campaign, &recipients)? {
            let i = self.index(id)?;
            let change = if long {
                crate::combat::Change::LongRest
            } else {
                crate::combat::Change::ShortRestDice { dice: vec![] }
            };
            crate::combat::apply(&mut self.characters[i].character, change)?;
        }
        Ok(())
    }
    fn grant_reward(&mut self, grant: GrantReward) -> Result<(), Error> {
        let GrantReward {
            campaign,
            expected_id,
            title,
            loot,
            recipients,
            xp,
            coins,
        } = grant;
        if expected_id != self.campaigns.next_id {
            return Err(invalid!("Reward preview is stale or already granted"));
        }
        let ordered = self.selected_party(campaign, &recipients)?;
        let count = ordered.len() as u32;
        let mut shares = Vec::new();
        for (rank, id) in ordered.into_iter().enumerate() {
            let entry = &self.characters[self.index(id)?];
            let split = |total: u32| total / count + u32::from((rank as u32) < total % count);
            shares.push(crate::campaign::RewardShare {
                character_id: id,
                name: entry.character.name.clone(),
                xp: split(xp),
                coins: coins.map(split),
            });
        }
        let id = self.campaigns.allocate()?;
        let reward = crate::campaign::Reward {
            id,
            title,
            loot,
            shares,
            reversed: false,
        };
        self.campaigns
            .campaign(campaign)?
            .rewards
            .push(reward.clone());
        self.campaigns.validate()?;
        self.adjust_reward(&reward, false)
    }
    fn reverse_reward(&mut self, campaign: u32, id: u32) -> Result<(), Error> {
        let reward = self
            .campaigns
            .campaign(campaign)?
            .rewards
            .iter_mut()
            .find(|r| r.id == id)
            .ok_or(invalid!("Unknown reward"))?;
        if reward.reversed {
            return Err(invalid!("Reward already reversed"));
        }
        reward.reversed = true;
        let reward = reward.clone();
        self.adjust_reward(&reward, true)
    }
    // An explicit reviewed HP-only correction, not an attack, healing or
    // automatic identity association. Positive ordinary health only.
    fn reconcile_snapshot_hp(&mut self, review: SnapshotHpReview) -> Result<(), Error> {
        let SnapshotHpReview {
            campaign,
            encounter,
            participant,
            member,
            character,
            round,
            turn,
            snapshot_hp,
            sheet_hp,
            maximum,
            restore_hp,
        } = review;
        let index = self.index(character)?;
        let c = self
            .campaigns
            .campaigns
            .iter()
            .find(|c| c.id == campaign)
            .ok_or(invalid!("Unknown campaign ID"))?;
        if !c
            .party
            .iter()
            .any(|m| m.id == member && m.character_id == Some(character))
        {
            return Err(invalid!("Health comparison membership changed"));
        }
        let e = c
            .encounters
            .iter()
            .find(|e| e.id == encounter)
            .ok_or(invalid!("Unknown encounter"))?;
        let p = e
            .participants
            .iter()
            .find(|p| p.id == participant)
            .ok_or(invalid!("Unknown participant"))?;
        let ch = &self.characters[index].character;
        if e.round != round
            || e.turn != turn
            || p.source != "Character snapshot"
            || p.hp != snapshot_hp
            || ch.hp != sheet_hp
            || p.max_hp != maximum
            || i32::from(ch.derived().max_hp) != i32::from(maximum)
        {
            return Err(invalid!("Health comparison is stale; review again"));
        }
        if p.hp == 0 || ch.hp <= 0 || !p.vitality.is_default() || ch.combat.temporary_hp != 0 {
            return Err(invalid!(
                "Temporary HP and death state require manual adjudication"
            ));
        }
        let target = if let Some(previous) = restore_hp {
            if i32::from(snapshot_hp) != i32::from(sheet_hp)
                || previous <= 0
                || i32::from(previous) > i32::from(maximum)
                || previous == sheet_hp
            {
                return Err(invalid!("HP reversal is stale or outside ordinary health"));
            }
            previous
        } else {
            if i32::from(snapshot_hp) == i32::from(sheet_hp) {
                return Err(invalid!("Health records already match"));
            }
            snapshot_hp as i16
        };
        // Validated participant/restore HP is bounded by equal native sheet max.
        // Both records are positive and have no temporary/death state.
        self.characters[index]
            .character
            .change_hp(target - sheet_hp);
        Ok(())
    }
    pub fn apply(mut self, change: Change) -> Result<CollectionView, Error> {
        self.validate()?;
        let before = serde_json::to_vec(&self)
            .expect("serializable collection")
            .len();
        match change {
            Change::PartyRest {
                campaign,
                recipients,
                long,
            } => self.party_rest(campaign, recipients, long)?,
            Change::GrantReward { grant } => self.grant_reward(grant)?,
            Change::ReverseReward { campaign, id } => self.reverse_reward(campaign, id)?,
            Change::ReconcileSnapshotHp { review } => self.reconcile_snapshot_hp(review)?,
            Change::Inspect => return Ok(self.view()),
            Change::Campaign { change } => self.campaign_change(change, None)?,
            Change::CampaignTimed {
                change,
                timestamp_ms,
            } => self.campaign_change(change, Some(timestamp_ms))?,
            Change::Library { change } => self.library.apply(change)?,
            Change::ImportCampaign { bundle } => self.import_campaign(*bundle)?,
            Change::Add { character } => self.add(character)?,
            Change::Select { id } => {
                self.index(id)?;
                self.active = Some(id);
            }
            Change::Replace { id, character } => {
                let index = self.index(id)?;
                character.validate()?;
                self.characters[index].character = character;
            }
            Change::Duplicate { id, name } => {
                let mut character = self.characters[self.index(id)?].character.clone();
                character.name = name;
                self.add(character)?;
            }
            Change::Delete { id } => {
                let index = self.index(id)?;
                self.characters.remove(index);
                if self.active == Some(id) {
                    self.active = self
                        .characters
                        .get(index.min(self.characters.len().saturating_sub(1)))
                        .map(|e| e.id);
                }
            }
        }
        let after = serde_json::to_vec(&self)
            .expect("serializable collection")
            .len();
        if after > MAX_SAVED_BYTES && after > before {
            return Err(invalid!(
                "Ledger storage budget reached; export a backup and remove unused records",
            ));
        }
        Ok(self.view())
    }
    fn view(self) -> CollectionView {
        // apply() validates before mutation; every operation preserves the active ID.
        let sheet = self.active.map(|id| {
            let character = self
                .characters
                .iter()
                .find(|e| e.id == id)
                .expect("active character invariant")
                .character
                .clone();
            let derived = character.derived();
            Sheet { character, derived }
        });
        CollectionView {
            collection: self,
            sheet,
        }
    }
}
compact_input_record! {
pub struct SnapshotHpReview {
    pub campaign: u32,
    pub encounter: u32,
    pub participant: u32,
    pub member: u32,
    pub character: u32,
    pub round: u32,
    pub turn: Option<u32>,
    pub snapshot_hp: u16,
    pub sheet_hp: i16,
    pub maximum: u16,
    #[cfg_attr(not(all(target_arch = "wasm32", feature = "web-catalog-assets")), serde(default))]
    pub restore_hp: Option<i16>,
}
}
compact_input_record! {
pub struct GrantReward {
    pub campaign: u32,
    pub expected_id: u32,
    pub title: String,
    pub loot: String,
    pub recipients: Vec<u32>,
    pub xp: u32,
    pub coins: [u32; 5],
}
}
#[derive(Debug, Deserialize)]
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    ReconcileSnapshotHp {
        review: SnapshotHpReview,
    },
    PartyRest {
        campaign: u32,
        recipients: Vec<u32>,
        long: bool,
    },
    GrantReward {
        grant: GrantReward,
    },
    ReverseReward {
        campaign: u32,
        id: u32,
    },
    Campaign {
        change: crate::campaign::Change,
    },
    CampaignTimed {
        change: crate::campaign::Change,
        timestamp_ms: u64,
    },
    Library {
        change: crate::library::Change,
    },
    ImportCampaign {
        bundle: Box<Collection>,
    },
    Inspect,
    Add {
        character: Character,
    },
    Select {
        id: u32,
    },
    Replace {
        id: u32,
        character: Character,
    },
    Duplicate {
        id: u32,
        name: String,
    },
    Delete {
        id: u32,
    },
}
