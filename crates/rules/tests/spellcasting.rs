use serde_json::{Value, json};
use wayfarer_rules::{
    Character, Class, combat,
    progression::Progression,
    spellcasting::{self, Change, FULL_SLOTS, SPELLS, Spellbook},
};
fn hero(class: Class, level: u8) -> Character {
    let mut c = Character::new(
        "Caster".into(),
        class,
        "Human".into(),
        "Sage".into(),
        [8, 12, 14, 16, 14, 18],
    )
    .unwrap();
    c.set_progression(Progression {
        level,
        experience: 0,
    })
    .unwrap();
    c
}
fn apply(c: &mut Character, change: Change) {
    spellcasting::apply(c, change).unwrap()
}
fn add(c: &mut Character, name: &str, prepare: bool) {
    apply(c, Change::Add { name: name.into() });
    if prepare {
        apply(
            c,
            Change::Prepare {
                name: name.into(),
                prepared: true,
            },
        );
    }
}
fn cast(
    c: &mut Character,
    name: &str,
    slot: u8,
    ritual: bool,
    replace: bool,
) -> Result<(), wayfarer_rules::Error> {
    spellcasting::apply(
        c,
        Change::Cast {
            name: name.into(),
            slot,
            ritual,
            replace_concentration: replace,
        },
    )
}
fn call(v: Value) -> Value {
    serde_json::from_slice(&wayfarer_rules::execute_json(v.to_string().as_bytes())).unwrap()
}
#[test]
fn srd_index_and_all_class_slot_profiles() {
    assert_eq!(SPELLS.len(), 337);
    let mut names = std::collections::BTreeSet::new();
    let classes = [
        Class::Bard,
        Class::Cleric,
        Class::Druid,
        Class::Paladin,
        Class::Ranger,
        Class::Sorcerer,
        Class::Warlock,
        Class::Wizard,
    ];
    let expected = [129, 109, 124, 38, 48, 137, 72, 216];
    for s in SPELLS {
        assert!(names.insert(s.name));
        assert!(s.level <= 9);
        assert!(!s.classes.is_empty());
        for class in [
            Class::Barbarian,
            Class::Bard,
            Class::Cleric,
            Class::Druid,
            Class::Fighter,
            Class::Monk,
            Class::Paladin,
            Class::Ranger,
            Class::Rogue,
            Class::Sorcerer,
            Class::Warlock,
            Class::Wizard,
        ] {
            assert_eq!(s.supports_class(class), s.classes.contains(&class));
        }
    }
    for (class, count) in classes.into_iter().zip(expected) {
        assert_eq!(
            SPELLS.iter().filter(|s| s.classes.contains(&class)).count(),
            count
        );
        // SRD 5.2.1 class feature tables, base limits only.
        let prepared = match class {
            Class::Bard | Class::Cleric | Class::Druid => [
                4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22,
            ],
            Class::Paladin | Class::Ranger => [
                2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15,
            ],
            Class::Sorcerer => [
                2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22,
            ],
            Class::Warlock => [
                2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15,
            ],
            Class::Wizard => [
                4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25,
            ],
            _ => unreachable!(),
        };
        let cantrips = match class {
            Class::Bard | Class::Druid | Class::Warlock => [2, 3, 4],
            Class::Cleric | Class::Wizard => [3, 4, 5],
            Class::Sorcerer => [4, 5, 6],
            Class::Paladin | Class::Ranger => [0, 0, 0],
            _ => unreachable!(),
        };
        for level in 1..=20 {
            let c = hero(class, level);
            let view = spellcasting::view(&c).unwrap();
            assert_eq!(view.prepared_limit, prepared[usize::from(level - 1)]);
            let band = if level < 4 {
                0
            } else if level < 10 {
                1
            } else {
                2
            };
            assert_eq!(view.cantrip_limit, cantrips[band]);
            let p = view.casting;
            let ability = match class {
                Class::Wizard => 3,
                Class::Cleric | Class::Druid | Class::Ranger => 4,
                _ => 5,
            };
            assert_eq!(p.ability, ability);
            let modifier = [-1, 1, 2, 3, 2, 4][ability];
            assert_eq!(p.attack, modifier + c.progression.proficiency());
            assert_eq!(p.dc, 8 + p.attack);
            if class == Class::Warlock {
                let rank = ((level - 1) / 2 + 1).min(5);
                let count = if level == 1 {
                    1
                } else if level < 11 {
                    2
                } else if level < 17 {
                    3
                } else {
                    4
                };
                assert_eq!(p.slots[usize::from(rank - 1)], count);
                assert_eq!(p.slots.iter().sum::<u8>(), count);
                assert!(p.pact);
            } else if [Class::Ranger, Class::Paladin].contains(&class) {
                assert_eq!(p.slots, FULL_SLOTS[usize::from((level - 1) / 2)]);
            } else {
                assert_eq!(p.slots, FULL_SLOTS[usize::from(level - 1)]);
            }
            assert_eq!(view.remaining, p.slots);
        }
    }
    for class in [Class::Fighter, Class::Barbarian, Class::Monk, Class::Rogue] {
        assert!(spellcasting::view(&hero(class, 1)).is_none());
    }
}
#[test]
fn slot_casting_ritual_concentration_and_atomic_errors() {
    let mut c = hero(Class::Wizard, 3);
    add(&mut c, "Magic Missile", true);
    add(&mut c, "Fire Bolt", true);
    add(&mut c, "Detect Magic", false);
    add(&mut c, "Fog Cloud", true);
    cast(&mut c, "Fire Bolt", 0, false, false).unwrap();
    assert_eq!(c.spellbook.spent, [0; 9]);
    assert!(cast(&mut c, "Fire Bolt", 1, false, false).is_err());
    cast(&mut c, "Magic Missile", 2, false, false).unwrap();
    assert_eq!(c.spellbook.spent[1], 1);
    assert!(cast(&mut c, "Magic Missile", 0, false, false).is_err());
    assert!(cast(&mut c, "Magic Missile", 3, false, false).is_err());
    cast(&mut c, "Detect Magic", 0, true, false).unwrap();
    assert_eq!(c.spellbook.concentration.as_deref(), Some("Detect Magic"));
    assert_eq!(c.spellbook.spent[0], 0);
    let before = c.clone();
    assert!(cast(&mut c, "Fog Cloud", 1, false, false).is_err());
    assert_eq!(c, before);
    cast(&mut c, "Fog Cloud", 1, false, true).unwrap();
    assert_eq!(c.spellbook.concentration.as_deref(), Some("Fog Cloud"));
    assert_eq!(c.spellbook.spent[0], 1);
    apply(&mut c, Change::EndConcentration);
    assert!(c.spellbook.concentration.is_none());
    assert!(cast(&mut c, "Magic Missile", 0, true, false).is_err());
    assert!(cast(&mut c, "Detect Magic", 1, true, false).is_err());
    assert!(cast(&mut c, "Detect Magic", 1, false, false).is_err());
    assert!(cast(&mut c, "Shield", 1, false, false).is_err());
    cast(&mut c, "Fog Cloud", 1, false, false).unwrap();
    apply(
        &mut c,
        Change::Remove {
            name: "Fog Cloud".into(),
        },
    );
    assert!(c.spellbook.concentration.is_none());
    apply(&mut c, Change::FinishShortRest);
    assert_eq!(c.spellbook.spent[0], 2);
    combat::apply(&mut c, combat::Change::LongRest).unwrap();
    assert_eq!(c.spellbook.spent, [0; 9]);
}
#[test]
fn quota_class_level_change_and_warlock_recovery() {
    let mut c = hero(Class::Warlock, 1);
    add(&mut c, "Hex", true);
    add(&mut c, "Eldritch Blast", true);
    cast(&mut c, "Hex", 1, false, false).unwrap();
    assert_eq!(c.spellbook.spent[0], 1);
    assert!(cast(&mut c, "Hex", 1, false, true).is_err());
    c.set_progression(Progression {
        level: 3,
        experience: 900,
    })
    .unwrap();
    assert_eq!(c.spellbook.spent[0], 0);
    assert_eq!(c.spellbook.spent[1], 1);
    apply(&mut c, Change::FinishShortRest);
    assert_eq!(c.spellbook.spent, [0; 9]);
    cast(&mut c, "Hex", 2, false, true).unwrap();
    combat::apply(&mut c, combat::Change::ShortRest { die: 1 }).unwrap();
    assert_eq!(c.spellbook.spent, [0; 9]);
    c.update(
        "Caster".into(),
        Class::Fighter,
        "Human".into(),
        "Sage".into(),
        [10; 6],
    )
    .unwrap();
    assert_eq!(c.spellbook.entries.len(), 2);
    assert!(c.spellbook.concentration.is_none());
    assert!(cast(&mut c, "Hex", 1, false, false).is_err());
    assert!(
        spellcasting::apply(
            &mut c,
            Change::Prepare {
                name: "Hex".into(),
                prepared: true
            }
        )
        .is_err()
    );
    apply(
        &mut c,
        Change::Prepare {
            name: "Hex".into(),
            prepared: false,
        },
    );
    c.set_progression(Progression {
        level: 4,
        experience: 2700,
    })
    .unwrap();
    assert_eq!(c.spellbook.spent, [0; 9]);
    let mut w = hero(Class::Wizard, 1);
    for name in ["Acid Splash", "Fire Bolt", "Light"] {
        add(&mut w, name, true);
    }
    add(&mut w, "Mage Hand", false);
    assert!(
        spellcasting::apply(
            &mut w,
            Change::Prepare {
                name: "Mage Hand".into(),
                prepared: true
            }
        )
        .is_err()
    );
    for name in ["Magic Missile", "Mage Armor", "Shield", "Fog Cloud"] {
        add(&mut w, name, true);
    }
    add(&mut w, "Grease", false);
    assert!(
        spellcasting::apply(
            &mut w,
            Change::Prepare {
                name: "Grease".into(),
                prepared: true
            }
        )
        .is_err()
    );
    assert!(
        spellcasting::apply(
            &mut w,
            Change::Add {
                name: "Magic Missile".into()
            }
        )
        .is_err()
    );
    assert!(
        spellcasting::apply(
            &mut w,
            Change::Add {
                name: "Wish".into()
            }
        )
        .is_err()
    );
    assert!(
        spellcasting::apply(
            &mut w,
            Change::Add {
                name: "Not a spell".into()
            }
        )
        .is_err()
    );
    w.set_progression(Progression {
        level: 5,
        experience: 6500,
    })
    .unwrap();
    add(&mut w, "Fireball", true);
    cast(&mut w, "Fireball", 3, false, false).unwrap();
    w.set_progression(Progression {
        level: 1,
        experience: 0,
    })
    .unwrap();
    assert_eq!(w.spellbook.spent[2], 0);
    assert!(cast(&mut w, "Fireball", 3, false, false).is_err());
    assert!(w.spellbook.entries.iter().any(|e| e.name == "Fireball"));
}
#[test]
fn invalid_state_and_transport_migration() {
    let mut c = hero(Class::Cleric, 1);
    add(&mut c, "Bless", true);
    cast(&mut c, "Bless", 1, false, false).unwrap();
    let mut bad = c.clone();
    bad.spellbook.spent[0] = 3;
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.spellbook.entries.push(bad.spellbook.entries[0].clone());
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.spellbook.entries[0].name = "bogus".into();
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.spellbook.concentration = Some("Cure Wounds".into());
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.spellbook.concentration = Some("Fog Cloud".into());
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.hp = 0;
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.spellbook.entries = vec![bad.spellbook.entries[0].clone(); 338];
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.spellbook.entries.clear();
    assert!(bad.validate().is_err());
    assert!(spellcasting::apply(&mut bad, Change::EndConcentration).is_err());
    combat::apply(
        &mut c,
        combat::Change::Damage {
            amount: 100,
            critical: false,
        },
    )
    .unwrap();
    assert!(c.spellbook.concentration.is_none());
    assert!(spellcasting::apply(&mut c, Change::FinishShortRest).is_err());
    assert!(cast(&mut c, "Bless", 1, false, false).is_err());
    let v = call(json!({"action":"spell_catalog"}));
    assert_eq!(v["spells"].as_array().unwrap().len(), 337);
    let mut c = hero(Class::Wizard, 1);
    add(&mut c, "Magic Missile", true);
    let r = call(
        json!({"action":"spellbook","character":c,"change":{"operation":"cast","name":"Magic Missile","slot":1,"ritual":false,"replace_concentration":false}}),
    );
    assert_eq!(r["sheet"]["derived"]["spellcasting"]["remaining"][0], 1);
    let mut old = serde_json::to_value(c).unwrap();
    old.as_object_mut().unwrap().remove("spellbook");
    assert_eq!(
        serde_json::from_value::<Character>(old).unwrap().spellbook,
        Spellbook::default()
    );
}

