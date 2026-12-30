use serde_json::{Value, json};
use wayfarer_rules::{
    Character, Class,
    origin::{Background, ElfLineage, Language, Origin, Size, Species},
};
fn example() -> Origin {
    Origin {
        species: Species::Elf,
        size: Size::Medium,
        elf_lineage: Some(ElfLineage::Wood),
        background: Background::Sage,
        languages: [Language::Dwarvish, Language::Elvish],
        base_scores: [10; 6],
        bonuses: [0, 0, 1, 2, 0, 0],
        feature_notes: vec!["My feat".into()],
    }
}
fn hero() -> Character {
    Character::new(
        "Hero".into(),
        Class::Wizard,
        "Human".into(),
        "Sage".into(),
        [10; 6],
    )
    .unwrap()
}
#[test]
fn each_species_and_background() {
    for (species, size, lineage, speed, dark) in [
        (Species::Dragonborn, Size::Medium, None, 30, 60),
        (Species::Dwarf, Size::Medium, None, 30, 120),
        (Species::Elf, Size::Medium, Some(ElfLineage::Drow), 30, 120),
        (Species::Elf, Size::Medium, Some(ElfLineage::High), 30, 60),
        (Species::Elf, Size::Medium, Some(ElfLineage::Wood), 35, 60),
        (Species::Gnome, Size::Small, None, 30, 60),
        (Species::Goliath, Size::Medium, None, 35, 0),
        (Species::Halfling, Size::Small, None, 30, 0),
        (Species::Human, Size::Small, None, 30, 0),
        (Species::Orc, Size::Medium, None, 30, 120),
        (Species::Tiefling, Size::Medium, None, 30, 60),
    ] {
        let mut o = example();
        o.species = species;
        o.size = size;
        o.elf_lineage = lineage;
        assert!(o.validate().is_ok());
        let summary = o.summary();
        assert_eq!(summary.speed, speed);
        assert_eq!(summary.darkvision, dark);
        assert!(!summary.traits.is_empty());
        assert!(!species.label().is_empty());
    }
    for (background, indices, skills, feat) in [
        (
            Background::Acolyte,
            [3, 4, 5],
            [6, 14],
            "Magic Initiate (Cleric)",
        ),
        (Background::Criminal, [1, 2, 3], [15, 16], "Alert"),
        (
            Background::Sage,
            [2, 3, 4],
            [2, 5],
            "Magic Initiate (Wizard)",
        ),
        (Background::Soldier, [0, 1, 2], [3, 7], "Savage Attacker"),
    ] {
        let mut o = example();
        o.background = background;
        o.bonuses = [0; 6];
        for i in indices {
            o.bonuses[i] = 1;
        }
        assert_eq!(o.background.abilities(), indices);
        assert_eq!(o.background.skills(), skills);
        assert_eq!(o.summary().feat, feat);
        assert!(!o.background.label().is_empty());
        assert!(!o.summary().tool.is_empty());
        assert!(o.validate().is_ok());
    }
    for language in [
        Language::CommonSignLanguage,
        Language::Draconic,
        Language::Dwarvish,
        Language::Elvish,
        Language::Giant,
        Language::Gnomish,
        Language::Goblin,
        Language::Halfling,
        Language::Orc,
    ] {
        assert!(!language.label().is_empty());
    }
}
#[test]
fn validates_origins_and_no_double_bonus() {
    let base = example();
    let changes: [fn(&mut Origin); 10] = [
        |o| o.size = Size::Small,
        |o| o.elf_lineage = None,
        |o| o.species = Species::Dwarf,
        |o| o.languages[1] = o.languages[0],
        |o| o.feature_notes = vec!["".into()],
        |o| o.feature_notes = vec!["a".into(); 31],
        |o| o.bonuses = [3, 0, 0, 0, 0, 0],
        |o| o.bonuses = [1, 0, 1, 1, 0, 0],
        |o| o.bonuses = [0; 6],
        |o| o.base_scores[2] = 20,
    ];
    for change in changes {
        let mut o = base.clone();
        change(&mut o);
        assert!(o.validate().is_err());
    }
    let mut o = base.clone();
    o.base_scores[0] = 2;
    assert!(o.validate().is_err());
    let mut o = base.clone();
    o.species = Species::Gnome;
    o.size = Size::Medium;
    o.elf_lineage = None;
    assert!(o.validate().is_err());
    let mut c = hero();
    let old = c.clone();
    let mut invalid = base.clone();
    invalid.size = Size::Small;
    assert!(c.apply_origin(invalid).is_err());
    assert_eq!(c, old);
    c.apply_origin(base.clone()).unwrap();
    let scores = c.scores;
    assert_eq!(scores, [10, 10, 11, 12, 10, 10]);
    c.apply_origin(base).unwrap();
    assert_eq!(c.scores, scores);
    assert!(c.derived().effective_proficient[2]);
    assert_eq!(c.derived().skills[2], 3);
    c.proficient[2] = true;
    assert_eq!(c.derived().skills[2], 3);
    let mut invalid = c.clone();
    invalid.ancestry = "Not elf".into();
    assert!(invalid.validate().is_err());
    let mut invalid = c.clone();
    invalid.background = "Other".into();
    assert!(invalid.validate().is_err());
    let mut d = example();
    d.species = Species::Dwarf;
    d.elf_lineage = None;
    c.apply_origin(d).unwrap();
    assert_eq!(c.derived().max_hp, 7);
}
fn call(v: Value) -> Value {
    serde_json::from_slice(&wayfarer_rules::execute_json(v.to_string().as_bytes())).unwrap()
}
#[test]
fn transport_and_clear() {
    let c = hero();
    let v = call(json!({"action":"origin","character":c,"origin":example()}));
    assert_eq!(v["sheet"]["derived"]["origin"]["speed"], 35);
    let with_origin = v["sheet"]["character"].clone();
    let v = call(json!({"action":"clear_origin","character":with_origin}));
    assert!(v["sheet"]["derived"]["origin"].is_null());
    assert_eq!(
        v["sheet"]["character"]["scores"],
        json!([10, 10, 11, 12, 10, 10])
    );
    let mut invalid = c;
    invalid.hp = 999;
    assert_eq!(
        call(json!({"action":"clear_origin","character":invalid}))["kind"],
        "error"
    );
    assert_eq!(
        call(json!({"action":"origin","character":invalid,"origin":example()}))["kind"],
        "error"
    );
}

