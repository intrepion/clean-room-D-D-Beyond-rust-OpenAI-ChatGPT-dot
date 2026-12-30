//! Guided subset of SRD 5.2.1 character origins. Feature titles are reference notes,
//! not an implementation of their special combat or spell effects.
use crate::{Error, SKILLS};
use serde::{Deserialize, Serialize};
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Species {
    Dragonborn,
    Dwarf,
    Elf,
    Gnome,
    Goliath,
    Halfling,
    Human,
    Orc,
    Tiefling,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Size {
    Small,
    Medium,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ElfLineage {
    Drow,
    High,
    Wood,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Background {
    Acolyte,
    Criminal,
    Sage,
    Soldier,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Language {
    CommonSignLanguage,
    Draconic,
    Dwarvish,
    Elvish,
    Giant,
    Gnomish,
    Goblin,
    Halfling,
    Orc,
}
impl Language {
    pub fn label(self) -> &'static str {
        match self {
            Self::CommonSignLanguage => "Common Sign Language",
            Self::Draconic => "Draconic",
            Self::Dwarvish => "Dwarvish",
            Self::Elvish => "Elvish",
            Self::Giant => "Giant",
            Self::Gnomish => "Gnomish",
            Self::Goblin => "Goblin",
            Self::Halfling => "Halfling",
            Self::Orc => "Orc",
        }
    }
}
impl Species {
    pub fn label(self) -> &'static str {
        match self {
            Self::Dragonborn => "Dragonborn",
            Self::Dwarf => "Dwarf",
            Self::Elf => "Elf",
            Self::Gnome => "Gnome",
            Self::Goliath => "Goliath",
            Self::Halfling => "Halfling",
            Self::Human => "Human",
            Self::Orc => "Orc",
            Self::Tiefling => "Tiefling",
        }
    }
    pub fn accepts_size(self, size: Size) -> bool {
        match self {
            Self::Human | Self::Tiefling => true,
            Self::Gnome | Self::Halfling => size == Size::Small,
            _ => size == Size::Medium,
        }
    }
    pub fn speed(self, lineage: Option<ElfLineage>) -> u8 {
        if self == Self::Goliath || self == Self::Elf && lineage == Some(ElfLineage::Wood) {
            35
        } else {
            30
        }
    }
    pub fn darkvision(self, lineage: Option<ElfLineage>) -> u8 {
        match self {
            Self::Dwarf | Self::Orc => 120,
            Self::Elf if lineage == Some(ElfLineage::Drow) => 120,
            Self::Dragonborn | Self::Elf | Self::Gnome | Self::Tiefling => 60,
            _ => 0,
        }
    }
    pub fn traits(self) -> &'static [&'static str] {
        match self {
            Self::Dragonborn => &[
                "Draconic Ancestry",
                "Breath Weapon",
                "Damage Resistance",
                "Draconic Flight (level 5)",
            ],
            Self::Dwarf => &["Dwarven Resilience", "Dwarven Toughness", "Stonecunning"],
            Self::Elf => &["Elven Lineage", "Fey Ancestry", "Keen Senses", "Trance"],
            Self::Gnome => &["Gnomish Cunning", "Gnomish Lineage"],
            Self::Goliath => &["Giant Ancestry", "Large Form (level 5)", "Powerful Build"],
            Self::Halfling => &["Brave", "Halfling Nimbleness", "Luck", "Naturally Stealthy"],
            Self::Human => &["Resourceful", "Skillful", "Versatile"],
            Self::Orc => &["Adrenaline Rush", "Relentless Endurance"],
            Self::Tiefling => &["Fiendish Legacy", "Otherworldly Presence"],
        }
    }
}
impl Background {
    pub fn label(self) -> &'static str {
        match self {
            Self::Acolyte => "Acolyte",
            Self::Criminal => "Criminal",
            Self::Sage => "Sage",
            Self::Soldier => "Soldier",
        }
    }
    pub fn abilities(self) -> [usize; 3] {
        match self {
            Self::Acolyte => [3, 4, 5],
            Self::Criminal => [1, 2, 3],
            Self::Sage => [2, 3, 4],
            Self::Soldier => [0, 1, 2],
        }
    }
    pub fn skills(self) -> [usize; 2] {
        match self {
            Self::Acolyte => [6, 14],
            Self::Criminal => [15, 16],
            Self::Sage => [2, 5],
            Self::Soldier => [3, 7],
        }
    }
    pub fn feat(self) -> &'static str {
        match self {
            Self::Acolyte => "Magic Initiate (Cleric)",
            Self::Criminal => "Alert",
            Self::Sage => "Magic Initiate (Wizard)",
            Self::Soldier => "Savage Attacker",
        }
    }
    pub fn tool(self) -> &'static str {
        match self {
            Self::Acolyte | Self::Sage => "Calligrapher’s supplies",
            Self::Criminal => "Thieves’ tools",
            Self::Soldier => "One gaming set (choose manually)",
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Origin {
    pub species: Species,
    pub size: Size,
    pub elf_lineage: Option<ElfLineage>,
    pub background: Background,
    pub languages: [Language; 2],
    pub base_scores: [u8; 6],
    pub bonuses: [u8; 6],
    /// Freeform extra proficiencies/features are separate from automatic background skills.
    pub feature_notes: Vec<String>,
}
#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
pub struct OriginSummary {
    pub speed: u8,
    pub darkvision: u8,
    pub size: Size,
    pub languages: [&'static str; 3],
    pub automatic_skills: [&'static str; 2],
    pub feat: &'static str,
    pub tool: &'static str,
    pub traits: &'static [&'static str],
}
impl Origin {
    pub fn validate(&self) -> Result<[u8; 6], Error> {
        if !self.species.accepts_size(self.size) {
            return Err(Error::Invalid("Size is not valid for this species"));
        }
        if (self.species == Species::Elf) != self.elf_lineage.is_some() {
            return Err(Error::Invalid("Choose an elf lineage only for an elf"));
        }
        if self.languages[0] == self.languages[1] {
            return Err(Error::Invalid("Choose two different additional languages"));
        }
        if self.feature_notes.len() > 30
            || self
                .feature_notes
                .iter()
                .any(|note| !super::text_ok(note, 200))
        {
            return Err(Error::Invalid("Invalid feature notes"));
        }
        let allowed = self.background.abilities();
        if self
            .bonuses
            .iter()
            .enumerate()
            .any(|(i, &v)| v > 2 || v > 0 && !allowed.contains(&i))
            || self.bonuses.iter().map(|&x| u16::from(x)).sum::<u16>() != 3
        {
            return Err(Error::Invalid(
                "Allocate +2 and +1, or three +1s, among background abilities",
            ));
        }
        let mut scores = self.base_scores;
        for (i, s) in scores.iter_mut().enumerate() {
            if !(3..=20).contains(s) || u16::from(*s) + u16::from(self.bonuses[i]) > 20 {
                return Err(Error::Invalid(
                    "Base or adjusted ability score outside 3–20",
                ));
            }
            *s += self.bonuses[i];
        }
        Ok(scores)
    }
    pub fn summary(&self) -> OriginSummary {
        let skills = self.background.skills();
        OriginSummary {
            speed: self.species.speed(self.elf_lineage),
            darkvision: self.species.darkvision(self.elf_lineage),
            size: self.size,
            languages: [
                "Common",
                self.languages[0].label(),
                self.languages[1].label(),
            ],
            automatic_skills: skills.map(|i| SKILLS[i].0),
            feat: self.background.feat(),
            tool: self.background.tool(),
            traits: self.species.traits(),
        }
    }
}

/// SRD class starting skill choices, by index in SKILLS. This does not restrict
/// separately tracked proficiencies from feats or other character choices.
pub fn class_skill_options(class: crate::Class) -> (usize, &'static [usize]) {
    use crate::Class::*;
    match class {
        Barbarian => (2, &[1, 3, 7, 10, 11, 17]),
        Bard => (
            3,
            &[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
        ),
        Cleric => (2, &[5, 6, 9, 13, 14]),
        Druid => (2, &[1, 2, 6, 9, 10, 11, 14, 17]),
        Fighter => (2, &[0, 1, 3, 5, 6, 7, 11, 13, 17]),
        Monk => (2, &[0, 3, 5, 6, 14, 16]),
        Paladin => (2, &[3, 6, 7, 9, 13, 14]),
        Ranger => (3, &[1, 3, 6, 8, 10, 11, 16, 17]),
        Rogue => (4, &[0, 3, 4, 6, 7, 8, 11, 13, 15, 16]),
        Sorcerer => (2, &[2, 4, 6, 7, 13, 14]),
        Warlock => (2, &[2, 4, 5, 7, 8, 10, 14]),
        Wizard => (2, &[2, 5, 6, 8, 9, 10, 14]),
    }
}
pub fn validate_training(
    class: crate::Class,
    origin: Option<&Origin>,
    training: &[usize],
) -> Result<(), Error> {
    if training.is_empty() {
        return Ok(());
    }
    let (count, choices) = class_skill_options(class);
    if training.len() != count {
        return Err(Error::Invalid("Choose the required number of class skills"));
    }
    let mut seen = std::collections::BTreeSet::new();
    for &index in training {
        if !choices.contains(&index)
            || !seen.insert(index)
            || origin.is_some_and(|o| o.background.skills().contains(&index))
        {
            return Err(Error::Invalid(
                "Pick distinct eligible class skills not already granted by the background",
            ));
        }
    }
    Ok(())
}
