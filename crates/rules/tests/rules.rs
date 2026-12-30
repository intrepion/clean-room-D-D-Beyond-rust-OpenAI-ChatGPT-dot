use serde_json::{Value, json};
use wayfarer_rules::*;
fn character() -> Character {
    Character::new(
        "Mira".into(),
        Class::Fighter,
        "Human".into(),
        "Wanderer".into(),
        [15, 14, 13, 12, 10, 8],
    )
    .unwrap()
}
fn call(v: Value) -> Value {
    serde_json::from_slice(&execute_json(v.to_string().as_bytes())).unwrap()
}
#[test]
fn ability_modifiers_exhaustive() {
    let expected = [-4, -3, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
    for (score, value) in (3..=20).zip(expected) {
        assert_eq!(modifier(score), value);
    }
}
#[test]
fn class_saves_hp() {
    for (class, hp, saves) in [
        (Class::Fighter, 11, [4, 2, 3, 1, 0, -1]),
        (Class::Rogue, 9, [2, 4, 1, 3, 0, -1]),
        (Class::Cleric, 9, [2, 2, 1, 1, 2, 1]),
        (Class::Wizard, 7, [2, 2, 1, 3, 2, -1]),
    ] {
        let c = Character::new(
            "A".into(),
            class,
            "Human".into(),
            "Scholar".into(),
            [15, 14, 13, 12, 10, 8],
        )
        .unwrap();
        assert_eq!(c.hp, hp);
        assert_eq!(c.derived().saves, saves);
        assert_eq!(c.derived().proficiency, 2);
    }
    let low = Character::new(
        "A".into(),
        Class::Wizard,
        "Human".into(),
        "Scholar".into(),
        [3; 6],
    )
    .unwrap();
    assert_eq!(low.hp, 2);
}
#[test]
fn armor_and_skills() {
    let all = [
        (Armor::None, 13),
        (Armor::Leather, 14),
        (Armor::StuddedLeather, 15),
        (Armor::Hide, 14),
        (Armor::ChainShirt, 15),
        (Armor::ScaleMail, 16),
        (Armor::Breastplate, 16),
        (Armor::HalfPlate, 17),
        (Armor::RingMail, 14),
        (Armor::ChainMail, 16),
        (Armor::Splint, 17),
        (Armor::Plate, 18),
    ];
    for (armor, ac) in all {
        assert_eq!(armor.ac(3), ac);
    }
    assert_eq!(Armor::Hide.ac(-2), 10);
    let mut c = character();
    c.armor = Armor::Leather;
    c.shield = true;
    assert_eq!(c.derived().ac, 15);
    c.proficient = [true; 18];
    for (i, (_, idx)) in SKILLS.iter().enumerate() {
        assert_eq!(c.derived().skills[i], modifier(c.scores[*idx]) + 2);
    }
    assert_eq!(c.derived().passive_perception, 12);
    assert_eq!(c.derived().initiative, 2);
}
#[test]
fn health_update_is_atomic() {
    let mut c = character();
    c.change_hp(i16::MIN);
    assert_eq!(c.hp, 0);
    c.change_hp(i16::MAX);
    assert_eq!(c.hp, 11);
    let old = c.clone();
    assert!(
        c.update(
            "".into(),
            Class::Wizard,
            "Human".into(),
            "Sage".into(),
            [10; 6]
        )
        .is_err()
    );
    assert_eq!(c, old);
    c.update(
        "New".into(),
        Class::Wizard,
        "Human".into(),
        "Sage".into(),
        [10; 6],
    )
    .unwrap();
    assert_eq!(c.hp, 6);
}
#[test]
fn validates_all_fields() {
    let base = character();
    let variants: [fn(&mut Character); 9] = [
        |c| c.version = 2,
        |c| c.name = " ".into(),
        |c| c.ancestry = "a".repeat(81),
        |c| c.background = "a\n".into(),
        |c| c.scores[0] = 2,
        |c| c.scores[5] = 21,
        |c| c.hp = -1,
        |c| c.hp = 100,
        |c| {
            c.inventory = vec![
                Item {
                    name: "Rope".into(),
                    quantity: 1,
                    ..Item::default()
                };
                101
            ]
        },
    ];
    for change in variants {
        let mut c = base.clone();
        change(&mut c);
        assert!(c.validate().is_err());
    }
    for item in [
        Item {
            name: "".into(),
            quantity: 1,
            ..Item::default()
        },
        Item {
            name: "Rope".into(),
            quantity: 0,
            ..Item::default()
        },
        Item {
            name: "Rope".into(),
            quantity: 1000,
            ..Item::default()
        },
    ] {
        let mut c = base.clone();
        c.inventory.push(item);
        assert!(c.validate().is_err());
    }
    assert!(base.validate().is_ok());
}
#[test]
fn dice_modes_ranges_and_rejection() {
    for sides in DIE_SIDES {
        for x in 0..sides {
            let r = roll(sides, 1, 0, RollMode::Normal, &[x]).unwrap();
            assert_eq!(r.total, i64::from(x + 1));
        }
    }
    assert_eq!(roll(6, 2, -1, RollMode::Normal, &[0, 5]).unwrap().total, 6);
    assert_eq!(
        roll(20, 1, 2, RollMode::Advantage, &[2, 19]).unwrap().total,
        22
    );
    assert_eq!(
        roll(20, 1, -2, RollMode::Disadvantage, &[2, 19])
            .unwrap()
            .total,
        1
    );
    assert_eq!(
        roll(6, 1, 0, RollMode::Normal, &[u32::MAX]),
        Err(Error::Entropy)
    );
    assert_eq!(
        roll(4, 1, 0, RollMode::Normal, &[u32::MAX]).unwrap().total,
        4
    );
    for (sides, count, bonus, mode, entropy) in [
        (3, 1, 0, RollMode::Normal, vec![0]),
        (6, 0, 0, RollMode::Normal, vec![]),
        (6, 21, 0, RollMode::Normal, vec![0; 21]),
        (6, 1, 101, RollMode::Normal, vec![0]),
        (6, 1, 0, RollMode::Advantage, vec![0; 2]),
        (20, 2, 0, RollMode::Disadvantage, vec![0; 2]),
        (20, 1, 0, RollMode::Normal, vec![]),
    ] {
        assert!(roll(sides, count, bonus, mode, &entropy).is_err());
    }
}
#[test]
fn json_commands() {
    let first = call(
        json!({"action":"create","name":"Mira","class":"fighter","ancestry":"Human","background":"Wanderer","scores":[15,14,13,12,10,8]}),
    );
    assert_eq!(first["sheet"]["derived"]["max_hp"], 11);
    let c = first["sheet"]["character"].clone();
    let h = call(json!({"action":"hp","character":c,"delta":-4}));
    assert_eq!(h["sheet"]["character"]["hp"], 7);
    let e = call(json!({"action":"equipment","character":c,"armor":"chain_mail","shield":true}));
    assert_eq!(e["sheet"]["derived"]["ac"], 18);
    let s = call(json!({"action":"skill","character":c,"index":11,"enabled":true}));
    assert_eq!(s["sheet"]["derived"]["passive_perception"], 12);
    let item = call(json!({"action":"add_item","character":c,"item":{"name":"Rope","quantity":2}}));
    assert_eq!(item["sheet"]["character"]["inventory"][0]["quantity"], 2);
    let removed =
        call(json!({"action":"remove_item","character":item["sheet"]["character"],"index":0}));
    assert_eq!(removed["sheet"]["character"]["inventory"], json!([]));
    let updated = call(
        json!({"action":"update","character":c,"name":"Mira","class":"wizard","ancestry":"Human","background":"Sage","scores":[10,10,10,10,10,10]}),
    );
    assert_eq!(updated["sheet"]["character"]["hp"], 6);
    assert_eq!(call(json!({"action":"inspect","character":c})), first);
    assert_eq!(
        call(
            json!({"action":"roll","sides":20,"count":1,"bonus":3,"mode":"normal","entropy":[19]})
        )["roll"]["total"],
        23
    );
    for cmd in [
        json!({"action":"skill","character":c,"index":18,"enabled":true}),
        json!({"action":"remove_item","character":c,"index":0}),
        json!({"action":"inspect","character":{"version":99}}),
        json!({"action":"unknown"}),
        json!({"action":"roll","sides":0,"count":1,"bonus":0,"mode":"normal","entropy":[0]}),
    ] {
        assert_eq!(call(cmd)["kind"], "error");
    }
    let mut invalid = c;
    invalid["hp"] = json!(999);
    for cmd in [
        json!({"action":"hp","character":invalid,"delta":1}),
        json!({"action":"equipment","character":invalid,"armor":"none","shield":false}),
        json!({"action":"skill","character":invalid,"index":0,"enabled":true}),
        json!({"action":"update","character":invalid,"name":"A","class":"fighter","ancestry":"A","background":"B","scores":[10,10,10,10,10,10]}),
        json!({"action":"add_item","character":invalid,"item":{"name":"Rope","quantity":1}}),
        json!({"action":"remove_item","character":invalid,"index":0}),
    ] {
        assert_eq!(call(cmd)["kind"], "error");
    }
    assert_eq!(
        serde_json::from_slice::<Value>(&execute_json(&vec![0; MAX_DOCUMENT + 1])).unwrap()["kind"],
        "error"
    );
}

#[test]
fn entropy_error_from_command() {
    assert_eq!(
        call(
            json!({"action":"roll","sides":6,"count":1,"bonus":0,"mode":"normal","entropy":[u32::MAX]})
        )["error"],
        "One or more dice require fresh entropy"
    );
}
