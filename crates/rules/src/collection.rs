//! Versioned offline collection with stable identities and atomic validated commands.
use crate::{Character, Error, Sheet};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

pub const MAX_CHARACTERS: usize = 20;
// Leave space for the JSON command envelope; preserve readable legacy collections
// and permit changes that do not grow them past the limit.
pub const MAX_SAVED_BYTES: usize = crate::MAX_DOCUMENT - 1024;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Entry {
    pub id: u32,
    pub character: Character,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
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
impl Collection {
    pub fn validate(&self) -> Result<(), Error> {
        if self.version != 1 || self.next_id == 0 || self.characters.len() > MAX_CHARACTERS {
            return Err(Error::Invalid(
                "Invalid collection version, size or next ID",
            ));
        }
        self.library.validate()?;
        self.campaigns.validate()?;
        let mut seen = BTreeSet::new();
        for e in &self.characters {
            if e.id == 0 || e.id >= self.next_id || !seen.insert(e.id) {
                return Err(Error::Invalid("Invalid or duplicate character ID"));
            }
            e.character.validate()?;
        }
        match self.active {
            None if self.characters.is_empty() => Ok(()),
            Some(id) if seen.contains(&id) => Ok(()),
            _ => Err(Error::Invalid("Invalid active character")),
        }
    }
    fn index(&self, id: u32) -> Result<usize, Error> {
        self.characters
            .iter()
            .position(|e| e.id == id)
            .ok_or(Error::Invalid("Unknown character ID"))
    }
    fn add(&mut self, character: Character) -> Result<(), Error> {
        if self.characters.len() >= MAX_CHARACTERS {
            return Err(Error::Invalid("Character collection is full"));
        }
        character.validate()?;
        let id = self.next_id;
        self.next_id = id
            .checked_add(1)
            .ok_or(Error::Invalid("Character ID space exhausted"))?;
        self.characters.push(Entry { id, character });
        self.active = Some(id);
        Ok(())
    }
    fn import_campaign(&mut self, mut bundle: Collection) -> Result<(), Error> {
        bundle.validate()?;
        if bundle.campaigns.campaigns.len() != 1
            || bundle.library != crate::library::Library::default()
        {
            return Err(Error::Invalid(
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
            return Err(Error::Invalid("Invalid campaign character references"));
        }
        let active = self.active;
        let mut characters = BTreeMap::new();
        for entry in bundle.characters {
            let new = self.next_id;
            self.add(entry.character)?;
            characters.insert(entry.id, new);
        }
        for member in &mut campaign.party {
            if let Some(old) = member.character_id {
                let new = if let Some(id) = characters.get(&old) {
                    *id
                } else {
                    // Reserve a fresh identity for a missing/deleted linked character.
                    let id = self.next_id;
                    self.next_id = id
                        .checked_add(1)
                        .ok_or(Error::Invalid("Character ID space exhausted"))?;
                    id
                };
                member.character_id = Some(new);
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
        if let crate::campaign::Change::AddPartyMember {
            character_id: Some(id),
            ..
        } = &change
        {
            self.index(*id)?;
        }
        self.campaigns.apply_at(change, timestamp_ms)
    }
    pub fn apply(mut self, change: Change) -> Result<CollectionView, Error> {
        self.validate()?;
        let before = serde_json::to_vec(&self)
            .expect("serializable collection")
            .len();
        match change {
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
            return Err(Error::Invalid(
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
#[derive(Debug, Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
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
