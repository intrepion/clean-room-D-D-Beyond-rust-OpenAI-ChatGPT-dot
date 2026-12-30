use serde_json::{Value, json};
use wayfarer_rules::exploration::{self, Journey, Pace, Terrain, Unit};
fn journey() -> Journey {
    Journey {
        pace: Pace::Normal,
        unit: Unit::Day,
        amount: 1,
        terrain: Terrain::Unspecified,
        road: false,
        arctic_gear: false,
        slower_traveler: false,
        travelers: [1, 1, 1, 1, 1, 1],
    }
}
fn plan(j: Journey) -> exploration::Plan {
    exploration::plan(j).unwrap()
}
#[test]
fn table_units_are_not_extrapolated_and_supply_estimates_are_exact() {
    for (pace, minute, hour, day) in [
        (Pace::Slow, 200, 2, 18),
        (Pace::Normal, 300, 3, 24),
        (Pace::Fast, 400, 4, 30),
    ] {
        for (unit, expected, label) in [
            (Unit::Minute, minute, "feet"),
            (Unit::Hour, hour, "miles"),
            (Unit::Day, day, "miles"),
        ] {
            let mut j = journey();
            j.pace = pace;
            j.unit = unit;
            j.amount = 2;
            let p = plan(j);
            assert_eq!(p.distance, expected * 2);
            assert_eq!(p.distance_unit, label);
            assert_eq!(p.supply_days, if unit == Unit::Day { 2 } else { 1 });
            assert_eq!(p.food_quarters, 345 * u32::from(p.supply_days));
            assert_eq!(p.water_quarters, p.food_quarters);
            assert!(p.extended_save_dcs.is_empty());
        }
    }
    for (hours, expected) in [
        (8, vec![]),
        (9, vec![11]),
        (10, vec![11, 12]),
        (24, (11..=26).collect()),
    ] {
        let mut j = journey();
        j.unit = Unit::Hour;
        j.amount = hours;
        assert_eq!(plan(j).extended_save_dcs, expected);
    }
}
#[test]
fn terrain_caps_dcs_roads_arctic_gear_and_slowed_travelers() {
    for (terrain, cap, dcs) in [
        (Terrain::Arctic, Pace::Normal, [20, 10, 10]),
        (Terrain::Coastal, Pace::Normal, [10, 5, 15]),
        (Terrain::Desert, Pace::Normal, [20, 10, 10]),
        (Terrain::Forest, Pace::Normal, [10, 15, 15]),
        (Terrain::Grassland, Pace::Fast, [15, 5, 15]),
        (Terrain::Hill, Pace::Normal, [15, 10, 15]),
        (Terrain::Mountain, Pace::Slow, [20, 15, 20]),
        (Terrain::Swamp, Pace::Slow, [10, 15, 20]),
        (Terrain::Underdark, Pace::Normal, [20, 10, 20]),
        (Terrain::Urban, Pace::Normal, [20, 15, 15]),
    ] {
        let mut j = journey();
        j.terrain = terrain;
        j.pace = cap;
        let p = plan(j);
        assert_eq!(p.maximum_pace, cap);
        assert_eq!(p.terrain_dcs, Some(dcs));
    }
    let mut j = journey();
    j.terrain = Terrain::Mountain;
    j.road = true;
    assert_eq!(plan(j).maximum_pace, Pace::Normal);
    let mut j = journey();
    j.terrain = Terrain::Forest;
    j.road = true;
    j.pace = Pace::Fast;
    assert_eq!(plan(j).maximum_pace, Pace::Fast);
    let mut j = journey();
    j.terrain = Terrain::Arctic;
    j.arctic_gear = true;
    j.pace = Pace::Fast;
    assert_eq!(plan(j).maximum_pace, Pace::Fast);
    let mut j = journey();
    j.slower_traveler = true;
    j.pace = Pace::Slow;
    assert_eq!(plan(j).maximum_pace, Pace::Slow);
    for terrain in [Terrain::Mountain, Terrain::Arctic] {
        let mut j = journey();
        j.terrain = terrain;
        j.pace = Pace::Fast;
        assert!(exploration::plan(j).is_err());
    }
}
#[test]
fn rejects_bad_duration_party_and_wire_input() {
    for (unit, amount) in [
        (Unit::Minute, 0),
        (Unit::Minute, 61),
        (Unit::Hour, 25),
        (Unit::Day, 31),
    ] {
        let mut j = journey();
        j.unit = unit;
        j.amount = amount;
        assert!(exploration::plan(j).is_err());
    }
    for travelers in [[0; 6], [21, 0, 0, 0, 0, 0]] {
        let mut j = journey();
        j.travelers = travelers;
        assert!(exploration::plan(j).is_err());
    }
    let cmd = json!({"action":"travel","journey":{"pace":"fast","unit":"day","amount":2,"terrain":"grassland","road":false,"arctic_gear":false,"slower_traveler":false,"travelers":[0,0,4,0,0,0]}});
    let call = |v: Value| -> Value {
        serde_json::from_slice(&wayfarer_rules::execute_json(
            &serde_json::to_vec(&v).unwrap(),
        ))
        .unwrap()
    };
    let r = call(cmd.clone());
    assert_eq!(r["kind"], "travel");
    assert_eq!(r["plan"]["distance"], 60);
    assert_eq!(r["plan"]["food_quarters"], 32);
    let mut bad = cmd;
    bad["journey"]["terrain"] = json!("waterborne");
    assert_eq!(call(bad)["kind"], "error");
}
