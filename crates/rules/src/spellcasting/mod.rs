//! Starting-class spellbook and multiclass slot planning for SRD 5.2.1 spellcasting: slots, spell index, casting and concentration.
//! Actual spell effects remain adjudicated at the table.
use crate::{Character, Class, modifier};
use serde::Serialize;
mod catalog;
pub use catalog::SPELLS;
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SpellDef {
    pub name: &'static str,
    pub level: u8,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub school: &'static str,
    pub concentration: bool,
    pub ritual: bool,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub material: bool,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub classes: &'static [Class],
    #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
    classes_mask: u16,
}
// This bitset is internal to one compiled version, never serialized.
const fn class_mask(classes: &[Class]) -> u16 {
    let mut mask = 0;
    let mut i = 0;
    while i < classes.len() {
        mask |= 1u16 << classes[i] as u8;
        i += 1;
    }
    mask
}
impl SpellDef {
    pub fn supports_class(&self, class: Class) -> bool {
        #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
        let mask = class_mask(self.classes);
        #[cfg(all(target_arch = "wasm32", feature = "web-catalog-assets"))]
        let mask = self.classes_mask;
        mask & (1u16 << class as u8) != 0
    }
}
pub const FULL_SLOTS: [[u8; 9]; 20] = [
    [2, 0, 0, 0, 0, 0, 0, 0, 0],
    [3, 0, 0, 0, 0, 0, 0, 0, 0],
    [4, 2, 0, 0, 0, 0, 0, 0, 0],
    [4, 3, 0, 0, 0, 0, 0, 0, 0],
    [4, 3, 2, 0, 0, 0, 0, 0, 0],
    [4, 3, 3, 0, 0, 0, 0, 0, 0],
    [4, 3, 3, 1, 0, 0, 0, 0, 0],
    [4, 3, 3, 2, 0, 0, 0, 0, 0],
    [4, 3, 3, 3, 1, 0, 0, 0, 0],
    [4, 3, 3, 3, 2, 0, 0, 0, 0],
    [4, 3, 3, 3, 2, 1, 0, 0, 0],
    [4, 3, 3, 3, 2, 1, 0, 0, 0],
    [4, 3, 3, 3, 2, 1, 1, 0, 0],
    [4, 3, 3, 3, 2, 1, 1, 0, 0],
    [4, 3, 3, 3, 2, 1, 1, 1, 0],
    [4, 3, 3, 3, 2, 1, 1, 1, 0],
    [4, 3, 3, 3, 2, 1, 1, 1, 1],
    [4, 3, 3, 3, 3, 1, 1, 1, 1],
    [4, 3, 3, 3, 3, 2, 1, 1, 1],
    [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Casting {
    pub ability: usize,
    pub attack: i16,
    pub dc: i16,
    pub slots: [u8; 9],
    pub pact: bool,
}
fn base_casting(c: &Character) -> Option<Casting> {
    let level = c.primary_level();
    let i = usize::from(level.checked_sub(1)?);
    let (ability, slots, pact) = match c.class {
        Class::Bard | Class::Sorcerer => (5, *FULL_SLOTS.get(i)?, false),
        Class::Cleric | Class::Druid => (4, *FULL_SLOTS.get(i)?, false),
        Class::Wizard => (3, *FULL_SLOTS.get(i)?, false),
        Class::Paladin | Class::Ranger => (
            if c.class == Class::Paladin { 5 } else { 4 },
            *FULL_SLOTS.get(i / 2)?,
            false,
        ),
        Class::Warlock => (5, pact_slots(level), true),
        _ => return None,
    };
    let attack = modifier(c.scores[ability]) + c.progression.proficiency();
    Some(Casting {
        ability,
        attack,
        dc: 8 + attack,
        slots,
        pact,
    })
}

fn pact_slots(level: u8) -> [u8; 9] {
    let mut slots = [0; 9];
    if level > 0 {
        let index = usize::from((level - 1) / 2).min(4);
        slots[index] = if level == 1 {
            1
        } else if level < 11 {
            2
        } else if level < 17 {
            3
        } else {
            4
        };
    }
    slots
}

/// SRD 5.2.1 pp. 25–26: ordinary spell slots and distinct Pact Magic
/// capacities. Secondary class spell selection remains manual.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct MulticlassSlots {
    pub regular: [u8; 9],
    pub pact: [u8; 9],
}
pub fn multiclass_slots(c: &Character) -> Option<MulticlassSlots> {
    if !c.secondary_spellcasting() {
        return None;
    }
    let mut level = 0u8;
    for (class, levels) in std::iter::once((c.class, c.primary_level()))
        .chain(c.secondary_classes.iter().map(|a| (a.class, a.level)))
    {
        level = level.saturating_add(match class {
            Class::Bard | Class::Cleric | Class::Druid | Class::Sorcerer | Class::Wizard => levels,
            Class::Paladin | Class::Ranger => levels.div_ceil(2),
            _ => 0,
        });
    }
    Some(MulticlassSlots {
        regular: level
            .checked_sub(1)
            .and_then(|i| FULL_SLOTS.get(usize::from(i)))
            .copied()
            .unwrap_or([0; 9]),
        pact: pact_slots(c.class_level(Class::Warlock)),
    })
}

pub fn casting(c: &Character) -> Option<Casting> {
    let mut profile = base_casting(c)?;
    if !profile.pact
        && let Some(plan) = multiclass_slots(c)
    {
        profile.slots = plan.regular;
    }
    Some(profile)
}

use crate::Error;
use serde::Deserialize;
const COMMON_PREP: [u8; 20] = [
    4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22,
];
const SORCERER_PREP: [u8; 20] = [
    2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22,
];
const WIZARD_PREP: [u8; 20] = [
    4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25,
];
const HALF_PREP: [u8; 20] = [
    2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15,
];
const WARLOCK_PREP: [u8; 20] = [
    2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15,
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SpellChoice {
    pub name: String,
    pub prepared: bool,
}
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Spellbook {
    pub entries: Vec<SpellChoice>,
    pub spent: [u8; 9],
    pub concentration: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SpellView {
    pub casting: Casting,
    pub remaining: [u8; 9],
    pub prepared: u8,
    pub prepared_limit: u8,
    pub cantrips: u8,
    pub cantrip_limit: u8,
    pub highest_slot: u8,
}
fn lookup(name: &str) -> Result<&'static SpellDef, Error> {
    SPELLS
        .iter()
        .find(|s| s.name == name)
        .ok_or(Error::Invalid("Unknown SRD spell"))
}
fn highest_slot(casting: Casting) -> u8 {
    casting
        .slots
        .iter()
        .rposition(|&n| n > 0)
        .map_or(0, |i| (i + 1) as u8)
}
fn quotas(class: Class, level: u8) -> (u8, u8) {
    let i = usize::from(level.saturating_sub(1).min(19));
    let extra = u8::from(level >= 4) + u8::from(level >= 10);
    match class {
        Class::Bard | Class::Druid => (COMMON_PREP[i], 2 + extra),
        Class::Cleric => (COMMON_PREP[i], 3 + extra),
        Class::Sorcerer => (SORCERER_PREP[i], 4 + extra),
        Class::Wizard => (WIZARD_PREP[i], 3 + extra),
        Class::Paladin | Class::Ranger => (HALF_PREP[i], 0),
        Class::Warlock => (WARLOCK_PREP[i], 2 + extra),
        _ => (0, 0),
    }
}
fn eligible(c: &Character, spell: &SpellDef) -> bool {
    base_casting(c).is_some_and(|profile| {
        spell.supports_class(c.class) && spell.level <= highest_slot(profile)
    })
}
fn counts(c: &Character) -> (u8, u8) {
    let (mut prepared, mut cantrips) = (0u16, 0u16);
    for e in &c.spellbook.entries {
        if let Ok(s) = lookup(&e.name)
            && eligible(c, s)
            && e.prepared
        {
            if s.level == 0 {
                cantrips += 1
            } else {
                prepared += 1
            }
        }
    }
    (prepared.min(255) as u8, cantrips.min(255) as u8)
}
pub fn view(c: &Character) -> Option<SpellView> {
    let casting = casting(c)?;
    let (prepared, cantrips) = counts(c);
    let (prepared_limit, cantrip_limit) = quotas(c.class, c.primary_level());
    Some(SpellView {
        casting,
        remaining: std::array::from_fn(|i| casting.slots[i].saturating_sub(c.spellbook.spent[i])),
        prepared,
        cantrips,
        prepared_limit,
        cantrip_limit,
        highest_slot: highest_slot(base_casting(c)?),
    })
}
pub fn validate(c: &Character) -> Result<(), Error> {
    let b = &c.spellbook;
    if b.entries.len() > SPELLS.len() {
        return Err(Error::Invalid("Spellbook is too large"));
    }
    let mut names = std::collections::BTreeSet::new();
    for e in &b.entries {
        lookup(&e.name)?;
        if !names.insert(&e.name) {
            return Err(Error::Invalid("Duplicate spellbook entry"));
        }
    }
    let slots = casting(c).map_or([0; 9], |s| s.slots);
    if b.spent.iter().zip(slots).any(|(&spent, max)| spent > max) {
        return Err(Error::Invalid("Spell slots spent exceed capacity"));
    }
    if let Some(name) = &b.concentration {
        let spell = lookup(name)?;
        if c.hp == 0 || !spell.concentration || !eligible(c, spell) || !names.contains(name) {
            return Err(Error::Invalid("Invalid concentration spell"));
        }
    }
    Ok(())
}
/// Preserve known entries across manual class/level edits. Spent slots are
/// clamped; changing class resets resource usage. Pact slots migrate by count.
pub fn reconcile(c: &mut Character, old_class: Class) {
    let profile = casting(c);
    if old_class != c.class {
        c.spellbook.spent = [0; 9];
        c.spellbook.concentration = None;
    } else if let Some(p) = profile {
        if p.pact {
            let count = c
                .spellbook
                .spent
                .iter()
                .copied()
                .fold(0u8, u8::saturating_add);
            c.spellbook.spent = [0; 9];
            let index = usize::from(highest_slot(p) - 1);
            c.spellbook.spent[index] = count.min(p.slots[index]);
        } else {
            for (i, spent) in c.spellbook.spent.iter_mut().enumerate() {
                *spent = (*spent).min(p.slots[i]);
            }
        }
    } else {
        c.spellbook.spent = [0; 9];
    }
    if c.spellbook
        .concentration
        .as_ref()
        .is_some_and(|name| !lookup(name).is_ok_and(|s| eligible(c, s)))
    {
        c.spellbook.concentration = None;
    }
}
pub fn rest(c: &mut Character, long: bool) {
    c.combat.refresh_resources(long);
    if long || casting(c).is_some_and(|p| p.pact) {
        c.spellbook.spent = [0; 9];
    }
}
#[derive(Debug, Deserialize)]
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    Add {
        name: String,
    },
    Remove {
        name: String,
    },
    Prepare {
        name: String,
        prepared: bool,
    },
    SetPrepared {
        names: Vec<String>,
    },
    Cast {
        name: String,
        slot: u8,
        ritual: bool,
        replace_concentration: bool,
    },
    EndConcentration,
    FinishShortRest,
}
fn entry_index(c: &Character, name: &str) -> Result<usize, Error> {
    c.spellbook
        .entries
        .iter()
        .position(|e| e.name == name)
        .ok_or(Error::Invalid("Spell is not in the ledger"))
}
pub fn apply(c: &mut Character, change: Change) -> Result<(), Error> {
    c.validate()?;
    let mut next = c.clone();
    match change {
        Change::Add { name } => {
            let s = lookup(&name)?;
            if !eligible(&next, s) {
                return Err(Error::Invalid(
                    "Spell is not available for this class and level",
                ));
            }
            if next.spellbook.entries.iter().any(|e| e.name == name) {
                return Err(Error::Invalid("Spell is already in the ledger"));
            }
            next.spellbook.entries.push(SpellChoice {
                name,
                prepared: false,
            });
        }
        Change::Remove { name } => {
            let i = entry_index(&next, &name)?;
            next.spellbook.entries.remove(i);
            if next.spellbook.concentration.as_deref() == Some(name.as_str()) {
                next.spellbook.concentration = None;
            }
        }
        Change::Prepare { name, prepared } => {
            let i = entry_index(&next, &name)?;
            let s = lookup(&name)?;
            if prepared && !eligible(&next, s) {
                return Err(Error::Invalid(
                    "Spell is not available for this class and level",
                ));
            }
            next.spellbook.entries[i].prepared = prepared;
            let (p, k) = counts(&next);
            let (pl, kl) = quotas(next.class, next.primary_level());
            if prepared && (p > pl || k > kl) {
                return Err(Error::Invalid("Prepared spell or cantrip limit exceeded"));
            }
        }
        Change::SetPrepared { names } => {
            for entry in &mut next.spellbook.entries {
                entry.prepared = false;
            }
            for name in names {
                let i = entry_index(&next, &name)?;
                if next.spellbook.entries[i].prepared || !eligible(&next, lookup(&name)?) {
                    return Err(Error::Invalid("Duplicate or unavailable prepared spell"));
                }
                next.spellbook.entries[i].prepared = true;
            }
            let (p, k) = counts(&next);
            let (pl, kl) = quotas(next.class, next.primary_level());
            if p > pl || k > kl {
                return Err(Error::Invalid("Prepared spell or cantrip limit exceeded"));
            }
        }
        Change::Cast {
            name,
            slot,
            ritual,
            replace_concentration,
        } => {
            let i = entry_index(&next, &name)?;
            let s = lookup(&name)?;
            let profile = casting(&next).ok_or(Error::Invalid("Class has no base spellcasting"))?;
            if next.hp == 0 || !eligible(&next, s) {
                return Err(Error::Invalid(
                    "Spell cannot be cast at this class, level or HP",
                ));
            }
            let (p, k) = counts(&next);
            let (pl, kl) = quotas(next.class, next.primary_level());
            if p > pl || k > kl {
                return Err(Error::Invalid(
                    "Adjust prepared spells to the current class limits",
                ));
            }
            if !next.spellbook.entries[i].prepared && !(ritual && next.class == Class::Wizard) {
                return Err(Error::Invalid("Spell is not prepared"));
            }
            if s.concentration && next.spellbook.concentration.is_some() && !replace_concentration {
                return Err(Error::Invalid(
                    "Confirm replacement of the active concentration spell",
                ));
            }
            if ritual {
                if !s.ritual || slot != 0 {
                    return Err(Error::Invalid(
                        "Ritual requires a ritual spell and no spell slot",
                    ));
                }
            } else if s.level == 0 {
                if slot != 0 {
                    return Err(Error::Invalid("Cantrips use no spell slot"));
                }
            } else {
                if !(s.level..=9).contains(&slot) {
                    return Err(Error::Invalid("Choose an eligible spell slot"));
                }
                let index = usize::from(slot - 1);
                if next.spellbook.spent[index] >= profile.slots[index] {
                    return Err(Error::Invalid("No slot remaining at this level"));
                }
                next.spellbook.spent[index] += 1;
            }
            if s.concentration {
                next.spellbook.concentration = Some(name);
            }
        }
        Change::EndConcentration => next.spellbook.concentration = None,
        Change::FinishShortRest => {
            if next.hp == 0 {
                return Err(Error::Invalid("Short rest requires at least 1 HP"));
            }
            rest(&mut next, false);
        }
    }
    next.validate()?;
    *c = next;
    Ok(())
}
