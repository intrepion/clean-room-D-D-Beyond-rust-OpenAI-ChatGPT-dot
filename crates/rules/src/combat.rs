//! Tabletop-only combat tracking and SRD 5.2.1 equipment data.
//! Attack rolls are previews; the GM adjudicates targets, situational modifiers,
//! mastery, resistance, movement, ammunition, and condition effects not automated here.
use crate::{Character, Class, Error, Roll, RollMode, modifier, roll};
use serde::{Deserialize, Serialize};
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Condition {
    Blinded,
    Charmed,
    Deafened,
    Frightened,
    Grappled,
    Incapacitated,
    Invisible,
    Paralyzed,
    Petrified,
    Poisoned,
    Prone,
    Restrained,
    Stunned,
    Unconscious,
}
pub const CONDITIONS: [Condition; 14] = [
    Condition::Blinded,
    Condition::Charmed,
    Condition::Deafened,
    Condition::Frightened,
    Condition::Grappled,
    Condition::Incapacitated,
    Condition::Invisible,
    Condition::Paralyzed,
    Condition::Petrified,
    Condition::Poisoned,
    Condition::Prone,
    Condition::Restrained,
    Condition::Stunned,
    Condition::Unconscious,
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct WeaponDef {
    pub name: &'static str,
    pub count: u8,
    pub sides: u8,
    pub damage_type: &'static str,
    pub martial: bool,
    pub ranged: bool,
    pub finesse: bool,
    pub light: bool,
    pub versatile: u8,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub weight_quarters: u16,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub cost_cp: u32,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub range: Option<[u16; 2]>,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub mastery: &'static str,
}
macro_rules! w {
    ($name:literal,$count:literal,$sides:literal,$kind:literal,$martial:literal,$ranged:literal,$finesse:literal,$light:literal,$versatile:literal,$weight:literal,$cost:literal,$range:expr,$mastery:literal) => {
        WeaponDef {
            name: $name,
            count: $count,
            sides: $sides,
            damage_type: $kind,
            martial: $martial,
            ranged: $ranged,
            finesse: $finesse,
            light: $light,
            versatile: $versatile,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            weight_quarters: $weight,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            cost_cp: $cost,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            range: $range,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            mastery: $mastery,
        }
    };
}
pub static WEAPONS: &[WeaponDef] = &[
    w!(
        "Club",
        1,
        4,
        "Bludgeoning",
        false,
        false,
        false,
        true,
        0,
        8,
        10,
        None,
        "Slow"
    ),
    w!(
        "Dagger",
        1,
        4,
        "Piercing",
        false,
        false,
        true,
        true,
        0,
        4,
        200,
        Some([20, 60]),
        "Nick"
    ),
    w!(
        "Greatclub",
        1,
        8,
        "Bludgeoning",
        false,
        false,
        false,
        false,
        0,
        40,
        20,
        None,
        "Push"
    ),
    w!(
        "Handaxe",
        1,
        6,
        "Slashing",
        false,
        false,
        false,
        true,
        0,
        8,
        500,
        Some([20, 60]),
        "Vex"
    ),
    w!(
        "Javelin",
        1,
        6,
        "Piercing",
        false,
        false,
        false,
        false,
        0,
        8,
        50,
        Some([30, 120]),
        "Slow"
    ),
    w!(
        "Light Hammer",
        1,
        4,
        "Bludgeoning",
        false,
        false,
        false,
        true,
        0,
        8,
        200,
        Some([20, 60]),
        "Nick"
    ),
    w!(
        "Mace",
        1,
        6,
        "Bludgeoning",
        false,
        false,
        false,
        false,
        0,
        16,
        500,
        None,
        "Sap"
    ),
    w!(
        "Quarterstaff",
        1,
        6,
        "Bludgeoning",
        false,
        false,
        false,
        false,
        8,
        16,
        20,
        None,
        "Topple"
    ),
    w!(
        "Sickle", 1, 4, "Slashing", false, false, false, true, 0, 8, 100, None, "Nick"
    ),
    w!(
        "Spear",
        1,
        6,
        "Piercing",
        false,
        false,
        false,
        false,
        8,
        12,
        100,
        Some([20, 60]),
        "Sap"
    ),
    w!(
        "Dart",
        1,
        4,
        "Piercing",
        false,
        true,
        true,
        false,
        0,
        1,
        5,
        Some([20, 60]),
        "Vex"
    ),
    w!(
        "Light Crossbow",
        1,
        8,
        "Piercing",
        false,
        true,
        false,
        false,
        0,
        20,
        2500,
        Some([80, 320]),
        "Slow"
    ),
    w!(
        "Shortbow",
        1,
        6,
        "Piercing",
        false,
        true,
        false,
        false,
        0,
        8,
        2500,
        Some([80, 320]),
        "Vex"
    ),
    w!(
        "Sling",
        1,
        4,
        "Bludgeoning",
        false,
        true,
        false,
        false,
        0,
        0,
        10,
        Some([30, 120]),
        "Slow"
    ),
    w!(
        "Battleaxe",
        1,
        8,
        "Slashing",
        true,
        false,
        false,
        false,
        10,
        16,
        1000,
        None,
        "Topple"
    ),
    w!(
        "Flail",
        1,
        8,
        "Bludgeoning",
        true,
        false,
        false,
        false,
        0,
        8,
        1000,
        None,
        "Sap"
    ),
    w!(
        "Glaive", 1, 10, "Slashing", true, false, false, false, 0, 24, 2000, None, "Graze"
    ),
    w!(
        "Greataxe", 1, 12, "Slashing", true, false, false, false, 0, 28, 3000, None, "Cleave"
    ),
    w!(
        "Greatsword",
        2,
        6,
        "Slashing",
        true,
        false,
        false,
        false,
        0,
        24,
        5000,
        None,
        "Graze"
    ),
    w!(
        "Halberd", 1, 10, "Slashing", true, false, false, false, 0, 24, 2000, None, "Cleave"
    ),
    w!(
        "Lance", 1, 10, "Piercing", true, false, false, false, 0, 24, 1000, None, "Topple"
    ),
    w!(
        "Longsword",
        1,
        8,
        "Slashing",
        true,
        false,
        false,
        false,
        10,
        12,
        1500,
        None,
        "Sap"
    ),
    w!(
        "Maul",
        2,
        6,
        "Bludgeoning",
        true,
        false,
        false,
        false,
        0,
        40,
        1000,
        None,
        "Topple"
    ),
    w!(
        "Morningstar",
        1,
        8,
        "Piercing",
        true,
        false,
        false,
        false,
        0,
        16,
        1500,
        None,
        "Sap"
    ),
    w!(
        "Pike", 1, 10, "Piercing", true, false, false, false, 0, 72, 500, None, "Push"
    ),
    w!(
        "Rapier", 1, 8, "Piercing", true, false, true, false, 0, 8, 2500, None, "Vex"
    ),
    w!(
        "Scimitar", 1, 6, "Slashing", true, false, true, true, 0, 12, 2500, None, "Nick"
    ),
    w!(
        "Shortsword",
        1,
        6,
        "Piercing",
        true,
        false,
        true,
        true,
        0,
        8,
        1000,
        None,
        "Vex"
    ),
    w!(
        "Trident",
        1,
        8,
        "Piercing",
        true,
        false,
        false,
        false,
        10,
        16,
        500,
        Some([20, 60]),
        "Topple"
    ),
    w!(
        "Warhammer",
        1,
        8,
        "Bludgeoning",
        true,
        false,
        false,
        false,
        10,
        20,
        1500,
        None,
        "Push"
    ),
    w!(
        "War Pick", 1, 8, "Piercing", true, false, false, false, 10, 8, 500, None, "Sap"
    ),
    w!(
        "Whip", 1, 4, "Slashing", true, false, true, false, 0, 12, 200, None, "Slow"
    ),
    w!(
        "Blowgun",
        0,
        0,
        "Piercing",
        true,
        true,
        false,
        false,
        0,
        4,
        1000,
        Some([25, 100]),
        "Vex"
    ),
    w!(
        "Hand Crossbow",
        1,
        6,
        "Piercing",
        true,
        true,
        false,
        true,
        0,
        12,
        7500,
        Some([30, 120]),
        "Vex"
    ),
    w!(
        "Heavy Crossbow",
        1,
        10,
        "Piercing",
        true,
        true,
        false,
        false,
        0,
        72,
        5000,
        Some([100, 400]),
        "Push"
    ),
    w!(
        "Longbow",
        1,
        8,
        "Piercing",
        true,
        true,
        false,
        false,
        0,
        8,
        5000,
        Some([150, 600]),
        "Slow"
    ),
    w!(
        "Musket",
        1,
        12,
        "Piercing",
        true,
        true,
        false,
        false,
        0,
        40,
        50000,
        Some([40, 120]),
        "Slow"
    ),
    w!(
        "Pistol",
        1,
        10,
        "Piercing",
        true,
        true,
        false,
        false,
        0,
        12,
        25000,
        Some([30, 90]),
        "Vex"
    ),
];
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Attack {
    pub weapon: usize,
    pub dexterity: bool,
    pub versatile: bool,
    pub training_override: Option<bool>,
    pub magic_bonus: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resource: Option<String>,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AttackView {
    pub weapon: usize,
    pub name: &'static str,
    pub attack_bonus: i16,
    pub count: u8,
    pub sides: u8,
    pub flat: i16,
    pub damage_bonus: i16,
    pub damage_type: &'static str,
    pub trained: bool,
    pub critical_threshold: u8,
}
impl Attack {
    pub fn view(&self, c: &Character) -> Result<AttackView, Error> {
        let w = WEAPONS.get(self.weapon).ok_or(invalid!("Unknown weapon"))?;
        if self.magic_bonus > 3
            || self.versatile && w.versatile == 0
            || !w.finesse && self.dexterity != w.ranged
        {
            return Err(invalid!("Invalid weapon ability, grip or magic bonus",));
        }
        if self
            .resource
            .as_ref()
            .is_some_and(|name| !c.combat.features.iter().any(|r| &r.name == name))
        {
            return Err(invalid!(
                "Unknown linked attack resource; unlink it before removing the resource",
            ));
        }
        let base = modifier(c.scores[usize::from(self.dexterity)]);
        let trained = self.training_override.unwrap_or(
            !w.martial
                || match c.class {
                    Class::Barbarian | Class::Fighter | Class::Paladin | Class::Ranger => true,
                    Class::Monk => w.light,
                    Class::Rogue => w.light || w.finesse,
                    _ => false,
                },
        );
        let bonus = base + i16::from(self.magic_bonus);
        Ok(AttackView {
            weapon: self.weapon,
            name: w.name,
            attack_bonus: bonus
                + c.combat.modifier_bonus(ModifierTarget::WeaponAttack, None)
                + if trained {
                    c.progression.proficiency()
                } else {
                    0
                },
            count: w.count,
            sides: if self.versatile { w.versatile } else { w.sides },
            flat: i16::from(w.count == 0),
            damage_bonus: bonus,
            damage_type: w.damage_type,
            trained,
            critical_threshold: if c
                .subclasses
                .contains(&crate::subclasses::Subclass::Champion)
            {
                if c.class_level(Class::Fighter) >= 15 {
                    18
                } else {
                    19
                }
            } else {
                20
            },
        })
    }
}
/// Shared, small life state for sheets and independent encounter snapshots.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Vitality {
    pub temporary_hp: u16,
    pub successes: u8,
    pub failures: u8,
    pub stable: bool,
    pub dead: bool,
}
impl Vitality {
    pub fn is_default(&self) -> bool {
        *self == Self::default()
    }
    pub fn validate(&self, hp: i16) -> Result<(), Error> {
        if self.temporary_hp > 10000 || self.successes > 2 || self.failures > 3 {
            return Err(invalid!("Combat resources outside valid range"));
        }
        if (self.dead || self.stable || self.successes > 0 || self.failures > 0) && hp != 0
            || self.stable && (self.dead || self.successes != 0 || self.failures != 0)
            || self.dead != (self.failures == 3)
            || self.dead && self.successes != 0
        {
            return Err(invalid!("Inconsistent death save state"));
        }
        Ok(())
    }
    pub fn reset_death(&mut self) {
        self.successes = 0;
        self.failures = 0;
        self.stable = false;
        self.dead = false;
    }
    pub fn die(&mut self) {
        self.successes = 0;
        self.failures = 3;
        self.stable = false;
        self.dead = true;
    }
    fn fail(&mut self, count: u8) {
        self.stable = false;
        self.failures = (self.failures + count).min(3);
        if self.failures == 3 {
            self.die();
        }
    }
    pub(crate) fn damage(
        &mut self,
        hp: &mut i16,
        max: i16,
        amount: u16,
        critical: bool,
        track: bool,
    ) -> Result<(), Error> {
        if amount > 10000 || self.dead {
            return Err(invalid!("Invalid damage or character is dead"));
        }
        let absorbed = amount.min(self.temporary_hp);
        self.temporary_hp -= absorbed;
        let damage = (amount - absorbed) as i16;
        if damage > 0 {
            if *hp == 0 {
                if track {
                    if damage >= max {
                        self.die();
                    } else {
                        self.fail(if critical { 2 } else { 1 });
                    }
                } else {
                    self.reset_death();
                }
            } else {
                let remaining = *hp - damage;
                *hp = remaining.max(0);
                if track && remaining <= -max {
                    self.die();
                }
            }
        }
        Ok(())
    }
    pub(crate) fn heal(&mut self, hp: &mut i16, max: i16, amount: u16) -> Result<(), Error> {
        if amount > 10000 || self.dead {
            return Err(invalid!("Invalid healing or character is dead"));
        }
        *hp = hp.saturating_add(amount as i16).clamp(0, max);
        if *hp > 0 {
            self.reset_death();
        }
        Ok(())
    }
    pub(crate) fn death_save(&mut self, hp: &mut i16, roll: u8) -> Result<(), Error> {
        if *hp != 0 || self.dead || self.stable || !(1..=20).contains(&roll) {
            return Err(invalid!(
                "Death save requires a living unstable character at zero HP and a d20 result",
            ));
        }
        match roll {
            1 => self.fail(2),
            2..=9 => self.fail(1),
            10..=19 => {
                self.successes += 1;
                if self.successes == 3 {
                    self.reset_death();
                    self.stable = true;
                }
            }
            _ => {
                *hp = 1;
                self.reset_death();
            }
        }
        Ok(())
    }
    pub(crate) fn stabilize(&mut self, hp: i16) -> Result<(), Error> {
        if hp != 0 || self.dead {
            return Err(invalid!(
                "Only a living character at zero HP can be stabilized",
            ));
        }
        self.reset_death();
        self.stable = true;
        Ok(())
    }
}
/// SRD 5.2.1 pp. 16–17, one damage component. Apply other adjustments
/// before entering the amount; repeated resistance/vulnerability do not stack.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DamageType {
    Acid,
    Bludgeoning,
    Cold,
    Fire,
    Force,
    Lightning,
    Necrotic,
    Piercing,
    Poison,
    Psychic,
    Radiant,
    Slashing,
    Thunder,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct DamagePreview {
    pub damage_type: DamageType,
    pub original: u16,
    pub amount: u16,
}
pub fn damage_preview(
    damage_type: DamageType,
    amount: u16,
    resistant: bool,
    vulnerable: bool,
    immune: bool,
) -> Result<DamagePreview, Error> {
    if amount > 10000 {
        return Err(invalid!("Damage amount exceeds 10000"));
    }
    let original = amount;
    let amount = if immune {
        0
    } else {
        let half = if resistant { amount / 2 } else { amount };
        if vulnerable { half * 2 } else { half }
    };
    Ok(DamagePreview {
        damage_type,
        original,
        amount,
    })
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Recharge {
    Manual,
    ShortRest,
    ShortRestOne,
    LongRest,
}
/// Guided Fighter charge profiles, SRD 5.2.1 pp. 47–48. Effects and
/// per-turn constraints are still adjudicated by the player and GM.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FighterResource {
    SecondWind,
    ActionSurge,
    Indomitable,
}
impl FighterResource {
    fn profile(self, level: u8) -> Result<(&'static str, u16, Recharge), Error> {
        match self {
            Self::SecondWind if level >= 1 => Ok((
                "Second Wind",
                2 + u16::from(level >= 4) + u16::from(level >= 10),
                Recharge::ShortRestOne,
            )),
            Self::ActionSurge if level >= 2 => Ok((
                "Action Surge",
                1 + u16::from(level >= 17),
                Recharge::ShortRest,
            )),
            Self::Indomitable if level >= 9 => Ok((
                "Indomitable",
                1 + u16::from(level >= 13) + u16::from(level >= 17),
                Recharge::LongRest,
            )),
            _ => Err(invalid!(
                "Remove or unlock the guided Fighter resource before changing class levels",
            )),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FeatureResource {
    pub name: String,
    pub maximum: u16,
    pub remaining: u16,
    pub recharge: Recharge,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub preset: Option<FighterResource>,
}
/// Explicit GM-approved flat modifiers, not automatic spell mechanics.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ModifierTarget {
    ArmorClass,
    Initiative,
    SavingThrow,
    Skill,
    WeaponAttack,
    SpellAttack,
    SpellDc,
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EffectModifier {
    pub source: String,
    pub target: ModifierTarget,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub index: Option<usize>,
    pub bonus: i8,
}
impl EffectModifier {
    fn valid_index(&self) -> bool {
        match self.target {
            ModifierTarget::SavingThrow => self.index.is_some_and(|i| i < 6),
            ModifierTarget::Skill => self.index.is_some_and(|i| i < 18),
            _ => self.index.is_none(),
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Combat {
    pub temporary_hp: u16,
    pub hit_dice_spent: u8,
    pub successes: u8,
    pub failures: u8,
    pub stable: bool,
    pub dead: bool,
    pub exhaustion: u8,
    pub conditions: Vec<Condition>,
    pub coins: [u32; 5],
    pub attacks: Vec<Attack>,
    pub heroic_inspiration: bool,
    pub features: Vec<FeatureResource>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub modifiers: Vec<EffectModifier>,
}
impl Combat {
    pub fn validate(&self, c: &Character) -> Result<(), Error> {
        if self.temporary_hp > 10000
            || self.hit_dice_spent > c.progression.level
            || self.successes > 2
            || self.failures > 3
            || self.exhaustion > 5
            || self.conditions.len() > CONDITIONS.len()
            || self.coins.iter().any(|&x| x > 999999)
            || self.attacks.len() > 30
            || self.features.len() > 24
            || self.modifiers.len() > 12
        {
            return Err(invalid!("Combat resources outside valid range"));
        }
        self.vitality().validate(c.hp)?;
        for (i, feature) in self.features.iter().enumerate() {
            if !crate::text_ok(&feature.name, 80)
                || feature.name.trim() != feature.name
                || !(1..=999).contains(&feature.maximum)
                || feature.remaining > feature.maximum
                || self.features[..i]
                    .iter()
                    .any(|other| other.name.eq_ignore_ascii_case(&feature.name))
            {
                return Err(invalid!("Invalid or duplicate feature resource"));
            }
            if let Some(preset) = feature.preset {
                let (name, maximum, recharge) =
                    preset.profile(c.class_level(crate::Class::Fighter))?;
                if feature.name != name
                    || feature.maximum != maximum
                    || feature.recharge != recharge
                {
                    return Err(invalid!(
                        "Guided Fighter resource does not match its class level",
                    ));
                }
            }
        }
        for (i, effect) in self.modifiers.iter().enumerate() {
            if !crate::text_ok(&effect.source, 80)
                || effect.source.trim() != effect.source
                || effect.bonus == 0
                || !(-10..=10).contains(&effect.bonus)
                || !effect.valid_index()
                || self.modifiers[..i].iter().any(|old| {
                    old.target == effect.target
                        && old.index == effect.index
                        && old.source.eq_ignore_ascii_case(&effect.source)
                })
            {
                return Err(invalid!("Invalid or duplicate temporary modifier"));
            }
        }
        let ac = c.armor.ac(modifier(c.scores[1]))
            + if c.shield { 2 } else { 0 }
            + self.modifier_bonus(ModifierTarget::ArmorClass, None);
        if !(1..=40).contains(&ac) {
            return Err(invalid!("Adjusted armor class must be between 1 and 40"));
        }
        for (i, condition) in self.conditions.iter().enumerate() {
            if self.conditions[..i].contains(condition) {
                return Err(invalid!("Duplicate condition"));
            }
        }
        for a in &self.attacks {
            a.view(c)?;
        }
        Ok(())
    }
    pub(crate) fn modifier_bonus(&self, target: ModifierTarget, index: Option<usize>) -> i16 {
        self.modifiers
            .iter()
            .take(12)
            .filter(|m| m.target == target && m.index == index)
            .map(|m| i16::from(m.bonus))
            .sum()
    }
    /// Validate all guided features before changing any of their budgets.
    pub(crate) fn reconcile_fighter_resources(&mut self, level: u8) -> Result<(), Error> {
        for r in &self.features {
            if let Some(preset) = r.preset {
                preset.profile(level)?;
            }
        }
        for r in &mut self.features {
            if let Some(preset) = r.preset {
                let (_, maximum, _) = preset.profile(level)?;
                let spent = r.maximum.saturating_sub(r.remaining);
                r.remaining = maximum.saturating_sub(spent);
                r.maximum = maximum;
            }
        }
        Ok(())
    }
    pub(crate) fn refresh_resources(&mut self, long: bool) {
        for resource in &mut self.features {
            if resource.recharge == Recharge::ShortRest
                || (long && resource.recharge == Recharge::LongRest)
                || (long && resource.recharge == Recharge::ShortRestOne)
            {
                resource.remaining = resource.maximum;
            } else if resource.recharge == Recharge::ShortRestOne {
                resource.remaining = (resource.remaining + 1).min(resource.maximum);
            }
        }
    }
    fn resource(&mut self, name: &str) -> Result<&mut FeatureResource, Error> {
        self.features
            .iter_mut()
            .find(|r| r.name == name)
            .ok_or(invalid!("Unknown feature resource"))
    }
    fn vitality(&self) -> Vitality {
        Vitality {
            temporary_hp: self.temporary_hp,
            successes: self.successes,
            failures: self.failures,
            stable: self.stable,
            dead: self.dead,
        }
    }
    fn set_vitality(&mut self, v: Vitality) {
        self.temporary_hp = v.temporary_hp;
        self.successes = v.successes;
        self.failures = v.failures;
        self.stable = v.stable;
        self.dead = v.dead;
    }
    pub fn reset_death(&mut self) {
        let mut v = self.vitality();
        v.reset_death();
        self.set_vitality(v);
    }
    pub fn die(&mut self) {
        let mut v = self.vitality();
        v.die();
        self.set_vitality(v);
    }
}

#[derive(Debug, Deserialize)]
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    Damage { amount: u16, critical: bool },
    Heal { amount: u16 },
    TemporaryHp { amount: u16 },
    DeathSave { roll: u8 },
    Stabilize,
    ShortRest { die: u8 },
    ShortRestDice { dice: Vec<u8> },
    GrantInspiration,
    SpendInspiration,
    AddModifier { modifier: EffectModifier },
    RemoveModifier { index: usize },
    AddFeature { resource: FeatureResource },
    AddFighterFeature { preset: FighterResource },
    SpendFeature { name: String },
    RestoreFeature { name: String },
    RemoveFeature { name: String },
    LongRest,
    Condition { condition: Condition, active: bool },
    Exhaustion { level: u8 },
    Coins { coins: [u32; 5] },
    AddAttack { attack: Attack },
    EditAttack { index: usize, attack: Attack },
    SpendAttackResource { index: usize },
    RemoveAttack { index: usize },
}
fn finish_short_rest(next: &mut Character, dice: &[u8]) -> Result<(), Error> {
    if !dice.is_empty() && next.mixed_hit_dice() {
        return Err(invalid!(
            "Track mixed Hit Dice manually; finish a rest with no entered dice",
        ));
    }
    if next.hp == 0
        || dice.len() > usize::from(next.progression.level - next.combat.hit_dice_spent)
        || dice
            .iter()
            .any(|&die| die == 0 || i16::from(die) > next.class.hit_die())
    {
        return Err(invalid!(
            "Short rest requires HP and available valid Hit Dice",
        ));
    }
    for &die in dice {
        next.combat.hit_dice_spent += 1;
        next.change_hp((i16::from(die) + modifier(next.scores[2])).max(1));
    }
    crate::spellcasting::rest(next, false);
    Ok(())
}
pub fn apply(c: &mut Character, change: Change) -> Result<(), Error> {
    c.validate()?;
    let mut next = c.clone();
    let max = next.derived().max_hp;
    match change {
        Change::Damage { amount, critical } => {
            let mut v = next.combat.vitality();
            v.damage(&mut next.hp, max, amount, critical, true)?;
            next.combat.set_vitality(v);
        }
        Change::Heal { amount } => {
            let mut v = next.combat.vitality();
            v.heal(&mut next.hp, max, amount)?;
            next.combat.set_vitality(v);
        }
        Change::TemporaryHp { amount } => {
            next.combat.temporary_hp = amount;
        }
        Change::DeathSave { roll } => {
            let mut v = next.combat.vitality();
            v.death_save(&mut next.hp, roll)?;
            next.combat.set_vitality(v);
        }
        Change::Stabilize => {
            let mut v = next.combat.vitality();
            v.stabilize(next.hp)?;
            next.combat.set_vitality(v);
        }
        Change::ShortRest { die } => finish_short_rest(&mut next, &[die])?,
        Change::ShortRestDice { dice } => finish_short_rest(&mut next, &dice)?,
        Change::GrantInspiration => {
            if next.combat.heroic_inspiration {
                return Err(invalid!("Heroic Inspiration cannot stack"));
            }
            next.combat.heroic_inspiration = true;
        }
        Change::SpendInspiration => {
            if !next.combat.heroic_inspiration {
                return Err(invalid!("No Heroic Inspiration to spend"));
            }
            next.combat.heroic_inspiration = false;
        }
        Change::AddModifier { modifier } => next.combat.modifiers.push(modifier),
        Change::RemoveModifier { index } => {
            if index >= next.combat.modifiers.len() {
                return Err(invalid!("Unknown temporary modifier"));
            }
            next.combat.modifiers.remove(index);
        }
        Change::AddFeature { resource } => next.combat.features.push(resource),
        Change::AddFighterFeature { preset } => {
            let (name, maximum, recharge) =
                preset.profile(next.class_level(crate::Class::Fighter))?;
            next.combat.features.push(FeatureResource {
                name: name.into(),
                maximum,
                remaining: maximum,
                recharge,
                preset: Some(preset),
            });
        }
        Change::SpendFeature { name } => {
            let resource = next.combat.resource(&name)?;
            resource.remaining = resource
                .remaining
                .checked_sub(1)
                .ok_or(invalid!("No uses remaining"))?;
        }
        Change::RestoreFeature { name } => {
            let resource = next.combat.resource(&name)?;
            resource.remaining += 1;
        }
        Change::RemoveFeature { name } => {
            let index = next
                .combat
                .features
                .iter()
                .position(|r| r.name == name)
                .ok_or(invalid!("Unknown feature resource"))?;
            next.combat.features.remove(index);
        }
        Change::LongRest => {
            if next.hp == 0 {
                return Err(invalid!("Long rest requires at least 1 HP"));
            }
            next.hp = max;
            next.combat.hit_dice_spent = 0;
            next.combat.temporary_hp = 0;
            next.combat.exhaustion = next.combat.exhaustion.saturating_sub(1);
            next.combat.reset_death();
            crate::spellcasting::rest(&mut next, true);
            if next
                .origin
                .as_ref()
                .is_some_and(|o| o.species == crate::origin::Species::Human)
            {
                next.combat.heroic_inspiration = true;
            }
        }
        Change::Condition { condition, active } => {
            if active {
                if !next.combat.conditions.contains(&condition) {
                    next.combat.conditions.push(condition);
                }
            } else {
                next.combat.conditions.retain(|x| *x != condition);
            }
        }
        Change::Exhaustion { level } => next.combat.exhaustion = level,
        Change::Coins { coins } => next.combat.coins = coins,
        Change::AddAttack { attack } => {
            attack.view(&next)?;
            next.combat.attacks.push(attack);
        }
        Change::EditAttack { index, attack } => {
            attack.view(&next)?;
            *next
                .combat
                .attacks
                .get_mut(index)
                .ok_or(invalid!("Unknown attack"))? = attack;
        }
        Change::SpendAttackResource { index } => {
            let name = next
                .combat
                .attacks
                .get(index)
                .ok_or(invalid!("Unknown attack"))?
                .resource
                .clone()
                .ok_or(invalid!("This attack has no linked resource"))?;
            let resource = next.combat.resource(&name)?;
            resource.remaining = resource
                .remaining
                .checked_sub(1)
                .ok_or(invalid!("No uses remaining"))?;
        }
        Change::RemoveAttack { index } => {
            if index >= next.combat.attacks.len() {
                return Err(invalid!("Unknown attack"));
            }
            next.combat.attacks.remove(index);
        }
    }
    if next.hp == 0 {
        next.spellbook.concentration = None;
    }
    next.validate()?;
    *c = next;
    Ok(())
}
pub fn attack_roll(
    c: &Character,
    index: usize,
    mode: RollMode,
    entropy: &[u32],
) -> Result<Roll, Error> {
    c.validate()?;
    let view = c
        .combat
        .attacks
        .get(index)
        .ok_or(invalid!("Unknown attack"))?
        .view(c)?;
    roll(20, 1, view.attack_bonus, mode, entropy)
}
pub fn damage_roll(
    c: &Character,
    index: usize,
    critical: bool,
    entropy: &[u32],
) -> Result<Roll, Error> {
    c.validate()?;
    let view = c
        .combat
        .attacks
        .get(index)
        .ok_or(invalid!("Unknown attack"))?
        .view(c)?;
    let mut result = if view.count == 0 {
        if !entropy.is_empty() {
            return Err(invalid!("Fixed damage consumes no dice"));
        }
        Roll {
            dice: Vec::new(),
            total: i64::from(view.flat + view.damage_bonus),
        }
    } else {
        roll(
            u32::from(view.sides),
            view.count * if critical { 2 } else { 1 },
            view.damage_bonus,
            RollMode::Normal,
            entropy,
        )?
    };
    result.total = result.total.max(0);
    Ok(result)
}
