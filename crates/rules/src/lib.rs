//! Original, deterministic level-one character calculations. SRD attribution in NOTICE.md.
use serde::{Deserialize, Serialize};

// Compile the diagnostic literal to a stable identifier in the compact
// browser engine only. Native callers retain the existing Error API.
macro_rules! invalid {
    ($message:literal $(,)?) => {{
        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        {
            crate::Error::Invalid(const { crate::error_id($message) })
        }
        #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
        {
            crate::Error::Invalid($message)
        }
    }};
}
#[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
const fn error_id(message: &str) -> u32 {
    let mut value = 2166136261u32;
    let mut i = 0;
    let bytes = message.as_bytes();
    while i < bytes.len() {
        value = (value ^ bytes[i] as u32).wrapping_mul(16777619);
        i += 1;
    }
    value
}

// One variant definition, native/persisted kind-tagged serialization, and
// direct externally-tagged deserialization only for transport v4 in the web
// build. The browser adapter transforms transient command data, not backups.
macro_rules! compact_data_enum {
    ($(#[$meta:meta])* pub enum $name:ident, $remote:ident, $remote_name:literal $body:tt) => {
        $(#[$meta])*
        #[derive(Debug, Clone, PartialEq, Eq, Serialize)]
        #[cfg_attr(not(all(target_arch = "wasm32", feature = "web-catalog-assets")), derive(Deserialize))]
        #[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
        pub enum $name $body

        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        #[derive(Deserialize)]
        #[serde(remote = $remote_name, rename_all = "snake_case", deny_unknown_fields)]
        enum $remote $body

        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
                $remote::deserialize(deserializer)
            }
        }
    };
}
// Browser wire tuples are transient; the native/saved object schema is unchanged.
macro_rules! compact_record_deserialize {
    ($name:ident {$($field:ident: $ty:ty,)*}) => {
        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
                struct RecordVisitor;
                impl<'de> serde::de::Visitor<'de> for RecordVisitor {
                    type Value = $name;
                    fn expecting(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                        f.write_str("complete compact record")
                    }
                    fn visit_seq<A: serde::de::SeqAccess<'de>>(self, mut seq: A) -> Result<Self::Value, A::Error> {
                        use serde::de::Error as _;
                        let result = $name { $($field: seq.next_element::<$ty>()?.ok_or_else(|| A::Error::custom("Missing compact field"))?,)* };
                        if seq.next_element::<serde::de::IgnoredAny>()?.is_some() {
                            return Err(A::Error::custom("Extra compact field"));
                        }
                        Ok(result)
                    }
                }
                deserializer.deserialize_tuple([$(stringify!($field)),*].len(), RecordVisitor)
            }
        }
    };
}
macro_rules! compact_record {
    ($(#[$outer:meta])* pub struct $name:ident { $($(#[$attr:meta])* pub $field:ident: $ty:ty,)* }) => {
        #[derive(Debug, Clone, PartialEq, Eq, Serialize)]
        #[cfg_attr(not(all(target_arch = "wasm32", feature = "web-catalog-assets")), derive(Deserialize))]
        #[serde(deny_unknown_fields)]
        $(#[$outer])*
        pub struct $name { $($(#[$attr])* pub $field: $ty,)* }
        compact_record_deserialize!($name {$($field: $ty,)*});
    };
}
// Request-only records use the same strict visitor, without changing
// their native traits or the response/persistence schemas.
macro_rules! compact_input_record {
    (pub struct $name:ident { $($(#[$attr:meta])* pub $field:ident: $ty:ty,)* }) => {
        #[derive(Debug)]
        #[cfg_attr(not(all(target_arch = "wasm32", feature = "web-catalog-assets")), derive(Deserialize), serde(deny_unknown_fields))]
        pub struct $name { $($(#[$attr])* pub $field: $ty,)* }
        compact_record_deserialize!($name {$($field: $ty,)*});
    };
}
// Native named commands retain their original API and tag. Compact browser
// commands use typed positional payloads, defined by the same declaration.
// The native-only serde field defaults remain on the public object API.
macro_rules! compact_input_enum {
    ($tag:literal, $wire:ident, pub enum $name:ident { $($variant:ident $({ $($(#[$attr:meta])* $field:ident: $ty:ty,)* })?,)* }) => {
        #[derive(Debug)]
        #[cfg_attr(not(all(target_arch = "wasm32", feature = "web-catalog-assets")), derive(Deserialize), serde(tag = $tag, rename_all = "snake_case", deny_unknown_fields))]
        pub enum $name { $($variant $({ $($(#[cfg_attr(not(all(target_arch = "wasm32", feature = "web-catalog-assets")), $attr)])* $field: $ty,)* })?,)* }

        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        #[derive(Deserialize)]
        #[serde(rename_all = "snake_case", deny_unknown_fields)]
        enum $wire { $($variant $((($($ty,)*)))?,)* }

        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        impl<'de> Deserialize<'de> for $name {
            fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
                let compact = $wire::deserialize(d)?;
                Ok(match compact {
                    $($wire::$variant $((($($field,)*)))? => Self::$variant $({$($field,)*})?,)*
                })
            }
        }
    };
}
pub mod campaign;
pub mod collection;
pub mod combat;
mod creature_names;
pub mod exploration;
mod handout_image;
pub mod library;
pub mod maps;
pub mod origin;
pub mod progression;
mod rule_catalog;
pub mod spellcasting;
pub mod subclasses;
pub const MAX_DOCUMENT: usize = 4 * 1024 * 1024;
pub const ABILITIES: [&str; 6] = [
    "Strength",
    "Dexterity",
    "Constitution",
    "Intelligence",
    "Wisdom",
    "Charisma",
];
pub const SKILLS: [(&str, usize); 18] = [
    ("Acrobatics", 1),
    ("Animal Handling", 4),
    ("Arcana", 3),
    ("Athletics", 0),
    ("Deception", 5),
    ("History", 3),
    ("Insight", 4),
    ("Intimidation", 5),
    ("Investigation", 3),
    ("Medicine", 4),
    ("Nature", 3),
    ("Perception", 4),
    ("Performance", 5),
    ("Persuasion", 5),
    ("Religion", 3),
    ("Sleight of Hand", 1),
    ("Stealth", 1),
    ("Survival", 4),
];
pub const DIE_SIDES: [u32; 7] = [4, 6, 8, 10, 12, 20, 100];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Class {
    Barbarian,
    Bard,
    Cleric,
    Druid,
    Fighter,
    Monk,
    Paladin,
    Ranger,
    Rogue,
    Sorcerer,
    Warlock,
    Wizard,
}
impl Class {
    pub fn hit_die(self) -> i16 {
        match self {
            Self::Barbarian => 12,
            Self::Fighter | Self::Paladin | Self::Ranger => 10,
            Self::Bard | Self::Rogue | Self::Cleric | Self::Druid | Self::Monk | Self::Warlock => 8,
            Self::Sorcerer | Self::Wizard => 6,
        }
    }
    pub fn saves(self) -> [usize; 2] {
        match self {
            Self::Barbarian | Self::Fighter => [0, 2],
            Self::Bard => [1, 5],
            Self::Rogue => [1, 3],
            Self::Cleric | Self::Paladin | Self::Warlock => [4, 5],
            Self::Druid | Self::Wizard => [3, 4],
            Self::Monk | Self::Ranger => [0, 1],
            Self::Sorcerer => [2, 5],
        }
    }
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Armor {
    None,
    Leather,
    StuddedLeather,
    Hide,
    ChainShirt,
    ScaleMail,
    Breastplate,
    HalfPlate,
    RingMail,
    ChainMail,
    Splint,
    Plate,
}
impl Armor {
    pub fn ac(self, dex: i16) -> i16 {
        match self {
            Self::None => 10 + dex,
            Self::Leather => 11 + dex,
            Self::StuddedLeather => 12 + dex,
            Self::Hide => 12 + dex.min(2),
            Self::ChainShirt => 13 + dex.min(2),
            Self::ScaleMail | Self::Breastplate => 14 + dex.min(2),
            Self::HalfPlate => 15 + dex.min(2),
            Self::RingMail => 14,
            Self::ChainMail => 16,
            Self::Splint => 17,
            Self::Plate => 18,
        }
    }
}
compact_record! {
pub struct Character {
    pub version: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub biography: Option<Biography>,
    #[serde(default)]
    pub progression: progression::Progression,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub secondary_classes: Vec<progression::ClassLevel>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub subclasses: Vec<subclasses::Subclass>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub feat_decisions: Vec<progression::FeatDecision>,
    #[serde(default)]
    pub origin: Option<origin::Origin>,
    #[serde(default)]
    pub class_training: Vec<usize>,
    #[serde(default)]
    pub combat: combat::Combat,
    #[serde(default)]
    pub spellbook: spellcasting::Spellbook,
    pub name: String,
    pub class: Class,
    pub ancestry: String,
    pub background: String,
    pub scores: [u8; 6],
    pub proficient: [bool; 18],
    pub armor: Armor,
    pub shield: bool,
    pub hp: i16,
    pub inventory: Vec<Item>,
    #[serde(
        default = "first_container_id",
        skip_serializing_if = "is_first_container_id"
    )]
    pub next_container_id: u32,
}
}
compact_record! {
#[derive(Default)]
pub struct Biography {
    pub personality: String,
    pub ideals: String,
    pub bonds: String,
    pub flaws: String,
    pub backstory: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub portrait_png: Option<String>,
}
}
compact_record! {
#[derive(Default)]
pub struct Item {
    pub name: String,
    pub quantity: u16,
    /// Exact hundredths of a pound per unit; None means unknown.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub weight_hundredths: Option<u32>,
    #[serde(default, skip_serializing_if = "false_value")]
    pub requires_attunement: bool,
    #[serde(default, skip_serializing_if = "false_value")]
    pub attuned: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub container_id: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_container: Option<u32>,
    #[serde(default, skip_serializing_if = "false_value")]
    pub stored: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub charges: Option<ItemCharges>,
}
}
compact_record! {
pub struct ItemCharges {
    pub maximum: u16,
    pub remaining: u16,
}
}
#[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
fn first_container_id() -> u32 {
    1
}
fn is_first_container_id(id: &u32) -> bool {
    *id == 1
}
fn false_value(value: &bool) -> bool {
    !*value
}
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
pub struct StoredWeight {
    pub known_weight_hundredths: u64,
    pub unknown_quantity: u32,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct InventorySummary {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stored: Option<StoredWeight>,
    pub known_weight_hundredths: u64,
    pub unknown_quantity: u32,
    pub base_capacity_hundredths: u32,
    pub attuned_count: usize,
    pub attunement_capacity: usize,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Derived {
    pub modifiers: [i16; 6],
    pub saves: [i16; 6],
    pub skills: [i16; 18],
    pub proficiency: i16,
    pub next_level_xp: Option<u32>,
    pub xp_level: u8,
    pub origin: Option<origin::OriginSummary>,
    pub effective_proficient: [bool; 18],
    pub automatic_proficient: [bool; 18],
    pub class_skill_count: usize,
    pub class_skill_options: Vec<usize>,
    pub unclaimed_feat_levels: Vec<u8>,
    pub available_subclasses: Vec<subclasses::Subclass>,
    pub attacks: Vec<combat::AttackView>,
    pub hit_dice_remaining: u8,
    pub hit_die: i16,
    pub spellcasting: Option<spellcasting::SpellView>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub multiclass_slots: Option<spellcasting::MulticlassSlots>,
    pub max_hp: i16,
    pub ac: i16,
    pub initiative: i16,
    pub passive_perception: i16,
    pub inventory: InventorySummary,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Sheet {
    pub character: Character,
    pub derived: Derived,
}
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    Invalid(&'static str),
    #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
    Invalid(u32),
    Entropy,
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            Self::Invalid(s) => f.write_str(s),
            #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
            Self::Invalid(id) => write!(f, "WL:{id}"),
            Self::Entropy => f.write_str("One or more dice require fresh entropy"),
        }
    }
}
impl std::error::Error for Error {}
pub fn modifier(score: u8) -> i16 {
    (i16::from(score) - 10).div_euclid(2)
}
fn notes_ok(notes: &str, max: usize) -> bool {
    notes.len() <= max
        && !notes
            .chars()
            .any(|c| c.is_control() && !matches!(c, '\n' | '\r' | '\t'))
}
fn text_ok(s: &str, max: usize) -> bool {
    !s.trim().is_empty() && s.chars().count() <= max && !s.chars().any(char::is_control)
}
impl Character {
    pub fn new(
        name: String,
        class: Class,
        ancestry: String,
        background: String,
        scores: [u8; 6],
    ) -> Result<Self, Error> {
        let mut value = Self {
            version: 1,
            biography: None,
            progression: progression::Progression::default(),
            secondary_classes: Vec::new(),
            subclasses: Vec::new(),
            feat_decisions: Vec::new(),
            origin: None,
            class_training: Vec::new(),
            combat: combat::Combat::default(),
            spellbook: spellcasting::Spellbook::default(),
            name,
            class,
            ancestry,
            background,
            scores,
            proficient: [false; 18],
            armor: Armor::None,
            shield: false,
            hp: 0,
            inventory: Vec::new(),
            next_container_id: 1,
        };
        value.hp = value.derived().max_hp;
        value.validate()?;
        Ok(value)
    }
    pub fn primary_level(&self) -> u8 {
        self.progression.level.saturating_sub(
            self.secondary_classes
                .iter()
                .fold(0u8, |sum, a| sum.saturating_add(a.level)),
        )
    }
    pub fn class_level(&self, class: Class) -> u8 {
        if class == self.class {
            self.primary_level()
        } else {
            self.secondary_classes
                .iter()
                .find(|a| a.class == class)
                .map_or(0, |a| a.level)
        }
    }
    pub fn mixed_hit_dice(&self) -> bool {
        self.secondary_classes
            .iter()
            .any(|a| a.class.hit_die() != self.class.hit_die())
    }
    pub fn secondary_spellcasting(&self) -> bool {
        self.secondary_classes.iter().any(|a| {
            !matches!(
                a.class,
                Class::Barbarian | Class::Fighter | Class::Monk | Class::Rogue
            )
        })
    }
    fn class_max_hp(&self, con: i16) -> i16 {
        let primary = progression::Progression {
            level: self.primary_level(),
            experience: self.progression.experience,
        };
        primary.max_hp(self.class, con)
            + self.secondary_classes.iter().fold(0i16, |sum, a| {
                sum.saturating_add(i16::from(a.level) * (a.class.hit_die() / 2 + 1 + con).max(1))
            })
    }
    fn attunement_capacity(&self, rogue_level: u8) -> usize {
        if rogue_level >= 13 && self.subclasses.contains(&subclasses::Subclass::Thief) {
            4
        } else {
            3
        }
    }
    fn container(&self, id: u32) -> Option<&Item> {
        self.inventory
            .iter()
            .find(|item| item.container_id == Some(id))
    }
    // Bounded even when called on an untrusted character before validation.
    fn stored_item<'a>(&'a self, mut item: &'a Item) -> bool {
        for _ in 0..=20 {
            if let Some(parent) = item.parent_container {
                let Some(container) = self.container(parent) else {
                    return false;
                };
                item = container;
            } else {
                return item.stored;
            }
        }
        false
    }
    fn validate_containers(&self) -> Result<(), Error> {
        let mut ids = std::collections::BTreeSet::new();
        for item in &self.inventory {
            if let Some(id) = item.container_id
                && (id == 0
                    || id >= self.next_container_id
                    || item.quantity != 1
                    || !ids.insert(id)
                    || ids.len() > 20)
            {
                return Err(invalid!("Invalid or duplicate inventory container"));
            }
            if item.stored && (item.container_id.is_none() || item.parent_container.is_some()) {
                return Err(invalid!("Only a root container may be stored"));
            }
        }
        for item in &self.inventory {
            let mut parent = item.parent_container;
            for _ in 0..20 {
                if let Some(id) = parent {
                    parent = self
                        .container(id)
                        .ok_or(invalid!("Unknown containing item"))?
                        .parent_container;
                } else {
                    break;
                }
            }
            if parent.is_some() {
                return Err(invalid!("Inventory container cycle or depth exceeded"));
            }
        }
        if self.next_container_id == 0 {
            return Err(invalid!("Invalid inventory container counter"));
        }
        Ok(())
    }
    fn prepare_container_item(&mut self, mut item: Item, old: Option<u32>) -> Result<Item, Error> {
        match (old, item.container_id) {
            (_, None) => {}
            (None, Some(0)) => {
                item.container_id = Some(self.next_container_id);
                self.next_container_id = self
                    .next_container_id
                    .checked_add(1)
                    .ok_or(invalid!("Inventory container ID space exhausted"))?;
            }
            (Some(old), Some(id)) if old == id => {}
            _ => {
                return Err(invalid!(
                    "Container IDs cannot be assigned or changed manually"
                ));
            }
        }
        Ok(item)
    }
    fn inventory_summary(&self) -> InventorySummary {
        let mut carried = StoredWeight::default();
        let mut stored: Option<StoredWeight> = None;
        let mut attuned = 0;
        for item in &self.inventory {
            let totals = if self.stored_item(item) {
                stored.get_or_insert_with(StoredWeight::default)
            } else {
                &mut carried
            };
            match item.weight_hundredths {
                Some(weight) => {
                    totals.known_weight_hundredths += u64::from(weight) * u64::from(item.quantity)
                }
                None => totals.unknown_quantity += u32::from(item.quantity),
            }
            attuned += usize::from(item.attuned);
        }
        InventorySummary {
            stored,
            known_weight_hundredths: carried.known_weight_hundredths,
            unknown_quantity: carried.unknown_quantity,
            base_capacity_hundredths: u32::from(self.scores[0]) * 1500,
            attuned_count: attuned,
            attunement_capacity: self.attunement_capacity(self.class_level(Class::Rogue)),
        }
    }
    fn validate_attunement(&self, rogue_level: u8) -> Result<(), Error> {
        if self.inventory.iter().filter(|i| i.attuned).count()
            > self.attunement_capacity(rogue_level)
        {
            return Err(invalid!("Too many attuned items; unattune an item first",));
        }
        for (index, item) in self.inventory.iter().enumerate() {
            if item.attuned
                && (!item.requires_attunement
                    || item.quantity != 1
                    || self.inventory[..index]
                        .iter()
                        .any(|old| old.attuned && old.name.eq_ignore_ascii_case(&item.name)))
            {
                return Err(invalid!(
                    "Attune only one unit of an eligible item, with no duplicate named item",
                ));
            }
        }
        Ok(())
    }
    pub fn derived(&self) -> Derived {
        let modifiers = self.scores.map(modifier);
        let mut saves = modifiers;
        let proficiency = self.progression.proficiency();
        for index in self.class.saves() {
            saves[index] += proficiency;
        }
        for (index, save) in saves.iter_mut().enumerate() {
            *save += self
                .combat
                .modifier_bonus(combat::ModifierTarget::SavingThrow, Some(index));
        }
        let automatic_proficient = std::array::from_fn(|i| {
            self.class_training.contains(&i)
                || self
                    .origin
                    .as_ref()
                    .is_some_and(|o| o.background.skills().contains(&i))
                || progression::skilled_skill(&self.feat_decisions, i)
        });
        let effective_proficient =
            std::array::from_fn(|i| self.proficient[i] || automatic_proficient[i]);
        let (class_skill_count, choices) = origin::class_skill_options(self.class);
        let class_skill_options = choices
            .iter()
            .copied()
            .filter(|i| {
                !self
                    .origin
                    .as_ref()
                    .is_some_and(|o| o.background.skills().contains(i))
            })
            .collect();
        let skills = std::array::from_fn(|i| {
            modifiers[SKILLS[i].1]
                + if effective_proficient[i] {
                    proficiency
                } else {
                    0
                }
                + self
                    .combat
                    .modifier_bonus(combat::ModifierTarget::Skill, Some(i))
        });
        Derived {
            modifiers,
            saves,
            skills,
            proficiency,
            max_hp: self.class_max_hp(modifiers[2])
                + if self
                    .origin
                    .as_ref()
                    .is_some_and(|o| o.species == origin::Species::Dwarf)
                {
                    i16::from(self.progression.level)
                } else {
                    0
                },
            next_level_xp: self.progression.xp_next(),
            xp_level: self.progression.xp_level(),
            origin: self.origin.as_ref().map(origin::Origin::summary),
            effective_proficient,
            automatic_proficient,
            class_skill_count,
            class_skill_options,
            unclaimed_feat_levels: (1..=self.primary_level())
                .filter(|&level| {
                    progression::feat_slot(self.class, level)
                        && !self.feat_decisions.iter().any(|d| d.level == level)
                })
                .collect(),
            available_subclasses: subclasses::available(self),
            attacks: self
                .combat
                .attacks
                .iter()
                .filter_map(|a| a.view(self).ok())
                .collect(),
            hit_dice_remaining: self
                .progression
                .level
                .saturating_sub(self.combat.hit_dice_spent),
            hit_die: self.class.hit_die(),
            spellcasting: spellcasting::view(self),
            multiclass_slots: spellcasting::multiclass_slots(self),
            ac: self.armor.ac(modifiers[1])
                + self
                    .combat
                    .modifier_bonus(combat::ModifierTarget::ArmorClass, None)
                + if self.shield { 2 } else { 0 },
            initiative: modifiers[1]
                + self
                    .combat
                    .modifier_bonus(combat::ModifierTarget::Initiative, None)
                + if self
                    .origin
                    .as_ref()
                    .is_some_and(|o| o.background == origin::Background::Criminal)
                    || progression::has_alert(&self.feat_decisions)
                {
                    proficiency
                } else {
                    0
                },
            passive_perception: 10 + skills[11],
            inventory: self.inventory_summary(),
        }
    }
    pub fn validate(&self) -> Result<(), Error> {
        if let Some(b) = &self.biography
            && (!notes_ok(&b.personality, 500)
                || !notes_ok(&b.ideals, 500)
                || !notes_ok(&b.bonds, 500)
                || !notes_ok(&b.flaws, 500)
                || !notes_ok(&b.backstory, 4000)
                || b.portrait_png
                    .as_ref()
                    .is_some_and(|png| !handout_image::valid_png(png)))
        {
            return Err(invalid!("Invalid character biography"));
        }
        self.progression.validate()?;
        progression::validate_allocation(self)?;
        subclasses::validate(self)?;
        progression::validate_decisions(self.class, self.primary_level(), &self.feat_decisions)?;
        self.combat.validate(self)?;
        spellcasting::validate(self)?;
        origin::validate_training(self.class, self.origin.as_ref(), &self.class_training)?;
        progression::validate_feat_context(self)?;
        if let Some(origin) = &self.origin {
            origin.validate()?;
            if self.ancestry != origin.species.label()
                || self.background != origin.background.label()
            {
                return Err(invalid!(
                    "Clear or reapply the guided origin before changing its labels",
                ));
            }
        }
        if self.version != 1 {
            return Err(invalid!("Unsupported character version"));
        }
        if !text_ok(&self.name, 80)
            || !text_ok(&self.ancestry, 80)
            || !text_ok(&self.background, 80)
        {
            return Err(invalid!(
                "Name, ancestry and background must contain 1–80 printable characters",
            ));
        }
        if self.scores.iter().any(|&s| !(3..=20).contains(&s)) {
            return Err(invalid!("Ability scores must be 3–20"));
        }
        if self.hp < 0 || self.hp > self.derived().max_hp {
            return Err(invalid!("HP outside valid range"));
        }
        if self.inventory.len() > 100
            || self.inventory.iter().any(|i| {
                !text_ok(&i.name, 80)
                    || !(1..=999).contains(&i.quantity)
                    || i.weight_hundredths.is_some_and(|w| w > 10_000_000)
            })
        {
            return Err(invalid!("Invalid inventory item or quantity"));
        }
        if self.inventory.iter().any(|i| {
            i.charges.as_ref().is_some_and(|charges| {
                charges.maximum == 0
                    || charges.maximum > 999
                    || charges.remaining > charges.maximum
                    || i.quantity != 1
            })
        }) {
            return Err(invalid!("Invalid individual item charges"));
        }
        self.validate_containers()?;
        self.validate_attunement(self.class_level(Class::Rogue))?;
        Ok(())
    }
    pub fn sheet(self) -> Result<Sheet, Error> {
        self.validate()?;
        let derived = self.derived();
        Ok(Sheet {
            character: self,
            derived,
        })
    }
    pub fn apply_origin(&mut self, origin: origin::Origin) -> Result<(), Error> {
        let mut scores = origin.validate()?;
        progression::add_decision_bonuses(&mut scores, &self.feat_decisions)?;
        let mut next = self.clone();
        next.ancestry = origin.species.label().into();
        next.background = origin.background.label().into();
        next.scores = scores;
        next.origin = Some(origin);
        next.hp = next.hp.min(next.derived().max_hp);
        next.validate()?;
        *self = next;
        Ok(())
    }
    pub fn set_progression(&mut self, progression: progression::Progression) -> Result<(), Error> {
        progression.validate()?;
        if !self.secondary_classes.is_empty() && progression.level != self.progression.level {
            return Err(invalid!(
                "Adjust multiclass levels together using the allocation form",
            ));
        }
        let primary = progression
            .level
            .saturating_sub(self.progression.level - self.primary_level());
        progression::validate_decisions(self.class, primary, &self.feat_decisions)?;
        if primary < 3
            && self
                .subclasses
                .iter()
                .any(|s| s.definition().class == self.class)
        {
            return Err(invalid!(
                "Remove subclass before lowering its class below level 3",
            ));
        }
        self.validate_attunement(if self.class == Class::Rogue {
            primary
        } else {
            self.class_level(Class::Rogue)
        })?;
        self.combat
            .reconcile_fighter_resources(if self.class == Class::Fighter {
                primary
            } else {
                self.class_level(Class::Fighter)
            })?;
        self.progression = progression;
        spellcasting::reconcile(self, self.class);
        self.combat.hit_dice_spent = self.combat.hit_dice_spent.min(progression.level);
        self.hp = self.hp.min(self.derived().max_hp);
        Ok(())
    }
    pub fn change_hp(&mut self, delta: i16) {
        self.hp = self
            .hp
            .saturating_add(delta)
            .clamp(0, self.derived().max_hp);
        if self.hp > 0 {
            self.combat.reset_death();
        } else {
            self.spellbook.concentration = None;
        }
    }
    pub fn update(
        &mut self,
        name: String,
        class: Class,
        ancestry: String,
        background: String,
        scores: [u8; 6],
    ) -> Result<(), Error> {
        let mut next = self.clone();
        next.name = name;
        if next.class != class {
            if !next.secondary_classes.is_empty() {
                return Err(invalid!(
                    "Clear multiclass allocation before changing the starting class",
                ));
            }
            next.class_training.clear();
        }
        next.class = class;
        next.combat
            .reconcile_fighter_resources(next.class_level(Class::Fighter))?;
        spellcasting::reconcile(&mut next, self.class);
        next.ancestry = ancestry;
        next.background = background;
        next.scores = scores;
        next.hp = next.hp.min(next.derived().max_hp);
        next.validate()?;
        *self = next;
        Ok(())
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RollMode {
    Normal,
    Advantage,
    Disadvantage,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Roll {
    pub dice: Vec<u32>,
    pub total: i64,
}
pub(crate) fn dice_samples(
    sides: u32,
    count: u8,
    bonus: i16,
    mode: &RollMode,
) -> Result<usize, Error> {
    if !DIE_SIDES.contains(&sides) || !(1..=20).contains(&count) || !(-100..=100).contains(&bonus) {
        return Err(invalid!("Invalid dice expression"));
    }
    Ok(match mode {
        RollMode::Normal => usize::from(count),
        _ if sides == 20 && count == 1 => 2,
        _ => return Err(invalid!("Advantage/disadvantage requires one d20")),
    })
}
pub fn roll(
    sides: u32,
    count: u8,
    bonus: i16,
    mode: RollMode,
    entropy: &[u32],
) -> Result<Roll, Error> {
    let needed = dice_samples(sides, count, bonus, &mode)?;
    if entropy.len() != needed {
        return Err(invalid!("Wrong number of entropy samples"));
    }
    let limit = (1u64 << 32) / u64::from(sides) * u64::from(sides);
    let dice = entropy
        .iter()
        .map(|&x| {
            if u64::from(x) < limit {
                Ok(x % sides + 1)
            } else {
                Err(Error::Entropy)
            }
        })
        .collect::<Result<Vec<_>, _>>()?;
    let total = match mode {
        RollMode::Normal => dice.iter().map(|&x| i64::from(x)).sum(),
        RollMode::Advantage => i64::from(dice[0].max(dice[1])),
        RollMode::Disadvantage => i64::from(dice[0].min(dice[1])),
    } + i64::from(bonus);
    Ok(Roll { dice, total })
}

compact_input_enum! { "action", CompactCommand,
pub enum Command {
    DamagePreview {
        damage_type: combat::DamageType,
        amount: u16,
        resistant: bool,
        vulnerable: bool,
        immune: bool,
    },
    PlayerJournal {
        collection: collection::Collection,
        campaign: u32,
        session: u32,
        character: u32,
    },
    PlayerHandout {
        collection: collection::Collection,
        campaign: u32,
        session: u32,
        id: u32,
        preview: bool,
    },
    PlayerMap {
        collection: collection::Collection,
        campaign: u32,
        map: u32,
    },
    PlayerSnapshot {
        collection: collection::Collection,
        campaign: u32,
        character_id: u32,
    },
    HomebrewExport {
        collection: collection::Collection,
    },
    Travel {
        journey: exploration::Journey,
    },
    RuleCatalog,
    SpellCatalog,
    Spellbook {
        character: Character,
        change: spellcasting::Change,
    },
    WeaponCatalog,
    Combat {
        character: Character,
        change: combat::Change,
    },
    AttackRoll {
        character: Character,
        index: usize,
        mode: RollMode,
        entropy: Vec<u32>,
    },
    DamageRoll {
        character: Character,
        index: usize,
        critical: bool,
        entropy: Vec<u32>,
    },
    ClassTraining {
        character: Character,
        skills: Vec<usize>,
    },
    Origin {
        character: Character,
        origin: origin::Origin,
    },
    ClearOrigin {
        character: Character,
    },
    Progression {
        character: Character,
        progression: progression::Progression,
    },
    SubclassCatalog,
    Subclass {
        character: Character,
        change: subclasses::Change,
    },
    Multiclass {
        character: Character,
        progression: progression::Progression,
        secondary: Vec<progression::ClassLevel>,
    },
    Advancement {
        character: Character,
        change: progression::AdvancementChange,
    },
    EncounterBudget {
        levels: Vec<u8>,
        xp: Vec<Option<u32>>,
    },
    AbilityBudget {
        mode: progression::AbilityMode,
        scores: [u8; 6],
    },
    Collection {
        collection: collection::Collection,
        change: collection::Change,
    },
    Create {
        name: String,
        class: Class,
        ancestry: String,
        background: String,
        scores: [u8; 6],
    },
    Update {
        character: Character,
        name: String,
        class: Class,
        ancestry: String,
        background: String,
        scores: [u8; 6],
    },
    Inspect {
        character: Character,
    },
    Hp {
        character: Character,
        delta: i16,
    },
    Equipment {
        character: Character,
        armor: Armor,
        shield: bool,
    },
    Skill {
        character: Character,
        index: usize,
        enabled: bool,
    },
    AddItem {
        character: Character,
        item: Item,
    },
    EditItem {
        character: Character,
        index: usize,
        item: Item,
    },
    RemoveItem {
        character: Character,
        index: usize,
    },
    Roll {
        sides: u32,
        count: u8,
        bonus: i16,
        mode: RollMode,
        entropy: Vec<u32>,
    },
}
}
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Response {
    DamagePreview {
        preview: combat::DamagePreview,
    },
    PlayerJournal {
        journal: campaign::PlayerJournal,
    },
    PlayerHandout {
        handout: campaign::PlayerHandout,
    },
    PlayerMap {
        map: maps::PlayerMap,
    },
    PlayerSnapshot {
        snapshot: collection::PlayerSnapshot,
    },
    HomebrewBundle {
        bundle: library::HomebrewBundle,
    },
    Travel {
        plan: exploration::Plan,
    },
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    SubclassCatalog {
        subclasses: &'static [subclasses::Definition],
    },
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    RuleCatalog {
        rules: &'static [library::Rule],
    },
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    SpellCatalog {
        spells: &'static [spellcasting::SpellDef],
    },
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    WeaponCatalog {
        weapons: &'static [combat::WeaponDef],
    },
    EncounterBudget {
        budget: campaign::EncounterBudget,
    },
    Budget {
        budget: progression::Budget,
    },
    Collection {
        view: collection::CollectionView,
    },
    Sheet {
        sheet: Sheet,
    },
    Roll {
        roll: Roll,
    },
    Error {
        error: String,
    },
}
fn sheet(c: Character) -> Result<Response, Error> {
    Ok(Response::Sheet { sheet: c.sheet()? })
}
pub fn execute(command: Command) -> Result<Response, Error> {
    match command {
        Command::DamagePreview {
            damage_type,
            amount,
            resistant,
            vulnerable,
            immune,
        } => Ok(Response::DamagePreview {
            preview: combat::damage_preview(damage_type, amount, resistant, vulnerable, immune)?,
        }),
        Command::PlayerJournal {
            collection,
            campaign,
            session,
            character,
        } => Ok(Response::PlayerJournal {
            journal: collection.player_journal(campaign, session, character)?,
        }),
        Command::PlayerHandout {
            collection,
            campaign,
            session,
            id,
            preview,
        } => Ok(Response::PlayerHandout {
            handout: collection.player_handout(campaign, session, id, preview)?,
        }),
        Command::PlayerMap {
            collection,
            campaign,
            map,
        } => Ok(Response::PlayerMap {
            map: collection.player_map(campaign, map)?,
        }),
        Command::PlayerSnapshot {
            collection,
            campaign,
            character_id,
        } => Ok(Response::PlayerSnapshot {
            snapshot: collection.player_snapshot(campaign, character_id)?,
        }),
        Command::HomebrewExport { collection } => {
            collection.validate()?;
            Ok(Response::HomebrewBundle {
                bundle: collection.library.export_homebrew()?,
            })
        }
        Command::Travel { journey } => Ok(Response::Travel {
            plan: exploration::plan(journey)?,
        }),
        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        Command::SubclassCatalog
        | Command::RuleCatalog
        | Command::SpellCatalog
        | Command::WeaponCatalog => Err(invalid!("Use the bundled web reference catalog")),
        #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
        Command::SubclassCatalog => Ok(Response::SubclassCatalog {
            subclasses: subclasses::CATALOG,
        }),
        Command::Subclass {
            mut character,
            change,
        } => {
            subclasses::apply(&mut character, change)?;
            sheet(character)
        }
        #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
        Command::RuleCatalog => Ok(Response::RuleCatalog {
            rules: library::RULES,
        }),
        #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
        Command::SpellCatalog => Ok(Response::SpellCatalog {
            spells: spellcasting::SPELLS,
        }),
        Command::Spellbook {
            mut character,
            change,
        } => {
            spellcasting::apply(&mut character, change)?;
            sheet(character)
        }
        #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
        Command::WeaponCatalog => Ok(Response::WeaponCatalog {
            weapons: combat::WEAPONS,
        }),
        Command::Combat {
            mut character,
            change,
        } => {
            combat::apply(&mut character, change)?;
            sheet(character)
        }
        Command::AttackRoll {
            character,
            index,
            mode,
            entropy,
        } => Ok(Response::Roll {
            roll: combat::attack_roll(&character, index, mode, &entropy)?,
        }),
        Command::DamageRoll {
            character,
            index,
            critical,
            entropy,
        } => Ok(Response::Roll {
            roll: combat::damage_roll(&character, index, critical, &entropy)?,
        }),
        Command::ClassTraining {
            mut character,
            skills,
        } => {
            character.validate()?;
            origin::validate_training(character.class, character.origin.as_ref(), &skills)?;
            character.class_training = skills;
            sheet(character)
        }
        Command::Origin {
            mut character,
            origin,
        } => {
            character.validate()?;
            character.apply_origin(origin)?;
            sheet(character)
        }
        Command::ClearOrigin { mut character } => {
            character.validate()?;
            character.origin = None;
            character.hp = character.hp.min(character.derived().max_hp);
            sheet(character)
        }
        Command::Progression {
            mut character,
            progression,
        } => {
            character.validate()?;
            character.set_progression(progression)?;
            sheet(character)
        }
        Command::Multiclass {
            mut character,
            progression,
            secondary,
        } => {
            progression::allocate(&mut character, progression, secondary)?;
            sheet(character)
        }
        Command::Advancement {
            mut character,
            change,
        } => {
            progression::apply_choice(&mut character, change)?;
            sheet(character)
        }
        Command::EncounterBudget { levels, xp } => Ok(Response::EncounterBudget {
            budget: campaign::encounter_budget(&levels, &xp)?,
        }),
        Command::AbilityBudget { mode, scores } => Ok(Response::Budget {
            budget: progression::ability_budget(mode, scores)?,
        }),
        Command::Collection { collection, change } => Ok(Response::Collection {
            view: collection.apply(change)?,
        }),
        Command::Create {
            name,
            class,
            ancestry,
            background,
            scores,
        } => sheet(Character::new(name, class, ancestry, background, scores)?),
        Command::Update {
            mut character,
            name,
            class,
            ancestry,
            background,
            scores,
        } => {
            character.validate()?;
            character.update(name, class, ancestry, background, scores)?;
            sheet(character)
        }
        Command::Inspect { character } => sheet(character),
        Command::Hp {
            mut character,
            delta,
        } => {
            character.validate()?;
            character.change_hp(delta);
            sheet(character)
        }
        Command::Equipment {
            mut character,
            armor,
            shield,
        } => {
            character.validate()?;
            character.armor = armor;
            character.shield = shield;
            sheet(character)
        }
        Command::Skill {
            mut character,
            index,
            enabled,
        } => {
            character.validate()?;
            *character
                .proficient
                .get_mut(index)
                .ok_or(invalid!("Unknown skill"))? = enabled;
            sheet(character)
        }
        Command::AddItem {
            mut character,
            item,
        } => {
            character.validate()?;
            let item = character.prepare_container_item(item, None)?;
            character.inventory.push(item);
            sheet(character)
        }
        Command::EditItem {
            mut character,
            index,
            item,
        } => {
            character.validate()?;
            let old = character
                .inventory
                .get(index)
                .ok_or(invalid!("Unknown item"))?
                .container_id;
            let item = character.prepare_container_item(item, old)?;
            character.inventory[index] = item;
            sheet(character)
        }
        Command::RemoveItem {
            mut character,
            index,
        } => {
            character.validate()?;
            if index >= character.inventory.len() {
                return Err(invalid!("Unknown item"));
            }
            character.inventory.remove(index);
            sheet(character)
        }
        Command::Roll {
            sides,
            count,
            bonus,
            mode,
            entropy,
        } => Ok(Response::Roll {
            roll: roll(sides, count, bonus, mode, &entropy)?,
        }),
    }
}
pub fn execute_json(input: &[u8]) -> Vec<u8> {
    let result = if input.len() > MAX_DOCUMENT {
        Err(invalid!("Document too large"))
    } else {
        serde_json::from_slice(input)
            .map_err(|_| invalid!("Invalid command or character document"))
            .and_then(execute)
    };
    let response = result.unwrap_or_else(|e| Response::Error {
        error: e.to_string(),
    });
    serde_json::to_vec(&response).expect("serializable response")
}
