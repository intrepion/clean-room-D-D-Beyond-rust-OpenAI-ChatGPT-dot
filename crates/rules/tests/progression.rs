use serde_json::{Value, json};
use wayfarer_rules::{
    Character, Class,
    progression::{AbilityMode, Progression, XP_THRESHOLDS, ability_budget},
};
const ALL: [(Class, i16, [usize; 2]); 12] = [
    (Class::Barbarian, 12, [0, 2]),
    (Class::Bard, 8, [1, 5]),
    (Class::Cleric, 8, [4, 5]),
    (Class::Druid, 8, [3, 4]),
    (Class::Fighter, 10, [0, 2]),
    (Class::Monk, 8, [0, 1]),
    (Class::Paladin, 10, [4, 5]),
    (Class::Ranger, 10, [0, 1]),
    (Class::Rogue, 8, [1, 3]),
    (Class::Sorcerer, 6, [2, 5]),
    (Class::Warlock, 8, [4, 5]),
    (Class::Wizard, 6, [3, 4]),
];
fn character(class: Class) -> Character {
    Character::new("Test".into(), class, "Human".into(), "Sage".into(), [14; 6]).unwrap()
}
#[test]
fn all_classes_all_levels_reference() {
    for (class, die, saves) in ALL {
        assert_eq!(class.hit_die(), die);
        assert_eq!(class.saves(), saves);
        let mut c = character(class);
        for level in 1..=20 {
            let experience = XP_THRESHOLDS[usize::from(level - 1)];
            let p = Progression { level, experience };
            c.set_progression(p).unwrap();
            let expected_hp = die + 2 + i16::from(level - 1) * (die / 2 + 3);
            let expected_proficiency = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6]
                [usize::from(level - 1)];
            let d = c.derived();
            assert_eq!(d.max_hp, expected_hp);
            assert_eq!(d.proficiency, expected_proficiency);
            assert_eq!(d.xp_level, level);
            assert_eq!(
                d.next_level_xp,
                XP_THRESHOLDS.get(usize::from(level)).copied()
            );
            for (i, save) in d.saves.iter().enumerate() {
                assert_eq!(
                    *save,
                    2 + if saves.contains(&i) {
                        expected_proficiency
                    } else {
                        0
                    }
                )
            }
        }
    }
}
#[test]
fn bounded_level_xp_hp_and_migration() {
    let mut c = character(Class::Wizard);
    let before = c.clone();
    for level in [0, 21] {
        assert!(
            c.set_progression(Progression {
                level,
                experience: 0
            })
            .is_err()
        );
        assert_eq!(before, c)
    }
    c.set_progression(Progression {
        level: 20,
        experience: u32::MAX,
    })
    .unwrap();
    assert_eq!(c.derived().xp_level, 20);
    assert!(c.derived().next_level_xp.is_none());
    c.change_hp(i16::MAX);
    assert_eq!(c.hp, 122);
    c.set_progression(Progression {
        level: 1,
        experience: 0,
    })
    .unwrap();
    assert_eq!(c.hp, 8);
    let mut low = Character::new(
        "Low".into(),
        Class::Wizard,
        "Human".into(),
        "Sage".into(),
        [3; 6],
    )
    .unwrap();
    low.set_progression(Progression {
        level: 20,
        experience: 0,
    })
    .unwrap();
    assert_eq!(low.derived().max_hp, 21);
    let mut v = serde_json::to_value(&c).unwrap();
    v.as_object_mut().unwrap().remove("progression");
    let decoded: Character = serde_json::from_value(v).unwrap();
    assert_eq!(decoded.progression, Progression::default());
}
#[test]
fn ability_methods_and_costs() {
    assert!(ability_budget(AbilityMode::StandardArray, [15, 12, 8, 10, 13, 14]).is_ok());
    assert!(ability_budget(AbilityMode::StandardArray, [15; 6]).is_err());
    for (score, expected) in (8..=15).zip([0, 1, 2, 3, 4, 5, 7, 9]) {
        let mut scores = [8; 6];
        scores[0] = score;
        let b = ability_budget(AbilityMode::PointBuy, scores).unwrap();
        assert_eq!(b.spent, expected);
        assert_eq!(b.remaining, 27 - expected)
    }
    assert_eq!(
        ability_budget(AbilityMode::PointBuy, [15, 15, 15, 8, 8, 8])
            .unwrap()
            .remaining,
        0
    );
    assert!(ability_budget(AbilityMode::PointBuy, [15; 6]).is_err());
    assert!(ability_budget(AbilityMode::PointBuy, [15, 15, 15, 9, 8, 8]).is_err());
    assert!(ability_budget(AbilityMode::PointBuy, [7; 6]).is_err());
    assert!(ability_budget(AbilityMode::PointBuy, [16; 6]).is_err());
}
fn call(v: Value) -> Value {
    serde_json::from_slice(&wayfarer_rules::execute_json(v.to_string().as_bytes())).unwrap()
}
#[test]
fn transport() {
    let c = character(Class::Bard);
    let v = call(
        json!({"action":"progression","character":c,"progression":{"level":5,"experience":6500}}),
    );
    assert_eq!(v["sheet"]["derived"]["proficiency"], 3);
    let v = call(json!({"action":"ability_budget","mode":"point_buy","scores":[15,14,13,12,10,8]}));
    assert_eq!(v["budget"]["spent"], 27);
    assert_eq!(
        call(
            json!({"action":"progression","character":c,"progression":{"level":0,"experience":0}})
        )["kind"],
        "error"
    );
    let mut bad = c;
    bad.hp = 999;
    assert_eq!(
        call(
            json!({"action":"progression","character":bad,"progression":{"level":5,"experience":6500}})
        )["kind"],
        "error"
    );
    assert_eq!(
        call(json!({"action":"ability_budget","mode":"point_buy","scores":[15,15,15,15,15,15]}))["kind"],
        "error"
    );
}
