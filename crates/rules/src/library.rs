//! Offline collection-wide homebrew and bookmarks, never executable code.
use crate::{Error, combat::WEAPONS, spellcasting::SPELLS};
use serde::{Deserialize, Serialize};
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Rule {
    pub key: &'static str,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub name: &'static str,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub text: &'static str,
}
macro_rules! rule {
    ($key:literal, $name:literal, $text:literal) => {
        Rule {
            key: $key,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            name: $name,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            text: $text,
        }
    };
}
pub const RULES: &[Rule] = &[
    rule!(
        "d20-checks",
        "D20 checks",
        "Roll a d20 and add the relevant ability modifier and proficiency if applicable. Meet or exceed the DC to succeed. The GM determines which check and DC apply."
    ),
    rule!(
        "advantage",
        "Advantage and disadvantage",
        "Roll twice, keeping the higher result for Advantage or lower for Disadvantage. Multiple instances do not stack; both present cancel."
    ),
    rule!(
        "critical-hit",
        "Critical hit",
        "A natural 20 attack roll hits regardless of modifiers and rolls attack damage dice twice; fixed modifiers are added once."
    ),
    rule!(
        "short-rest",
        "Short rest",
        "An hour of rest starting with at least 1 HP. Spend available Hit Dice, adding Constitution to each roll (minimum 1 HP gained). Some features and Pact Magic recharge."
    ),
    rule!(
        "long-rest",
        "Long rest",
        "Eight hours of rest starting with at least 1 HP. Restore HP and spent Hit Dice, reduce Exhaustion by one level, restore resources as their features specify."
    ),
    rule!(
        "death-saves",
        "Death saving throws",
        "At 0 HP a living unstable character rolls d20. 10+ succeeds; three successes stabilize and reset counters, three failures kill. Natural 1 counts as two failures; natural 20 restores 1 HP."
    ),
    rule!(
        "concentration",
        "Concentration",
        "Maintain one concentration spell at a time. Casting another ends the first. Damage can require a Constitution save (DC 10 or half damage, whichever is higher, capped at 30)."
    ),
    rule!(
        "blinded",
        "Blinded",
        "Cannot see, automatically fails checks requiring sight, attacks against the creature have Advantage and its attacks have Disadvantage."
    ),
    rule!(
        "charmed",
        "Charmed",
        "Cannot attack or harm the charmer; the charmer has Advantage on social ability checks involving the creature."
    ),
    rule!(
        "deafened",
        "Deafened",
        "Cannot hear and automatically fails checks requiring hearing."
    ),
    rule!(
        "frightened",
        "Frightened",
        "Disadvantage on checks and attacks while the source of fear is in sight; cannot willingly move closer to it."
    ),
    rule!(
        "grappled",
        "Grappled",
        "Speed becomes 0. Disadvantage on attacks against targets other than the grappler; movement with the grappler has restrictions."
    ),
    rule!(
        "incapacitated",
        "Incapacitated",
        "Cannot take actions, Bonus Actions or Reactions, loses concentration, cannot speak and has Disadvantage on Initiative."
    ),
    rule!(
        "invisible",
        "Invisible",
        "Advantage on Initiative and attacks, Disadvantage on attacks against it unless seen; effects requiring sight cannot target it unless seen."
    ),
    rule!(
        "paralyzed",
        "Paralyzed",
        "Incapacitated, speed 0, automatically fails Strength and Dexterity saves; attacks against it have Advantage and hits from within 5 feet are critical."
    ),
    rule!(
        "petrified",
        "Petrified",
        "Transformed into a solid substance, Incapacitated, speed 0, automatically fails Strength and Dexterity saves, resistance to all damage and immunity to Poisoned."
    ),
    rule!(
        "poisoned",
        "Poisoned",
        "Disadvantage on attack rolls and ability checks."
    ),
    rule!(
        "prone",
        "Prone",
        "Crawl or spend movement to stand; attacks have Disadvantage. Attacks against it have Advantage from within 5 feet, otherwise Disadvantage."
    ),
    rule!(
        "restrained",
        "Restrained",
        "Speed becomes 0, Disadvantage on attacks and Dexterity saves, Advantage on attacks against it."
    ),
    rule!(
        "stunned",
        "Stunned",
        "Incapacitated; automatically fails Strength and Dexterity saves, attacks against it have Advantage."
    ),
    rule!(
        "unconscious",
        "Unconscious",
        "Incapacitated and prone, speed 0, unaware, drops held items, fails Strength and Dexterity saves, attacks against it have Advantage and hits within 5 feet are critical."
    ),
];
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ReferenceKey {
    Spell { name: String },
    Creature { name: String },
    Weapon { index: usize },
    Rule { key: String },
    Homebrew { id: u32 },
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum HomebrewData {
    Spell {
        level: u8,
        school: String,
        ritual: bool,
        concentration: bool,
    },
    Item {
        weight_quarters: u16,
        cost_cp: u32,
    },
    Creature {
        ac: u8,
        hp: u16,
        initiative: i16,
    },
    Rule,
    /// A checked dice expression, optionally mapping a single die to one outcome per line.
    Roll {
        sides: u32,
        count: u8,
        bonus: i16,
        mode: crate::RollMode,
        table: bool,
    },
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HomebrewEntry {
    pub id: u32,
    pub name: String,
    pub description: String,
    pub data: HomebrewData,
}
impl HomebrewEntry {
    fn validate(&self) -> Result<(), Error> {
        if !crate::text_ok(&self.name, 100)
            || self.description.trim().is_empty()
            || self.description.chars().count() > 2000
            || self
                .description
                .chars()
                .any(|c| c.is_control() && c != '\n' && c != '\t' && c != '\r')
        {
            return Err(Error::Invalid(
                "Homebrew name or description outside valid bounds",
            ));
        }
        match &self.data {
            HomebrewData::Spell { level, school, .. }
                if *level > 9 || !crate::text_ok(school, 40) =>
            {
                Err(Error::Invalid("Invalid homebrew spell"))
            }
            HomebrewData::Item {
                weight_quarters,
                cost_cp,
            } if *weight_quarters > 40000 || *cost_cp > 100000000 => {
                Err(Error::Invalid("Invalid homebrew item"))
            }
            HomebrewData::Creature { ac, hp, initiative }
                if !(1..=40).contains(ac)
                    || !(1..=10000).contains(hp)
                    || !(-30..=30).contains(initiative) =>
            {
                Err(Error::Invalid("Invalid homebrew creature"))
            }
            HomebrewData::Roll {
                sides,
                count,
                bonus,
                mode,
                table,
            } => {
                crate::dice_samples(*sides, *count, *bonus, mode)?;
                if *table
                    && (*count != 1
                        || *bonus != 0
                        || *mode != crate::RollMode::Normal
                        || self.description.lines().count() != *sides as usize
                        || self
                            .description
                            .lines()
                            .any(|line| !crate::text_ok(line, 100)))
                {
                    return Err(Error::Invalid(
                        "A random table needs one nonblank outcome per face of one unmodified normal die",
                    ));
                }
                Ok(())
            }
            _ => Ok(()),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Library {
    pub version: u8,
    pub next_id: u32,
    pub bookmarks: Vec<ReferenceKey>,
    pub homebrew: Vec<HomebrewEntry>,
}
impl Default for Library {
    fn default() -> Self {
        Self {
            version: 1,
            next_id: 1,
            bookmarks: Vec::new(),
            homebrew: Vec::new(),
        }
    }
}
impl Library {
    pub fn contains(&self, key: &ReferenceKey) -> bool {
        match key {
            ReferenceKey::Spell { name } => SPELLS.iter().any(|s| s.name == name),
            ReferenceKey::Creature { name } => crate::creature_names::contains(name),
            ReferenceKey::Weapon { index } => *index < WEAPONS.len(),
            ReferenceKey::Rule { key } => RULES.iter().any(|r| r.key == key),
            ReferenceKey::Homebrew { id } => self.homebrew.iter().any(|e| e.id == *id),
        }
    }
    pub fn validate(&self) -> Result<(), Error> {
        if self.version != 1
            || self.next_id == 0
            || self.bookmarks.len() > 500
            || self.homebrew.len() > 100
        {
            return Err(Error::Invalid("Library version or capacity invalid"));
        }
        let mut ids = std::collections::BTreeSet::new();
        for e in &self.homebrew {
            if e.id == 0 || e.id >= self.next_id || !ids.insert(e.id) {
                return Err(Error::Invalid("Invalid or duplicate homebrew ID"));
            }
            e.validate()?;
        }
        for (i, key) in self.bookmarks.iter().enumerate() {
            if !self.contains(key) || self.bookmarks[..i].contains(key) {
                return Err(Error::Invalid("Invalid or duplicate bookmark"));
            }
        }
        Ok(())
    }
    pub fn apply(&mut self, change: Change) -> Result<(), Error> {
        let mut next = self.clone();
        match change {
            Change::Bookmark { key, enabled } => {
                if !next.contains(&key) {
                    return Err(Error::Invalid("Unknown reference"));
                }
                if enabled {
                    if !next.bookmarks.contains(&key) {
                        next.bookmarks.push(key);
                    }
                } else {
                    next.bookmarks.retain(|k| *k != key);
                }
            }
            Change::Add {
                name,
                description,
                data,
            } => {
                let id = next.next_id;
                next.next_id = id
                    .checked_add(1)
                    .ok_or(Error::Invalid("Homebrew ID space exhausted"))?;
                next.homebrew.push(HomebrewEntry {
                    id,
                    name,
                    description,
                    data,
                });
            }
            Change::Edit {
                id,
                name,
                description,
                data,
            } => {
                let e = next
                    .homebrew
                    .iter_mut()
                    .find(|e| e.id == id)
                    .ok_or(Error::Invalid("Unknown homebrew entry"))?;
                *e = HomebrewEntry {
                    id,
                    name,
                    description,
                    data,
                };
            }
            Change::Delete { id } => {
                let index = next
                    .homebrew
                    .iter()
                    .position(|e| e.id == id)
                    .ok_or(Error::Invalid("Unknown homebrew entry"))?;
                next.homebrew.remove(index);
                next.bookmarks
                    .retain(|k| *k != ReferenceKey::Homebrew { id });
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
    Bookmark {
        key: ReferenceKey,
        enabled: bool,
    },
    Add {
        name: String,
        description: String,
        data: HomebrewData,
    },
    Edit {
        id: u32,
        name: String,
        description: String,
        data: HomebrewData,
    },
    Delete {
        id: u32,
    },
}
