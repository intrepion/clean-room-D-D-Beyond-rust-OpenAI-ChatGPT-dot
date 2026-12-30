//! SRD 5.2.1 level thresholds, fixed hit points, and ability-generation checks.
use crate::{Class, Error};
use serde::{Deserialize, Serialize};

pub const XP_THRESHOLDS: [u32; 20] = [
    0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000,
    165000, 195000, 225000, 265000, 305000, 355000,
];
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Progression {
    pub level: u8,
    pub experience: u32,
}
impl Default for Progression {
    fn default() -> Self {
        Self {
            level: 1,
            experience: 0,
        }
    }
}
impl Progression {
    pub fn validate(self) -> Result<(), Error> {
        if !(1..=20).contains(&self.level) {
            return Err(Error::Invalid("Level must be 1–20"));
        }
        Ok(())
    }
    pub fn proficiency(self) -> i16 {
        2 + (i16::from(self.level.saturating_sub(1)) / 4)
    }
    pub fn xp_next(self) -> Option<u32> {
        XP_THRESHOLDS.get(usize::from(self.level)).copied()
    }
    pub fn xp_level(self) -> u8 {
        XP_THRESHOLDS.partition_point(|&xp| xp <= self.experience) as u8
    }
    pub fn max_hp(self, class: Class, con: i16) -> i16 {
        let die = class.hit_die();
        (die + con).max(1) + i16::from(self.level.saturating_sub(1)) * (die / 2 + 1 + con).max(1)
    }
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AbilityMode {
    StandardArray,
    PointBuy,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Budget {
    pub remaining: u8,
    pub spent: u8,
}
pub fn ability_budget(mode: AbilityMode, mut scores: [u8; 6]) -> Result<Budget, Error> {
    match mode {
        AbilityMode::StandardArray => {
            scores.sort_unstable();
            if scores != [8, 10, 12, 13, 14, 15] {
                return Err(Error::Invalid(
                    "Standard array must contain 15, 14, 13, 12, 10, 8 exactly once",
                ));
            }
            Ok(Budget {
                remaining: 0,
                spent: 0,
            })
        }
        AbilityMode::PointBuy => {
            let costs = [0, 1, 2, 3, 4, 5, 7, 9];
            let mut spent = 0;
            for score in scores {
                if !(8..=15).contains(&score) {
                    return Err(Error::Invalid("Point-buy scores must be 8–15"));
                }
                spent += costs[usize::from(score - 8)];
            }
            if spent > 27 {
                return Err(Error::Invalid("Point buy exceeds 27 points"));
            }
            Ok(Budget {
                remaining: 27 - spent,
                spent,
            })
        }
    }
}

/// Available single-class feat decision levels, including the level-19 choice.
pub fn feat_slot(class: Class, level: u8) -> bool {
    matches!(level, 4 | 8 | 12 | 16 | 19)
        || class == Class::Fighter && matches!(level, 6 | 14)
        || class == Class::Rogue && level == 10
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum FeatChoice {
    Asi { bonuses: [u8; 6] },
    Grappler { ability: usize },
    Alert,
    SavageAttacker,
    Skilled { skills: [usize; 3] },
    Manual { name: String },
}
impl FeatChoice {
    fn bonuses(&self) -> Result<[u8; 6], Error> {
        match self {
            Self::Asi { bonuses } => {
                if bonuses.iter().any(|&n| n > 2)
                    || bonuses.iter().map(|&n| u16::from(n)).sum::<u16>() != 2
                {
                    return Err(Error::Invalid("Choose +2 to one ability or +1 to two"));
                }
                Ok(*bonuses)
            }
            Self::Grappler { ability } => {
                if *ability > 1 {
                    return Err(Error::Invalid("Grappler increases Strength or Dexterity"));
                }
                let mut bonuses = [0; 6];
                bonuses[*ability] = 1;
                Ok(bonuses)
            }
            Self::Alert | Self::SavageAttacker => Ok([0; 6]),
            Self::Skilled { skills: [a, b, c] } => {
                if *a >= 18 || *b >= 18 || *c >= 18 || a == b || a == c || b == c {
                    return Err(Error::Invalid(
                        "Skilled requires three different known skills",
                    ));
                }
                Ok([0; 6])
            }
            Self::Manual { name } => {
                if !crate::text_ok(name, 80) {
                    return Err(Error::Invalid(
                        "Enter the GM-confirmed feat or existing choice",
                    ));
                }
                Ok([0; 6])
            }
        }
    }
}
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct FeatDecision {
    pub level: u8,
    pub choice: FeatChoice,
}
pub(crate) fn validate_decisions(
    class: Class,
    level: u8,
    decisions: &[FeatDecision],
) -> Result<(), Error> {
    let mut grappler = false;
    let mut alert = false;
    let mut savage = false;
    let mut skilled = [false; 18];
    for (i, decision) in decisions.iter().enumerate() {
        if decision.level > level
            || !feat_slot(class, decision.level)
            || decisions[..i].iter().any(|old| old.level == decision.level)
        {
            return Err(Error::Invalid(
                "Unavailable or already claimed feat level; undo conflicting decisions first",
            ));
        }
        decision.choice.bonuses()?;
        if matches!(decision.choice, FeatChoice::Grappler { .. }) {
            if grappler {
                return Err(Error::Invalid("Grappler is not repeatable"));
            }
            grappler = true;
        }
        match &decision.choice {
            FeatChoice::Alert => {
                if alert {
                    return Err(Error::Invalid("Alert is not repeatable"));
                }
                alert = true;
            }
            FeatChoice::SavageAttacker => {
                if savage {
                    return Err(Error::Invalid("Savage Attacker is not repeatable"));
                }
                savage = true;
            }
            FeatChoice::Skilled { skills } => {
                for &skill in skills {
                    if skilled[skill] {
                        return Err(Error::Invalid("Skill already granted by Skilled"));
                    }
                    skilled[skill] = true;
                }
            }
            _ => {}
        }
    }
    Ok(())
}
pub(crate) fn has_alert(decisions: &[FeatDecision]) -> bool {
    decisions
        .iter()
        .any(|d| matches!(d.choice, FeatChoice::Alert))
}
pub(crate) fn skilled_skill(decisions: &[FeatDecision], skill: usize) -> bool {
    decisions
        .iter()
        .any(|d| matches!(&d.choice,FeatChoice::Skilled{skills} if skills.contains(&skill)))
}
// Decisions have already passed structural validation; these checks preserve
// the exact mechanical grant when changes to origin or training would overlap.
pub(crate) fn validate_feat_context(c: &crate::Character) -> Result<(), Error> {
    let background = c.origin.as_ref().map(|o| o.background);
    for d in &c.feat_decisions {
        match &d.choice {
            FeatChoice::Alert if background == Some(crate::origin::Background::Criminal) => {
                return Err(Error::Invalid("Alert already granted by guided background"));
            }
            FeatChoice::SavageAttacker
                if background == Some(crate::origin::Background::Soldier) =>
            {
                return Err(Error::Invalid(
                    "Savage Attacker already granted by guided background",
                ));
            }
            FeatChoice::Skilled { skills } => {
                for &i in skills {
                    if c.proficient[i]
                        || c.class_training.contains(&i)
                        || background.is_some_and(|b| b.skills().contains(&i))
                    {
                        return Err(Error::Invalid(
                            "Skilled selection overlaps another proficiency; undo or choose different skills",
                        ));
                    }
                }
            }
            _ => {}
        }
    }
    Ok(())
}
#[derive(Debug, Deserialize)]
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum AdvancementChange {
    Select { level: u8, choice: FeatChoice },
    UndoLast,
}
pub fn apply_choice(
    character: &mut crate::Character,
    change: AdvancementChange,
) -> Result<(), Error> {
    character.validate()?;
    let mut next = character.clone();
    match change {
        AdvancementChange::Select { level, choice } => {
            if matches!(choice, FeatChoice::Grappler { .. })
                && next.scores[0].max(next.scores[1]) < 13
            {
                return Err(Error::Invalid(
                    "Grappler requires Strength or Dexterity 13+",
                ));
            }
            let bonuses = choice.bonuses()?;
            for (score, bonus) in next.scores.iter_mut().zip(bonuses) {
                *score += bonus;
            }
            next.feat_decisions.push(FeatDecision { level, choice });
        }
        AdvancementChange::UndoLast => {
            let decision = next
                .feat_decisions
                .pop()
                .ok_or(Error::Invalid("No feat decision to undo"))?;
            for (score, bonus) in next.scores.iter_mut().zip(decision.choice.bonuses()?) {
                *score = score.checked_sub(bonus).ok_or(Error::Invalid(
                    "Cannot reverse the recorded ability increase",
                ))?;
            }
        }
    }
    next.hp = next.hp.min(next.derived().max_hp);
    next.validate()?;
    *character = next;
    Ok(())
}
/// Reapplying an origin must not silently erase mechanically applied feat gains.
pub(crate) fn add_decision_bonuses(
    scores: &mut [u8; 6],
    decisions: &[FeatDecision],
) -> Result<(), Error> {
    for decision in decisions {
        for (score, bonus) in scores.iter_mut().zip(decision.choice.bonuses()?) {
            *score = score.saturating_add(bonus);
        }
    }
    Ok(())
}

/// Other class levels; the starting class owns the remaining levels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ClassLevel {
    pub class: Class,
    pub level: u8,
}
pub fn qualifies(class: Class, scores: [u8; 6]) -> bool {
    let [str_, dex, _, int, wis, cha] = scores.map(|s| s >= 13);
    match class {
        Class::Barbarian => str_,
        Class::Fighter => str_ || dex,
        Class::Rogue => dex,
        Class::Monk | Class::Ranger => dex && wis,
        Class::Paladin => str_ && cha,
        Class::Cleric | Class::Druid => wis,
        Class::Bard | Class::Sorcerer | Class::Warlock => cha,
        Class::Wizard => int,
    }
}
pub(crate) fn validate_allocation(c: &crate::Character) -> Result<(), Error> {
    if c.secondary_classes.len() > 11 || c.primary_level() == 0 {
        return Err(Error::Invalid(
            "At least one starting-class level is required",
        ));
    }
    for (i, allocation) in c.secondary_classes.iter().enumerate() {
        if allocation.level == 0
            || allocation.class == c.class
            || c.secondary_classes[..i]
                .iter()
                .any(|old| old.class == allocation.class)
        {
            return Err(Error::Invalid(
                "Additional class levels must be positive and unique",
            ));
        }
    }
    if c.mixed_hit_dice() && c.combat.hit_dice_spent != 0 {
        return Err(Error::Invalid(
            "Finish a long rest before switching to mixed Hit Dice",
        ));
    }
    Ok(())
}
/// The entire proposed allocation is validated before committing. The total
/// level drives proficiency and XP, not the count of levels in one class.
pub fn allocate(
    c: &mut crate::Character,
    progression: Progression,
    secondary: Vec<ClassLevel>,
) -> Result<(), Error> {
    c.validate()?;
    progression.validate()?;
    let mut next = c.clone();
    next.progression = progression;
    next.secondary_classes = secondary;
    validate_allocation(&next)?;
    if !next.secondary_classes.is_empty()
        && (!qualifies(next.class, next.scores)
            || next
                .secondary_classes
                .iter()
                .any(|a| !qualifies(a.class, next.scores)))
    {
        return Err(Error::Invalid(
            "Multiclass requires primary ability scores of 13+ for every class",
        ));
    }
    next.combat
        .reconcile_fighter_resources(next.class_level(Class::Fighter))?;
    crate::spellcasting::reconcile(&mut next, c.class);
    next.hp = next.hp.min(next.derived().max_hp);
    next.validate()?;
    *c = next;
    Ok(())
}