#[test]
fn preparation_adjustments_and_reconcile_lowers_slots() {
    let mut c = hero(Class::Wizard, 5);
    for name in [
        "Magic Missile",
        "Shield",
        "Mage Armor",
        "Fog Cloud",
        "Grease",
    ] {
        add(&mut c, name, true);
    }
    add(&mut c, "Fireball", true);
    add(&mut c, "Fly", true);
    cast(&mut c, "Fly", 3, false, false).unwrap();
    c.set_progression(Progression {
        level: 1,
        experience: 0,
    })
    .unwrap();
    assert!(c.spellbook.concentration.is_none());
    assert!(cast(&mut c, "Magic Missile", 1, false, false).is_err());
    apply(
        &mut c,
        Change::Prepare {
            name: "Grease".into(),
            prepared: false,
        },
    );
    cast(&mut c, "Magic Missile", 1, false, false).unwrap();
    apply(
        &mut c,
        Change::Remove {
            name: "Grease".into(),
        },
    );
    let mut c = hero(Class::Wizard, 4);
    for name in ["Fire Bolt", "Light", "Mage Hand", "Acid Splash"] {
        add(&mut c, name, true);
    }
    c.set_progression(Progression {
        level: 1,
        experience: 0,
    })
    .unwrap();
    assert!(cast(&mut c, "Fire Bolt", 0, false, false).is_err());
    apply(
        &mut c,
        Change::Prepare {
            name: "Light".into(),
            prepared: false,
        },
    );
    cast(&mut c, "Fire Bolt", 0, false, false).unwrap();
    let mut c = hero(Class::Cleric, 1);
    add(&mut c, "Detect Magic", false);
    assert!(cast(&mut c, "Detect Magic", 0, true, false).is_err());
    let mut invalid = hero(Class::Wizard, 1);
    invalid.spellbook.entries.push(spellcasting::SpellChoice {
        name: "invalid".into(),
        prepared: true,
    });
    assert_eq!(spellcasting::view(&invalid).unwrap().prepared, 0);
    let mut invalid = hero(Class::Wizard, 1);
    invalid.spellbook.concentration = Some("invalid".into());
    assert!(invalid.validate().is_err());
    spellcasting::reconcile(&mut invalid, Class::Wizard);
    assert!(invalid.spellbook.concentration.is_none());
}