#[test]
fn guided_class_training_all_classes_and_origin_conflicts() {
    use wayfarer_rules::origin::class_skill_options;
    for (class, count) in [
        (Class::Barbarian, 2),
        (Class::Bard, 3),
        (Class::Cleric, 2),
        (Class::Druid, 2),
        (Class::Fighter, 2),
        (Class::Monk, 2),
        (Class::Paladin, 2),
        (Class::Ranger, 3),
        (Class::Rogue, 4),
        (Class::Sorcerer, 2),
        (Class::Warlock, 2),
        (Class::Wizard, 2),
    ] {
        let (required, choices) = class_skill_options(class);
        assert_eq!(required, count);
        let c =
            Character::new("Hero".into(), class, "Human".into(), "Sage".into(), [10; 6]).unwrap();
        let v = call(json!({"action":"class_training","character":c,"skills":choices[..count]}));
        assert_eq!(v["sheet"]["derived"]["class_skill_count"], count);
        for &i in &choices[..count] {
            assert_eq!(v["sheet"]["derived"]["skills"][i], 2);
        }
        let mut trained: Character =
            serde_json::from_value(v["sheet"]["character"].clone()).unwrap();
        let invalid = call(json!({"action":"class_training","character":trained,"skills":[999]}));
        assert_eq!(invalid["kind"], "error");
        let invalid = call(
            json!({"action":"class_training","character":trained,"skills":vec![choices[0];count]}),
        );
        assert_eq!(invalid["kind"], "error");
        if class != Class::Wizard {
            trained
                .update(
                    "Hero".into(),
                    Class::Wizard,
                    "Human".into(),
                    "Sage".into(),
                    [10; 6],
                )
                .unwrap();
            assert!(trained.class_training.is_empty());
        }
    }
    let mut c = hero();
    c.apply_origin(example()).unwrap();
    assert_eq!(
        call(json!({"action":"class_training","character":c,"skills":[2,5]}))["kind"],
        "error"
    );
    let v = call(json!({"action":"class_training","character":c,"skills":[6,9]}));
    assert_eq!(v["sheet"]["derived"]["automatic_proficient"][6], true);
    let mut d = example();
    d.species = Species::Dwarf;
    d.elf_lineage = None;
    c.apply_origin(d).unwrap();
    c.change_hp(i16::MAX);
    let cleared = call(json!({"action":"clear_origin","character":c}));
    assert_eq!(cleared["sheet"]["character"]["hp"], 6);
    let mut bad = hero();
    bad.hp = 999;
    assert_eq!(
        call(json!({"action":"class_training","character":bad,"skills":[]}))["kind"],
        "error"
    );
}

