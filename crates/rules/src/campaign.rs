//! Local campaign notes and isolated encounter snapshots.
use crate::Error;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Campaigns {
    pub next_id: u32,
    pub campaigns: Vec<Campaign>,
}
impl Default for Campaigns {
    fn default() -> Self {
        Self {
            next_id: 1,
            campaigns: Vec::new(),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Campaign {
    pub id: u32,
    pub name: String,
    pub notes: String,
    pub encounters: Vec<Encounter>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Encounter {
    pub id: u32,
    pub name: String,
    pub round: u32,
    pub turn: Option<u32>,
    pub participants: Vec<Participant>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Participant {
    pub id: u32,
    pub name: String,
    pub ac: u8,
    pub max_hp: u16,
    pub hp: u16,
    pub initiative: i16,
    pub source: String,
}
fn order(p: &Participant) -> (std::cmp::Reverse<i16>, u32) {
    (std::cmp::Reverse(p.initiative), p.id)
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
}
impl Campaigns {
    pub fn validate(&self) -> Result<(), Error> {
        if self.next_id == 0 || self.campaigns.len() > 10 {
            return Err(Error::Invalid("Campaign capacity or ID invalid"));
        }
        let mut ids = BTreeSet::new();
        let mut id = |n| n > 0 && n < self.next_id && ids.insert(n);
        for c in &self.campaigns {
            if !id(c.id)
                || !crate::text_ok(&c.name, 80)
                || c.notes.chars().count() > 1000
                || c.encounters.len() > 4
            {
                return Err(Error::Invalid("Invalid campaign"));
            }
            for e in &c.encounters {
                if !id(e.id)
                    || !crate::text_ok(&e.name, 80)
                    || e.participants.len() > 30
                    || e.round == 0
                    || e.turn
                        .is_some_and(|t| !e.participants.iter().any(|p| p.id == t))
                    || e.participants
                        .windows(2)
                        .any(|p| order(&p[0]) > order(&p[1]))
                {
                    return Err(Error::Invalid("Invalid encounter"));
                }
                for p in &e.participants {
                    if !id(p.id)
                        || !crate::text_ok(&p.name, 100)
                        || !crate::text_ok(&p.source, 100)
                        || !(1..=40).contains(&p.ac)
                        || !(1..=10000).contains(&p.max_hp)
                        || p.hp > p.max_hp
                        || !(-100..=100).contains(&p.initiative)
                    {
                        return Err(Error::Invalid("Invalid participant"));
                    }
                }
            }
        }
        Ok(())
    }
    fn allocate(&mut self) -> Result<u32, Error> {
        let id = self.next_id;
        self.next_id = id
            .checked_add(1)
            .ok_or(Error::Invalid("Campaign ID space exhausted"))?;
        Ok(id)
    }
    fn campaign(&mut self, id: u32) -> Result<&mut Campaign, Error> {
        self.campaigns
            .iter_mut()
            .find(|c| c.id == id)
            .ok_or(Error::Invalid("Unknown campaign"))
    }
    fn encounter(&mut self, campaign: u32, id: u32) -> Result<&mut Encounter, Error> {
        self.campaign(campaign)?
            .encounters
            .iter_mut()
            .find(|e| e.id == id)
            .ok_or(Error::Invalid("Unknown encounter"))
    }
    pub fn apply(&mut self, change: Change) -> Result<(), Error> {
        let mut next = self.clone();
        match change {
            Change::AddCampaign { name } => {
                let id = next.allocate()?;
                next.campaigns.push(Campaign {
                    id,
                    name,
                    notes: String::new(),
                    encounters: Vec::new(),
                });
            }
            Change::EditCampaign { id, name, notes } => {
                let c = next.campaign(id)?;
                c.name = name;
                c.notes = notes;
            }
            Change::DeleteCampaign { id } => {
                next.campaign(id)?;
                next.campaigns.retain(|c| c.id != id);
            }
            Change::AddEncounter { campaign, name } => {
                let id = next.allocate()?;
                next.campaign(campaign)?.encounters.push(Encounter {
                    id,
                    name,
                    round: 1,
                    turn: None,
                    participants: Vec::new(),
                });
            }
            Change::DeleteEncounter { campaign, id } => {
                next.encounter(campaign, id)?;
                next.campaign(campaign)?.encounters.retain(|e| e.id != id);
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
            } => {
                let id = next.allocate()?;
                let e = next.encounter(campaign, encounter)?;
                e.participants.push(Participant {
                    id,
                    name,
                    ac,
                    max_hp,
                    hp,
                    initiative,
                    source,
                });
                e.sort();
            }
            Change::Initiative {
                campaign,
                encounter,
                id,
                initiative,
            } => {
                let e = next.encounter(campaign, encounter)?;
                e.participants
                    .iter_mut()
                    .find(|p| p.id == id)
                    .ok_or(Error::Invalid("Unknown participant"))?
                    .initiative = initiative;
                e.sort();
            }
            Change::Health {
                campaign,
                encounter,
                id,
                delta,
            } => {
                let e = next.encounter(campaign, encounter)?;
                let p = e
                    .participants
                    .iter_mut()
                    .find(|p| p.id == id)
                    .ok_or(Error::Invalid("Unknown participant"))?;
                p.hp = (i32::from(p.hp) + i32::from(delta)).clamp(0, i32::from(p.max_hp)) as u16;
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
                    .ok_or(Error::Invalid("Unknown participant"))?;
                if e.turn == Some(id) {
                    if e.participants.len() == 1 {
                        e.turn = None;
                    } else {
                        e.advance();
                    }
                }
                e.participants.remove(i);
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
                        .ok_or(Error::Invalid("Add participants before starting"))?
                        .id,
                );
            }
            Change::Next {
                campaign,
                encounter,
            } => {
                let e = next.encounter(campaign, encounter)?;
                if e.turn.is_none() {
                    return Err(Error::Invalid("Start encounter first"));
                }
                e.advance();
            }
        }
        next.validate()?;
        *self = next;
        Ok(())
    }
}
#[derive(Debug, Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    AddCampaign {
        name: String,
    },
    EditCampaign {
        id: u32,
        name: String,
        notes: String,
    },
    DeleteCampaign {
        id: u32,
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
    },
    Initiative {
        campaign: u32,
        encounter: u32,
        id: u32,
        initiative: i16,
    },
    Health {
        campaign: u32,
        encounter: u32,
        id: u32,
        delta: i16,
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
    Next {
        campaign: u32,
        encounter: u32,
    },
}