#[test]
fn replace_preparation_atomically_preserves_slots_ledger_and_concentration() {
    let mut c = hero(Class::Wizard, 1);
    for name in [
        "Magic Missile",
        "Shield",
        "Mage Armor",
        "Fog Cloud",
        "Fire Bolt",
        "Light",
        "Mage Hand",
    ] {
        add(&mut c, name, true);
    }
    for name in ["Grease", "Acid Splash", "Detect Magic"] {
        add(&mut c, name, false);
    }
    cast(&mut c, "Fog Cloud", 1, false, false).unwrap();
    let before = c.clone();
    let replace = |names: &[&str]| Change::SetPrepared {
        names: names.iter().map(|s| (*s).into()).collect(),
    };
    for names in [
        vec!["Missing"],
        vec!["Shield", "Shield"],
        vec![
            "Magic Missile",
            "Shield",
            "Mage Armor",
            "Fog Cloud",
            "Grease",
        ],
        vec!["Fire Bolt", "Light", "Mage Hand", "Acid Splash"],
    ] {
        assert!(spellcasting::apply(&mut c, replace(&names)).is_err());
        assert_eq!(c, before);
    }
    apply(
        &mut c,
        replace(&[
            "Magic Missile",
            "Shield",
            "Mage Armor",
            "Grease",
            "Fire Bolt",
            "Light",
            "Acid Splash",
        ]),
    );
    assert_eq!(c.spellbook.entries.len(), before.spellbook.entries.len());
    assert_eq!(c.spellbook.spent, before.spellbook.spent);
    assert_eq!(c.spellbook.concentration, before.spellbook.concentration);
    assert!(
        !c.spellbook
            .entries
            .iter()
            .find(|e| e.name == "Fog Cloud")
            .unwrap()
            .prepared
    );
    assert!(
        c.spellbook
            .entries
            .iter()
            .find(|e| e.name == "Grease")
            .unwrap()
            .prepared
    );
    let view = spellcasting::view(&c).unwrap();
    assert_eq!((view.prepared, view.cantrips), (4, 3));
    c.set_progression(Progression {
        level: 5,
        experience: 6500,
    })
    .unwrap();
    add(&mut c, "Fireball", false);
    c.set_progression(Progression {
        level: 1,
        experience: 0,
    })
    .unwrap();
    let before = c.clone();
    assert!(spellcasting::apply(&mut c, replace(&["Fireball"])).is_err());
    assert_eq!(c, before);
    let r = call(
        json!({"action":"spellbook","character":c,"change":{"operation":"set_prepared","names":[]}}),
    );
    assert_eq!(r["sheet"]["derived"]["spellcasting"]["prepared"], 0);
    assert_eq!(r["sheet"]["derived"]["spellcasting"]["cantrips"], 0);
    assert_eq!(
        r["sheet"]["character"]["spellbook"]["concentration"],
        "Fog Cloud"
    );
    assert_eq!(r["sheet"]["character"]["spellbook"]["spent"][0], 1);
}

