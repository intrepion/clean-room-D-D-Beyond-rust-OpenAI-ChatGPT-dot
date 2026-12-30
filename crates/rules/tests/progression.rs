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

#[test]
fn eligible_feat_slots_and_atomic_decisions() {
    use wayfarer_rules::progression::{
        AdvancementChange as A, FeatChoice as F, apply_choice, feat_slot,
    };
    for (class, _, _) in ALL {
        let slots = (1..=20)
            .filter(|&l| feat_slot(class, l))
            .collect::<Vec<_>>();
        let expected = if class == Class::Fighter {
            vec![4, 6, 8, 12, 14, 16, 19]
        } else if class == Class::Rogue {
            vec![4, 8, 10, 12, 16, 19]
        } else {
            vec![4, 8, 12, 16, 19]
        };
        assert_eq!(slots, expected);
    }
    let mut c = character(Class::Fighter);
    let apply = |c: &mut Character, level, choice| apply_choice(c, A::Select { level, choice });
    let asi = F::Asi {
        bonuses: [0, 0, 2, 0, 0, 0],
    };
    let before = c.clone();
    assert!(apply(&mut c, 4, asi.clone()).is_err());
    assert_eq!(c, before);
    c.set_progression(Progression {
        level: 6,
        experience: 0,
    })
    .unwrap();
    let hp = c.derived().max_hp;
    apply(&mut c, 4, asi.clone()).unwrap();
    assert_eq!(c.scores[2], 16);
    assert_eq!(c.derived().max_hp, hp + 6);
    let before = c.clone();
    assert!(apply(&mut c, 4, asi.clone()).is_err());
    assert_eq!(c, before);
    assert!(
        c.set_progression(Progression {
            level: 3,
            experience: 0
        })
        .is_err()
    );
    assert_eq!(c, before);
    apply(&mut c, 6, F::Grappler { ability: 1 }).unwrap();
    assert_eq!(c.scores[1], 15);
    assert!(
        c.update(
            "Test".into(),
            Class::Wizard,
            "Human".into(),
            "Sage".into(),
            c.scores
        )
        .is_err()
    );
    c.set_progression(Progression {
        level: 8,
        experience: 0,
    })
    .unwrap();
    assert!(apply(&mut c, 8, F::Grappler { ability: 0 }).is_err());
    apply(
        &mut c,
        8,
        F::Manual {
            name: "Previously applied feat".into(),
        },
    )
    .unwrap();
    assert_eq!(c.feat_decisions.len(), 3);
    apply_choice(&mut c, A::UndoLast).unwrap();
    assert_eq!(c.scores[1], 15);
    apply_choice(&mut c, A::UndoLast).unwrap();
    assert_eq!(c.scores[1], 14);
    apply_choice(&mut c, A::UndoLast).unwrap();
    assert_eq!(c.scores, [14; 6]);
    assert!(apply_choice(&mut c, A::UndoLast).is_err());
}
#[test]
fn feat_prerequisite_cap_and_binary_history_validation() {
    use wayfarer_rules::progression::{AdvancementChange as A, FeatChoice as F, apply_choice};
    let mut c = character(Class::Wizard);
    c.set_progression(Progression {
        level: 19,
        experience: 0,
    })
    .unwrap();
    c.scores = [12, 12, 14, 14, 14, 19];
    let change = |choice| A::Select { level: 4, choice };
    for choice in [
        F::Grappler { ability: 0 },
        F::Asi {
            bonuses: [0, 0, 0, 0, 0, 2],
        },
        F::Asi {
            bonuses: [3, 0, 0, 0, 0, 0],
        },
        F::Asi {
            bonuses: [1, 0, 0, 0, 0, 0],
        },
        F::Manual { name: " ".into() },
    ] {
        let before = c.clone();
        assert!(apply_choice(&mut c, change(choice)).is_err());
        assert_eq!(c, before);
    }
    c.scores[1] = 13;
    assert!(apply_choice(&mut c, change(F::Grappler { ability: 2 })).is_err());
    apply_choice(&mut c, change(F::Grappler { ability: 0 })).unwrap();
    assert_eq!(c.scores[0], 13);
    apply_choice(
        &mut c,
        A::Select {
            level: 19,
            choice: F::Asi {
                bonuses: [0, 1, 0, 0, 0, 1],
            },
        },
    )
    .unwrap();
    assert_eq!(c.scores[5], 20);
    let mut bad = c.clone();
    bad.feat_decisions[1].level = 4;
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.feat_decisions[1].level = 3;
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.feat_decisions[1].choice = F::Grappler { ability: 1 };
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.scores[5] = 3;
    assert!(apply_choice(&mut bad, A::UndoLast).is_err());
    let mut bad = c.clone();
    bad.scores[0] = 3;
    bad.feat_decisions[1].choice = F::Asi {
        bonuses: [2, 0, 0, 0, 0, 0],
    };
    assert!(apply_choice(&mut bad, A::UndoLast).is_err());
    let value = serde_json::to_value(&c).unwrap();
    assert_eq!(
        serde_json::from_value::<Character>(value.clone()).unwrap(),
        c
    );
    let mut legacy = value;
    legacy.as_object_mut().unwrap().remove("feat_decisions");
    assert!(
        serde_json::from_value::<Character>(legacy)
            .unwrap()
            .feat_decisions
            .is_empty()
    );
}

