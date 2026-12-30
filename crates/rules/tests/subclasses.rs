use serde_json::{Value, json};
use wayfarer_rules::{
    Character, Class,
    progression::{ClassLevel, Progression, allocate},
    subclasses::{self, CATALOG, Change, Subclass},
};
fn hero(class: Class) -> Character {
    Character::new("Test".into(), class, "Human".into(), "Sage".into(), [14; 6]).unwrap()
}
fn p(level: u8) -> Progression {
    Progression {
        level,
        experience: 0,
    }
}
#[test]
fn catalog_complete_and_selection_only_at_class_level_three() {
    let expected = [
        (
            Subclass::Berserker,
            Class::Barbarian,
            vec![3, 6, 10, 14],
            30,
        ),
        (Subclass::Lore, Class::Bard, vec![3, 3, 6, 14], 35),
        (Subclass::Life, Class::Cleric, vec![3, 3, 3, 6, 17], 40),
        (Subclass::Land, Class::Druid, vec![3, 3, 6, 10, 14], 46),
        (
            Subclass::Champion,
            Class::Fighter,
            vec![3, 3, 7, 10, 15, 18],
            49,
        ),
        (Subclass::OpenHand, Class::Monk, vec![3, 6, 11, 17], 52),
        (
            Subclass::Devotion,
            Class::Paladin,
            vec![3, 3, 7, 15, 20],
            56,
        ),
        (Subclass::Hunter, Class::Ranger, vec![3, 3, 7, 11, 15], 61),
        (Subclass::Thief, Class::Rogue, vec![3, 3, 9, 13, 17], 64),
        (
            Subclass::Draconic,
            Class::Sorcerer,
            vec![3, 3, 6, 14, 18],
            69,
        ),
        (Subclass::Fiend, Class::Warlock, vec![3, 3, 6, 10, 14], 76),
        (Subclass::Evoker, Class::Wizard, vec![3, 3, 6, 10, 14], 82),
    ];
    assert_eq!(CATALOG.len(), expected.len());
    for ((id, class, levels, page), definition) in expected.into_iter().zip(CATALOG) {
        assert_eq!(definition.id, id);
        assert_eq!(definition.class, class);
        assert_eq!(id.definition().name, definition.name);
        assert_eq!(
            definition
                .features
                .iter()
                .map(|f| f.level)
                .collect::<Vec<_>>(),
            levels
        );
        assert_eq!(definition.features[0].page, page);
        assert!(definition.features.iter().all(|f| !f.name.is_empty()
            && !f.summary.is_empty()
            && (page..=page + 1).contains(&f.page)));
        let mut c = hero(class);
        c.set_progression(p(2)).unwrap();
        let choose = || Change::Choose { subclass: id };
        let before = c.clone();
        assert!(subclasses::apply(&mut c, choose()).is_err());
        assert_eq!(c, before);
        c.set_progression(p(3)).unwrap();
        let mut derived = c.derived();
        assert_eq!(derived.available_subclasses, [id]);
        subclasses::apply(&mut c, choose()).unwrap();
        // Choosing consumes the explicit native eligibility, with every
        // other derived field unchanged.
        derived.available_subclasses.clear();
        assert_eq!(c.derived(), derived);
        assert_eq!(c.subclasses, [id]);
        assert!(subclasses::apply(&mut c, choose()).is_err());
        assert!(c.set_progression(p(2)).is_err());
        c.set_progression(p(20)).unwrap();
        let json = serde_json::to_string(&c).unwrap();
        assert_eq!(serde_json::from_str::<Character>(&json).unwrap(), c);
        subclasses::apply(&mut c, Change::Remove { subclass: id }).unwrap();
        assert!(subclasses::apply(&mut c, Change::Remove { subclass: id }).is_err());
        c.set_progression(p(2)).unwrap();
    }
}
#[test]
fn multiclass_choices_remain_independent_and_orphans_rejected() {
    let mut c = hero(Class::Fighter);
    allocate(
        &mut c,
        p(5),
        vec![ClassLevel {
            class: Class::Wizard,
            level: 2,
        }],
    )
    .unwrap();
    assert!(
        subclasses::apply(
            &mut c,
            Change::Choose {
                subclass: Subclass::Evoker
            }
        )
        .is_err()
    );
    assert!(
        subclasses::apply(
            &mut c,
            Change::Choose {
                subclass: Subclass::Life
            }
        )
        .is_err()
    );
    subclasses::apply(
        &mut c,
        Change::Choose {
            subclass: Subclass::Champion,
        },
    )
    .unwrap();
    allocate(
        &mut c,
        p(6),
        vec![ClassLevel {
            class: Class::Wizard,
            level: 3,
        }],
    )
    .unwrap();
    subclasses::apply(
        &mut c,
        Change::Choose {
            subclass: Subclass::Evoker,
        },
    )
    .unwrap();
    let before = c.clone();
    assert!(
        allocate(
            &mut c,
            p(6),
            vec![ClassLevel {
                class: Class::Wizard,
                level: 2
            }]
        )
        .is_err()
    );
    assert_eq!(c, before);
    assert!(
        allocate(
            &mut c,
            p(6),
            vec![ClassLevel {
                class: Class::Wizard,
                level: 4
            }]
        )
        .is_err()
    );
    subclasses::apply(
        &mut c,
        Change::Remove {
            subclass: Subclass::Evoker,
        },
    )
    .unwrap();
    allocate(&mut c, p(6), vec![]).unwrap();
    assert!(
        c.update(
            "Test".into(),
            Class::Rogue,
            "Human".into(),
            "Sage".into(),
            c.scores
        )
        .is_err()
    );
    subclasses::apply(
        &mut c,
        Change::Remove {
            subclass: Subclass::Champion,
        },
    )
    .unwrap();
    c.update(
        "Test".into(),
        Class::Rogue,
        "Human".into(),
        "Sage".into(),
        c.scores,
    )
    .unwrap();
}
fn call(input: Value) -> Value {
    serde_json::from_slice(&wayfarer_rules::execute_json(
        &serde_json::to_vec(&input).unwrap(),
    ))
    .unwrap()
}
#[test]
fn transport_and_legacy_copy_preserve_choice() {
    let mut c = hero(Class::Monk);
    c.set_progression(p(3)).unwrap();
    let mut legacy = serde_json::to_value(&c).unwrap();
    legacy.as_object_mut().unwrap().remove("subclasses");
    assert_eq!(serde_json::from_value::<Character>(legacy).unwrap(), c);
    let catalog = call(json!({"action":"subclass_catalog"}));
    assert_eq!(catalog["kind"], "subclass_catalog");
    assert_eq!(catalog["subclasses"].as_array().unwrap().len(), 12);
    let v = call(
        json!({"action":"subclass","character":c,"change":{"operation":"choose","subclass":"open_hand"}}),
    );
    assert_eq!(v["sheet"]["character"]["subclasses"], json!(["open_hand"]));
    let chosen: Character = serde_json::from_value(v["sheet"]["character"].clone()).unwrap();
    let mut expected = c.derived();
    assert_eq!(expected.available_subclasses, [Subclass::OpenHand]);
    expected.available_subclasses.clear();
    assert_eq!(chosen.derived(), expected);
    assert_eq!(v["sheet"]["derived"]["available_subclasses"], json!([]));
    let v = call(
        json!({"action":"subclass","character":chosen,"change":{"operation":"remove","subclass":"open_hand"}}),
    );
    assert_eq!(v["kind"], "sheet");
    assert_eq!(
        v["sheet"]["derived"]["available_subclasses"],
        json!(["open_hand"])
    );
    let mut bad = chosen.clone();
    bad.subclasses.push(Subclass::OpenHand);
    assert!(bad.validate().is_err());
}