#[test]
fn multiclass_slot_plan_matches_independent_srd_examples() {
    use wayfarer_rules::progression::{ClassLevel, allocate};
    let p = |level| Progression {
        level,
        experience: 0,
    };
    let a = |class, level| ClassLevel { class, level };
    let mut c = hero(Class::Ranger, 4);
    c.scores[1] = 13;
    allocate(&mut c, p(7), vec![a(Class::Sorcerer, 3)]).unwrap();
    let plan = c.derived().multiclass_slots.unwrap();
    // SRD 5.2.1 pp.25–26 example.
    assert_eq!(plan.regular, [4, 3, 2, 0, 0, 0, 0, 0, 0]);
    assert_eq!(plan.pact, [0; 9]);
    let view = spellcasting::view(&c).unwrap();
    assert_eq!(view.highest_slot, 1);
    assert_eq!(view.casting.slots, plan.regular);
    add(&mut c, "Cure Wounds", true);
    assert!(
        spellcasting::apply(
            &mut c,
            Change::Add {
                name: "Spike Growth".into()
            }
        )
        .is_err()
    );
    cast(&mut c, "Cure Wounds", 3, false, false).unwrap();
    assert_eq!(c.spellbook.spent[2], 1);
    apply(&mut c, Change::FinishShortRest);
    assert_eq!(c.spellbook.spent[2], 1);
    combat::apply(&mut c, combat::Change::LongRest).unwrap();
    assert_eq!(c.spellbook.spent, [0; 9]);

    let mut c = hero(Class::Paladin, 1);
    c.scores[1] = 13;
    c.scores[0] = 13;
    allocate(&mut c, p(2), vec![a(Class::Ranger, 1)]).unwrap();
    assert_eq!(
        c.derived().multiclass_slots.unwrap().regular,
        [3, 0, 0, 0, 0, 0, 0, 0, 0]
    );

    let mut c = hero(Class::Warlock, 3);
    allocate(&mut c, p(5), vec![a(Class::Wizard, 2)]).unwrap();
    let plan = c.derived().multiclass_slots.unwrap();
    assert_eq!(plan.regular, [3, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert_eq!(plan.pact, [0, 2, 0, 0, 0, 0, 0, 0, 0]);
    assert_eq!(spellcasting::view(&c).unwrap().casting.slots, plan.pact);
    add(&mut c, "Hex", true);
    cast(&mut c, "Hex", 2, false, false).unwrap();
    apply(&mut c, Change::FinishShortRest);
    assert_eq!(c.spellbook.spent, [0; 9]);

    let mut c = hero(Class::Fighter, 1);
    c.scores[1] = 13;
    allocate(&mut c, p(3), vec![a(Class::Wizard, 2)]).unwrap();
    assert_eq!(
        c.derived().multiclass_slots.unwrap().regular,
        [3, 0, 0, 0, 0, 0, 0, 0, 0]
    );
    assert!(spellcasting::view(&c).is_none());
    assert!(
        spellcasting::apply(
            &mut c,
            Change::Add {
                name: "Magic Missile".into()
            }
        )
        .is_err()
    );
}