#[test]
fn advancement_transport_preview_and_rejection() {
    let mut c = character(Class::Fighter);
    c.set_progression(Progression {
        level: 4,
        experience: 2700,
    })
    .unwrap();
    let command = json!({"action":"advancement","character":c,"change":{"operation":"select","level":4,"choice":{"kind":"asi","bonuses":[2,0,0,0,0,0]}}});
    let v = call(command.clone());
    assert_eq!(v["kind"], "sheet");
    assert_eq!(v["sheet"]["character"]["scores"][0], 16);
    let mut duplicate = command;
    duplicate["character"] = v["sheet"]["character"].clone();
    assert_eq!(call(duplicate)["kind"], "error");
    let undo = call(
        json!({"action":"advancement","character":v["sheet"]["character"],"change":{"operation":"undo_last"}}),
    );
    assert_eq!(undo["sheet"]["character"]["scores"][0], 14);
}

#[test]
fn multiclass_primary_abilities_and_atomic_level_allocation() {
    use wayfarer_rules::progression::{
        AdvancementChange, ClassLevel, FeatChoice, allocate, apply_choice, qualifies,
    };
    let p = |level| Progression {
        level,
        experience: 6500,
    };
    let a = |class, level| ClassLevel { class, level };
    for (class, _, _) in ALL {
        assert!(qualifies(class, [13; 6]));
        assert!(!qualifies(class, [12; 6]));
    }
    assert!(qualifies(Class::Fighter, [12, 13, 12, 12, 12, 12]));
    assert!(!qualifies(Class::Monk, [12, 13, 12, 12, 12, 12]));
    assert!(!qualifies(Class::Paladin, [13, 12, 12, 12, 12, 12]));
    let mut c = character(Class::Fighter);
    c.set_progression(p(4)).unwrap();
    apply_choice(
        &mut c,
        AdvancementChange::Select {
            level: 4,
            choice: FeatChoice::Asi {
                bonuses: [2, 0, 0, 0, 0, 0],
            },
        },
    )
    .unwrap();
    let original = c.clone();
    for secondary in [
        vec![a(Class::Wizard, 0)],
        vec![a(Class::Fighter, 1)],
        vec![a(Class::Wizard, 1), a(Class::Wizard, 1)],
        vec![a(Class::Wizard, 5)],
        vec![a(Class::Wizard, 1); 12],
    ] {
        assert!(allocate(&mut c, p(5), secondary).is_err());
        assert_eq!(c, original);
    }
    assert!(allocate(&mut c, p(5), vec![a(Class::Wizard, 2)]).is_err());
    assert_eq!(c, original);
    c.scores[3] = 12;
    let old = c.clone();
    assert!(allocate(&mut c, p(5), vec![a(Class::Wizard, 1)]).is_err());
    assert_eq!(c, old);
    c.scores[3] = 14;
    c.scores[0] = 12;
    c.scores[1] = 12;
    assert!(allocate(&mut c, p(5), vec![a(Class::Wizard, 1)]).is_err());
    c.scores[0] = 16;
    c.scores[1] = 14;
    allocate(&mut c, p(5), vec![a(Class::Wizard, 1)]).unwrap();
    assert_eq!(c.primary_level(), 4);
    assert_eq!(c.derived().max_hp, 12 + 3 * 8 + 6);
    assert_eq!(c.derived().proficiency, 3);
    assert_eq!(c.derived().saves[0], 6);
    assert_eq!(c.derived().saves[3], 2);
    assert!(c.mixed_hit_dice());
    assert!(c.secondary_spellcasting());
    let old = c.clone();
    assert!(c.set_progression(p(6)).is_err());
    assert_eq!(c, old);
    c.set_progression(Progression {
        level: 5,
        experience: 7000,
    })
    .unwrap();
    assert!(
        c.update(
            "Test".into(),
            Class::Wizard,
            "Human".into(),
            "Sage".into(),
            c.scores
        )
        .is_err()
    );
    assert!(
        apply_choice(
            &mut c,
            AdvancementChange::Select {
                level: 6,
                choice: FeatChoice::Manual {
                    name: "Not reached".into()
                }
            }
        )
        .is_err()
    );
    allocate(&mut c, p(6), vec![a(Class::Wizard, 2)]).unwrap();
    assert_eq!(c.primary_level(), 4);
    allocate(&mut c, p(6), vec![]).unwrap();
    assert_eq!(c.primary_level(), 6);
    assert!(!c.mixed_hit_dice());
    assert!(!c.secondary_spellcasting());
}
#[test]
fn mixed_hit_dice_and_primary_caster_limits_are_explicit() {
    use wayfarer_rules::{
        combat,
        progression::{ClassLevel, allocate},
        spellcasting,
    };
    let p = |level| Progression {
        level,
        experience: 0,
    };
    let a = |class, level| ClassLevel { class, level };
    let mut c = character(Class::Wizard);
    c.set_progression(p(3)).unwrap();
    spellcasting::apply(
        &mut c,
        spellcasting::Change::Add {
            name: "Magic Missile".into(),
        },
    )
    .unwrap();
    spellcasting::apply(
        &mut c,
        spellcasting::Change::Prepare {
            name: "Magic Missile".into(),
            prepared: true,
        },
    )
    .unwrap();
    combat::apply(&mut c, combat::Change::ShortRest { die: 1 }).unwrap();
    let old = c.clone();
    assert!(allocate(&mut c, p(4), vec![a(Class::Fighter, 1)]).is_err());
    assert_eq!(old, c);
    combat::apply(&mut c, combat::Change::LongRest).unwrap();
    allocate(&mut c, p(5), vec![a(Class::Fighter, 2)]).unwrap();
    assert_eq!(c.primary_level(), 3);
    assert_eq!(
        c.derived().spellcasting.unwrap().casting.slots,
        [4, 2, 0, 0, 0, 0, 0, 0, 0]
    );
    assert!(!c.secondary_spellcasting());
    assert!(combat::apply(&mut c, combat::Change::ShortRestDice { dice: vec![1] }).is_err());
    combat::apply(&mut c, combat::Change::ShortRestDice { dice: vec![] }).unwrap();
    let cast = || spellcasting::Change::Cast {
        name: "Magic Missile".into(),
        slot: 1,
        ritual: false,
        replace_concentration: false,
    };
    spellcasting::apply(&mut c, cast()).unwrap();
    assert_eq!(c.spellbook.spent[0], 1);
    allocate(
        &mut c,
        p(6),
        vec![a(Class::Fighter, 2), a(Class::Cleric, 1)],
    )
    .unwrap();
    assert_eq!(c.spellbook.spent[0], 1);
    assert_eq!(c.spellbook.entries.len(), 1);
    spellcasting::apply(&mut c, cast()).unwrap();
    assert_eq!(c.spellbook.spent[0], 2);
    let mut f = character(Class::Fighter);
    allocate(&mut f, p(3), vec![a(Class::Paladin, 1)]).unwrap();
    assert!(!f.mixed_hit_dice());
    combat::apply(&mut f, combat::Change::ShortRestDice { dice: vec![1, 2] }).unwrap();
    assert_eq!(f.combat.hit_dice_spent, 2);
    let mut saved = serde_json::to_value(&f).unwrap();
    saved["secondary_classes"][0]["class"] = json!("wizard");
    assert!(
        serde_json::from_value::<Character>(saved)
            .unwrap()
            .validate()
            .is_err()
    );
}
#[test]
fn multiclass_transport_legacy_and_roundtrip() {
    let c = character(Class::Fighter);
    let v = call(
        json!({"action":"multiclass","character":c,"progression":{"level":3,"experience":900},"secondary":[{"class":"rogue","level":1}]}),
    );
    assert_eq!(v["kind"], "sheet");
    let char: Character = serde_json::from_value(v["sheet"]["character"].clone()).unwrap();
    assert_eq!(char.primary_level(), 2);
    assert_eq!(char.secondary_classes[0].class, Class::Rogue);
    assert_eq!(
        serde_json::from_str::<Character>(&serde_json::to_string(&char).unwrap()).unwrap(),
        char
    );
    let mut old = serde_json::to_value(&c).unwrap();
    old.as_object_mut().unwrap().remove("secondary_classes");
    assert_eq!(serde_json::from_value::<Character>(old).unwrap(), c);
    let invalid = call(
        json!({"action":"multiclass","character":c,"progression":{"level":0,"experience":0},"secondary":[]}),
    );
    assert_eq!(invalid["kind"], "error");
}

