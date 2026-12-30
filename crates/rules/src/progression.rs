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
    }
    Ok(())
}
#[derive(Debug, Deserialize)]
#[serde(tag = "operation", rename_all = "snake_case", deny_unknown_fields)]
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
