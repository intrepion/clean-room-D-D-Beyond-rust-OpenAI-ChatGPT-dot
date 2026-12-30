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
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub term: &'static str,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub category: &'static str,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub page: u16,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub end_page: u16,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub related: &'static [&'static str],
}
pub use crate::rule_catalog::RULES;
compact_data_enum! {
pub enum ReferenceKey, CompactReferenceKey, "ReferenceKey" {
    Spell { name: String },
    Creature { name: String },
    Weapon { index: usize },
    Rule { key: String },
    Homebrew { id: u32 },
}
}
compact_data_enum! {
pub enum HomebrewData, CompactHomebrewData, "HomebrewData" {
    Spell {
        level: u8,
        school: String,
        ritual: bool,
        concentration: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        details: Option<SpellDetails>,
    },
    Item {
        weight_quarters: u16,
        cost_cp: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        details: Option<ItemDetails>,
    },
    Creature {
        ac: u8,
        hp: u16,
        initiative: i16,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        details: Option<CreatureDetails>,
    },
    Feat {
        category: FeatCategory,
        prerequisite: String,
        repeatable: bool,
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
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SpellDetails {
    pub casting_time: String,
    pub range: String,
    pub duration: String,
    pub components: String,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ItemDetails {
    pub category: String,
    pub requires_attunement: bool,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FeatCategory {
    Origin,
    General,
    FightingStyle,
    EpicBoon,
    Other,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreatureDetails {
    pub size: String,
    pub creature_type: String,
    pub speed: u16,
    pub abilities: [u8; 6],
    pub actions: Vec<CreatureAction>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub legendary_uses: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lair_legendary_uses: Option<u8>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreatureAction {
    pub name: String,
    pub effect: String,
    pub attack_bonus: Option<i16>,
    pub save: Option<SavePrompt>,
    pub damage: Option<DamagePrompt>,
    #[serde(default, skip_serializing_if = "CreatureActionKind::is_action")]
    pub kind: CreatureActionKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recharge_min: Option<u8>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub uses_per_day: Option<u8>,
}
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CreatureActionKind {
    #[default]
    Action,
    Trait,
    BonusAction,
    Reaction,
    LegendaryAction,
}
impl CreatureActionKind {
    fn is_action(&self) -> bool {
        *self == Self::Action
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SavePrompt {
    pub ability: u8,
    pub dc: u8,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DamagePrompt {
    pub sides: u32,
    pub count: u8,
    pub bonus: i16,
}
impl CreatureDetails {
    pub(crate) fn validate(&self) -> Result<(), Error> {
        if !["Tiny", "Small", "Medium", "Large", "Huge", "Gargantuan"].contains(&self.size.as_str())
            || !crate::text_ok(&self.creature_type, 60)
            || self.speed > 300
            || self.abilities.iter().any(|n| !(1..=30).contains(n))
            || self.actions.len() > 12
        {
            return Err(invalid!("Invalid structured creature details"));
        }
        let has_legendary = self
            .actions
            .iter()
            .any(|a| a.kind == CreatureActionKind::LegendaryAction);
        match self.legendary_uses {
            Some(n)
                if has_legendary
                    && (1..=20).contains(&n)
                    && self
                        .lair_legendary_uses
                        .is_none_or(|m| (n..=20).contains(&m)) => {}
            None if !has_legendary && self.lair_legendary_uses.is_none() => {}
            _ => return Err(invalid!("Invalid legendary action pool")),
        }
        let mut names = std::collections::BTreeSet::new();
        for action in &self.actions {
            if !crate::text_ok(&action.name, 80)
                || !crate::text_ok(&action.effect, 500)
                || !names.insert(action.name.to_lowercase())
                || action
                    .attack_bonus
                    .is_some_and(|n| !(-100..=100).contains(&n))
                || action
                    .save
                    .as_ref()
                    .is_some_and(|s| s.ability > 5 || !(1..=40).contains(&s.dc))
            {
                return Err(invalid!("Invalid or duplicate creature action"));
            }
            if action.recharge_min.is_some_and(|n| !(2..=6).contains(&n))
                || action.uses_per_day.is_some_and(|n| !(1..=99).contains(&n))
                || (action.recharge_min.is_some() && action.uses_per_day.is_some())
            {
                return Err(invalid!("Invalid creature action usage limit"));
            }
            if let Some(d) = &action.damage {
                crate::dice_samples(d.sides, d.count, d.bonus, &crate::RollMode::Normal)?;
            }
        }
        Ok(())
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HomebrewEntry {
    pub id: u32,
    pub name: String,
    pub description: String,
    pub data: HomebrewData,
}
pub(crate) fn valid_homebrew_text(name: &str, description: &str) -> bool {
    crate::text_ok(name, 100)
        && !description.trim().is_empty()
        && description.chars().count() <= 2000
        && !description
            .chars()
            .any(|c| c.is_control() && c != '\n' && c != '\t' && c != '\r')
}
impl HomebrewEntry {
    fn validate(&self) -> Result<(), Error> {
        if !valid_homebrew_text(&self.name, &self.description) {
            return Err(invalid!(
                "Homebrew name or description outside valid bounds",
            ));
        }
        match &self.data {
            HomebrewData::Spell { level, school, .. }
                if *level > 9 || !crate::text_ok(school, 40) =>
            {
                Err(invalid!("Invalid homebrew spell"))
            }
            HomebrewData::Item {
                weight_quarters,
                cost_cp,
                ..
            } if *weight_quarters > 40000 || *cost_cp > 100000000 => {
                Err(invalid!("Invalid homebrew item"))
            }
            HomebrewData::Creature {
                ac, hp, initiative, ..
            } if !(1..=40).contains(ac)
                || !(1..=10000).contains(hp)
                || !(-30..=30).contains(initiative) =>
            {
                Err(invalid!("Invalid homebrew creature"))
            }
            HomebrewData::Spell {
                details: Some(d), ..
            } if !crate::text_ok(&d.casting_time, 80)
                || !crate::text_ok(&d.range, 80)
                || !crate::text_ok(&d.duration, 80)
                || !crate::text_ok(&d.components, 160) =>
            {
                Err(invalid!("Invalid structured spell details"))
            }
            HomebrewData::Item {
                details: Some(d), ..
            } if !crate::text_ok(&d.category, 80) => {
                Err(invalid!("Invalid structured item category"))
            }
            HomebrewData::Creature {
                details: Some(d), ..
            } => d.validate(),
            HomebrewData::Feat { prerequisite, .. }
                if !prerequisite.is_empty() && !crate::text_ok(prerequisite, 160) =>
            {
                Err(invalid!("Invalid feat prerequisite"))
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
                    return Err(invalid!(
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
/// Portable author records only, never characters, campaigns or SRD bookmarks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct HomebrewBundle {
    pub format: String,
    pub version: u8,
    pub entries: Vec<HomebrewEntry>,
    pub bookmarked: Vec<u32>,
}
impl HomebrewBundle {
    fn validate(&self) -> Result<(), Error> {
        if self.format != "wayfarer-homebrew"
            || self.version != 1
            || self.entries.is_empty()
            || self.entries.len() > 100
            || self.bookmarked.len() > 100
        {
            return Err(invalid!("Invalid homebrew bundle format or capacity"));
        }
        let mut ids = std::collections::BTreeSet::new();
        for entry in &self.entries {
            if entry.id == 0 || !ids.insert(entry.id) {
                return Err(invalid!("Invalid or duplicate bundle ID"));
            }
            entry.validate()?;
        }
        let mut bookmarks = std::collections::BTreeSet::new();
        if self
            .bookmarked
            .iter()
            .any(|id| !ids.contains(id) || !bookmarks.insert(id))
        {
            return Err(invalid!("Invalid or duplicate bundle bookmark"));
        }
        Ok(())
    }
}
impl Library {
    pub fn export_homebrew(&self) -> Result<HomebrewBundle, Error> {
        self.validate()?;
        let bundle = HomebrewBundle {
            format: "wayfarer-homebrew".into(),
            version: 1,
            entries: self.homebrew.clone(),
            bookmarked: self
                .bookmarks
                .iter()
                .filter_map(|key| match key {
                    ReferenceKey::Homebrew { id } => Some(*id),
                    _ => None,
                })
                .collect(),
        };
        bundle.validate()?;
        Ok(bundle)
    }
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
            return Err(invalid!("Library version or capacity invalid"));
        }
        let mut ids = std::collections::BTreeSet::new();
        for e in &self.homebrew {
            if e.id == 0 || e.id >= self.next_id || !ids.insert(e.id) {
                return Err(invalid!("Invalid or duplicate homebrew ID"));
            }
            e.validate()?;
        }
        for (i, key) in self.bookmarks.iter().enumerate() {
            if !self.contains(key) || self.bookmarks[..i].contains(key) {
                return Err(invalid!("Invalid or duplicate bookmark"));
            }
        }
        Ok(())
    }
    fn allocate_id(&mut self) -> Result<u32, Error> {
        let id = self.next_id;
        self.next_id = id
            .checked_add(1)
            .ok_or(invalid!("Homebrew ID space exhausted"))?;
        Ok(id)
    }
    pub fn apply(&mut self, change: Change) -> Result<(), Error> {
        let mut next = self.clone();
        match change {
            Change::Import { bundle } => {
                bundle.validate()?;
                for mut entry in bundle.entries {
                    let old = entry.id;
                    entry.id = next.allocate_id()?;
                    if bundle.bookmarked.contains(&old) {
                        next.bookmarks.push(ReferenceKey::Homebrew { id: entry.id });
                    }
                    next.homebrew.push(entry);
                }
            }
            Change::Bookmark { key, enabled } => {
                if !next.contains(&key) {
                    return Err(invalid!("Unknown reference"));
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
                let id = next.allocate_id()?;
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
                    .ok_or(invalid!("Unknown homebrew entry"))?;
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
                    .ok_or(invalid!("Unknown homebrew entry"))?;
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
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    Import {
        bundle: HomebrewBundle,
    },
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