#[test]
fn guided_origin_feat_choices_are_validated_derived_and_reversible() {
    use wayfarer_rules::origin::{Background, Language, Origin, Size, Species};
    use wayfarer_rules::progression::{AdvancementChange as A, apply_choice};
    let mut c = character(Class::Fighter);
    c.set_progression(Progression {
        level: 16,
        experience: 0,
    })
    .unwrap();
    let choose = |c: &mut Character, level, choice: Value| {
        apply_choice(
            c,
            A::Select {
                level,
                choice: serde_json::from_value(choice).unwrap(),
            },
        )
    };
    let alert = json!({"kind":"alert"});
    let savage = json!({"kind":"savage_attacker"});
    let skilled = |skills: [usize; 3]| json!({"kind":"skilled","skills":skills});
    let baseline = c.clone();
    choose(&mut c, 4, alert.clone()).unwrap();
    assert_eq!(
        c.derived().initiative,
        baseline.derived().initiative + c.derived().proficiency
    );
    assert!(choose(&mut c, 6, alert.clone()).is_err());
    choose(&mut c, 6, savage.clone()).unwrap();
    assert!(choose(&mut c, 8, savage.clone()).is_err());
    choose(&mut c, 8, skilled([0, 2, 5])).unwrap();
    assert_eq!(c.scores, baseline.scores);
    assert_eq!(c.hp, baseline.hp);
    for n in [0, 2, 5] {
        assert!(c.derived().automatic_proficient[n]);
        assert_eq!(
            c.derived().skills[n],
            baseline.derived().skills[n] + c.derived().proficiency
        );
    }
    for bad in [
        [0, 3, 4],
        [1, 1, 4],
        [1, 3, 1],
        [1, 3, 3],
        [18, 3, 4],
        [1, 18, 4],
        [1, 3, 18],
    ] {
        assert!(choose(&mut c, 12, skilled(bad)).is_err());
    }
    let mut manual = c.clone();
    manual.proficient[7] = true;
    assert!(choose(&mut manual, 12, skilled([1, 3, 7])).is_err());
    choose(&mut c, 12, skilled([1, 3, 4])).unwrap();
    assert!(c.derived().automatic_proficient[4]);
    let mut conflict = c.clone();
    conflict.proficient[0] = true;
    assert!(conflict.validate().is_err());
    let restored: Character = serde_json::from_value(serde_json::to_value(&c).unwrap()).unwrap();
    assert_eq!(restored, c);
    apply_choice(&mut c, A::UndoLast).unwrap();
    assert!(!c.derived().automatic_proficient[4]);
    assert!(c.derived().automatic_proficient[0]);
    apply_choice(&mut c, A::UndoLast).unwrap();
    assert!(!c.derived().automatic_proficient[0]);
    apply_choice(&mut c, A::UndoLast).unwrap();
    apply_choice(&mut c, A::UndoLast).unwrap();
    assert_eq!(c, baseline);
    let origin = |background, bonuses| Origin {
        species: Species::Human,
        size: Size::Medium,
        elf_lineage: None,
        background,
        languages: [Language::Dwarvish, Language::Elvish],
        base_scores: [14; 6],
        bonuses,
        feature_notes: vec![],
    };
    let mut criminal = baseline.clone();
    criminal
        .apply_origin(origin(Background::Criminal, [0, 2, 1, 0, 0, 0]))
        .unwrap();
    assert!(choose(&mut criminal, 4, alert).is_err());
    let mut soldier = baseline.clone();
    soldier
        .apply_origin(origin(Background::Soldier, [2, 1, 0, 0, 0, 0]))
        .unwrap();
    assert!(choose(&mut soldier, 4, savage).is_err());
    let granted = soldier.origin.as_ref().unwrap().background.skills()[0];
    let free = (0..18)
        .filter(|&n| !soldier.derived().effective_proficient[n])
        .take(2)
        .collect::<Vec<_>>();
    assert!(choose(&mut soldier, 4, skilled([granted, free[0], free[1]])).is_err());
    let mut trained = baseline.clone();
    let (_, options) = wayfarer_rules::origin::class_skill_options(Class::Fighter);
    trained.class_training = options[..2].to_vec();
    let non = (0..18)
        .filter(|n| !trained.class_training.contains(n))
        .take(2)
        .collect::<Vec<_>>();
    let trained_first = trained.class_training[0];
    assert!(choose(&mut trained, 4, skilled([trained_first, non[0], non[1]])).is_err());
    let mut allowed = soldier.clone();
    choose(&mut allowed, 4, json!({"kind":"alert"})).unwrap();
    let mut allowed = criminal.clone();
    choose(&mut allowed, 4, json!({"kind":"savage_attacker"})).unwrap();
    let mut raw = baseline.clone();
    raw.feat_decisions.push(
        serde_json::from_value(json!({"level":4,"choice":{"kind":"skilled","skills":[0,0,1]}}))
            .unwrap(),
    );
    assert!(raw.validate().is_err());
}