#[test]
fn same_class_preserves_training_and_invalid_eligible_skill_rejected() {
    let mut c = hero();
    c.class_training = vec![2, 5];
    c.validate().unwrap();
    c.update(
        "New".into(),
        Class::Wizard,
        "Human".into(),
        "Sage".into(),
        [10; 6],
    )
    .unwrap();
    assert_eq!(c.class_training, vec![2, 5]);
    assert_eq!(
        call(json!({"action":"class_training","character":c,"skills":[999,5]}))["kind"],
        "error"
    );
    assert_eq!(
        call(json!({"action":"class_training","character":c,"skills":[]}))["sheet"]["character"]["class_training"],
        json!([])
    );
}

#[test]
fn eligible_but_incomplete_training_rejected() {
    let c = hero();
    assert_eq!(
        call(json!({"action":"class_training","character":c,"skills":[2]}))["kind"],
        "error"
    );
}

#[test]
fn reapply_origin_preserves_recorded_advancement_and_rejects_overflow() {
    use wayfarer_rules::progression::{AdvancementChange, FeatChoice, Progression, apply_choice};
    let mut c = hero();
    c.apply_origin(example()).unwrap();
    c.set_progression(Progression {
        level: 4,
        experience: 0,
    })
    .unwrap();
    apply_choice(
        &mut c,
        AdvancementChange::Select {
            level: 4,
            choice: FeatChoice::Asi {
                bonuses: [0, 0, 0, 2, 0, 0],
            },
        },
    )
    .unwrap();
    assert_eq!(c.scores[3], 14);
    assert_eq!(c.origin.as_ref().unwrap().base_scores[3], 10);
    c.apply_origin(example()).unwrap();
    assert_eq!(c.scores[3], 14);
    let mut over = example();
    over.base_scores[3] = 18;
    let old = c.clone();
    assert!(c.apply_origin(over).is_err());
    assert_eq!(c, old);
}

#[test]
fn alert_initiative_uses_total_proficiency_only_with_guided_background() {
    use wayfarer_rules::progression::{ClassLevel, Progression, allocate};
    let mut c = hero();
    c.background = "Criminal".into();
    assert_eq!(c.derived().initiative, 0);
    let mut o = example();
    o.background = Background::Criminal;
    o.base_scores = [14; 6];
    o.bonuses = [0, 2, 1, 0, 0, 0];
    c.apply_origin(o.clone()).unwrap();
    assert_eq!(c.derived().initiative, 5);
    c.set_progression(Progression {
        level: 5,
        experience: 0,
    })
    .unwrap();
    assert_eq!(c.derived().initiative, 6);
    allocate(
        &mut c,
        Progression {
            level: 6,
            experience: 0,
        },
        vec![ClassLevel {
            class: Class::Fighter,
            level: 2,
        }],
    )
    .unwrap();
    assert_eq!(c.derived().initiative, 6);
    c.origin = None;
    assert_eq!(c.derived().initiative, 3);
    let mut alt = example();
    alt.base_scores = [14; 6];
    c.apply_origin(alt).unwrap();
    assert_eq!(c.derived().initiative, 2);
}
#[test]
fn human_resourceful_grants_single_inspiration_after_long_rest_only() {
    use wayfarer_rules::combat::{self, Change};
    let mut c = hero();
    combat::apply(&mut c, Change::LongRest).unwrap();
    assert!(!c.combat.heroic_inspiration);
    let mut o = example();
    o.species = Species::Human;
    o.elf_lineage = None;
    c.apply_origin(o).unwrap();
    assert!(!c.combat.heroic_inspiration);
    combat::apply(&mut c, Change::ShortRestDice { dice: vec![] }).unwrap();
    assert!(!c.combat.heroic_inspiration);
    combat::apply(&mut c, Change::LongRest).unwrap();
    assert!(c.combat.heroic_inspiration);
    combat::apply(&mut c, Change::LongRest).unwrap();
    assert!(c.combat.heroic_inspiration);
    combat::apply(&mut c, Change::SpendInspiration).unwrap();
    assert!(!c.combat.heroic_inspiration);
    combat::apply(&mut c, Change::LongRest).unwrap();
    assert!(c.combat.heroic_inspiration);
    combat::apply(&mut c, Change::SpendInspiration).unwrap();
    c.apply_origin(example()).unwrap();
    combat::apply(&mut c, Change::LongRest).unwrap();
    assert!(!c.combat.heroic_inspiration);
}
