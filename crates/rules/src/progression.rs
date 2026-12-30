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