#[test]
fn native_advancement_readiness_tracks_starting_class_and_each_subclass() {
    use wayfarer_rules::{
        progression::{
            AdvancementChange as A, ClassLevel, FeatChoice as F, allocate, apply_choice,
        },
        subclasses::{self, CATALOG, Change, Subclass},
    };
    for (class, _, _) in ALL {
        let mut c = character(class);
        let definition = CATALOG.iter().find(|d| d.class == class).unwrap();
        for level in 1..=20 {
            c.set_progression(Progression {
                level,
                experience: 0,
            })
            .unwrap();
            let mut expected = vec![4, 8, 12, 16, 19];
            if class == Class::Fighter {
                expected.extend([6, 14]);
            }
            if class == Class::Rogue {
                expected.push(10);
            }
            expected.sort_unstable();
            expected.retain(|&n| n <= level);
            let d = c.derived();
            assert_eq!(d.unclaimed_feat_levels, expected);
            assert_eq!(
                d.available_subclasses,
                if level < 3 {
                    vec![]
                } else {
                    vec![definition.id]
                }
            );
        }
        subclasses::apply(
            &mut c,
            Change::Choose {
                subclass: definition.id,
            },
        )
        .unwrap();
        assert!(c.derived().available_subclasses.is_empty());
        subclasses::apply(
            &mut c,
            Change::Remove {
                subclass: definition.id,
            },
        )
        .unwrap();
        assert_eq!(c.derived().available_subclasses, vec![definition.id]);
        let before = c.clone();
        apply_choice(
            &mut c,
            A::Select {
                level: 4,
                choice: F::Manual {
                    name: "Original GM choice".into(),
                },
            },
        )
        .unwrap();
        assert!(!c.derived().unclaimed_feat_levels.contains(&4));
        apply_choice(&mut c, A::UndoLast).unwrap();
        assert_eq!(c, before);
        assert!(c.derived().unclaimed_feat_levels.contains(&4));
    }
    let mut mixed = character(Class::Fighter);
    allocate(
        &mut mixed,
        Progression {
            level: 5,
            experience: 0,
        },
        vec![ClassLevel {
            class: Class::Wizard,
            level: 2,
        }],
    )
    .unwrap();
    assert!(mixed.derived().unclaimed_feat_levels.is_empty());
    assert_eq!(
        mixed.derived().available_subclasses,
        vec![Subclass::Champion]
    );
    subclasses::apply(
        &mut mixed,
        Change::Choose {
            subclass: Subclass::Champion,
        },
    )
    .unwrap();
    allocate(
        &mut mixed,
        Progression {
            level: 7,
            experience: 0,
        },
        vec![ClassLevel {
            class: Class::Wizard,
            level: 3,
        }],
    )
    .unwrap();
    let d = mixed.derived();
    assert_eq!(d.unclaimed_feat_levels, vec![4]);
    assert_eq!(d.available_subclasses, vec![Subclass::Evoker]);
}
