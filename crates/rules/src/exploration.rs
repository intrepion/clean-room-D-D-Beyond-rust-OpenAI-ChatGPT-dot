//! Deterministic overland journey estimates, SRD 5.2.1 pp. 12, 192.
//! Timing, outcomes, waterborne/exceptional movement and consumption stay GM-controlled.
use crate::Error;
use serde::{Deserialize, Serialize};
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Pace {
    Slow,
    Normal,
    Fast,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    Minute,
    Hour,
    Day,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Terrain {
    Unspecified,
    Arctic,
    Coastal,
    Desert,
    Forest,
    Grassland,
    Hill,
    Mountain,
    Swamp,
    Underdark,
    Urban,
}
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Journey {
    pub pace: Pace,
    pub unit: Unit,
    pub amount: u8,
    pub terrain: Terrain,
    pub road: bool,
    pub arctic_gear: bool,
    pub slower_traveler: bool,
    /// Tiny, Small, Medium, Large, Huge, Gargantuan. Explicit GM input.
    pub travelers: [u8; 6],
}
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct Plan {
    pub distance: u32,
    pub distance_unit: &'static str,
    pub maximum_pace: Pace,
    /// Foraging, navigation, search DCs, in that order.
    pub terrain_dcs: Option<[u8; 3]>,
    pub extended_save_dcs: Vec<u8>,
    pub food_quarters: u32,
    pub water_quarters: u32,
    pub supply_days: u8,
}
pub fn plan(j: Journey) -> Result<Plan, Error> {
    let (max, unit, distance) = match j.unit {
        Unit::Minute => (60, "feet", [200, 300, 400]),
        Unit::Hour => (24, "miles", [2, 3, 4]),
        Unit::Day => (30, "miles", [18, 24, 30]),
    };
    if !(1..=max).contains(&j.amount) {
        return Err(Error::Invalid("Travel duration outside supported range"));
    }
    let count = j.travelers.iter().map(|&n| u16::from(n)).sum::<u16>();
    if !(1..=20).contains(&count) {
        return Err(Error::Invalid("Select 1–20 travelers"));
    }
    let (mut cap, dcs) = match j.terrain {
        Terrain::Unspecified => (Pace::Fast, None),
        Terrain::Arctic => (Pace::Fast, Some([20, 10, 10])),
        Terrain::Coastal => (Pace::Normal, Some([10, 5, 15])),
        Terrain::Desert => (Pace::Normal, Some([20, 10, 10])),
        Terrain::Forest => (Pace::Normal, Some([10, 15, 15])),
        Terrain::Grassland => (Pace::Fast, Some([15, 5, 15])),
        Terrain::Hill => (Pace::Normal, Some([15, 10, 15])),
        Terrain::Mountain => (Pace::Slow, Some([20, 15, 20])),
        Terrain::Swamp => (Pace::Slow, Some([10, 15, 20])),
        Terrain::Underdark => (Pace::Normal, Some([20, 10, 20])),
        Terrain::Urban => (Pace::Normal, Some([20, 15, 15])),
    };
    if j.road {
        cap = match cap {
            Pace::Slow => Pace::Normal,
            Pace::Normal | Pace::Fast => Pace::Fast,
        };
    }
    if j.terrain == Terrain::Arctic && !j.arctic_gear {
        cap = cap.min(Pace::Normal);
    }
    if j.slower_traveler {
        cap = Pace::Slow;
    }
    if j.pace > cap {
        return Err(Error::Invalid("Pace exceeds terrain or traveler limit"));
    }
    let days = if j.unit == Unit::Day { j.amount } else { 1 };
    // Food pounds and water gallons share the same size multipliers.
    let quarters = j
        .travelers
        .iter()
        .zip([1, 4, 4, 16, 64, 256])
        .map(|(&n, q)| u32::from(n) * q)
        .sum::<u32>()
        * u32::from(days);
    Ok(Plan {
        distance: u32::from(j.amount) * distance[j.pace as usize],
        distance_unit: unit,
        maximum_pace: cap,
        terrain_dcs: dcs,
        extended_save_dcs: if j.unit == Unit::Hour && j.amount > 8 {
            (11..=j.amount + 2).collect()
        } else {
            vec![]
        },
        food_quarters: quarters,
        water_quarters: quarters,
        supply_days: days,
    })
}
