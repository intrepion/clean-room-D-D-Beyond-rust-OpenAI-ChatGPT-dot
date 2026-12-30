use serde_json::{Value, json};
use wayfarer_rules::{
    Character, Class, RollMode,
    combat::{self, Attack, CONDITIONS, Change, Combat, Condition, WEAPONS},
};
fn hero() -> Character {
    Character::new(
        "Hero".into(),
        Class::Fighter,
        "Human".into(),
        "Sage".into(),
        [15, 14, 13, 12, 10, 8],
    )
    .unwrap()
}
fn apply(c: &mut Character, change: Change) {
    combat::apply(c, change).unwrap();
}
fn hit(c: &mut Character, amount: u16, critical: bool) {
    apply(c, Change::Damage { amount, critical })
}
fn atk(weapon: usize, dexterity: bool, versatile: bool) -> Attack {
    Attack {
        weapon,
        dexterity,
        versatile,
        training_override: None,
        magic_bonus: 0,
        resource: None,
    }
}
#[test]
fn temporary_hp_damage_death_saves_and_rest() {
    let mut c = hero();
    assert_eq!(c.hp, 11);
    apply(&mut c, Change::TemporaryHp { amount: 4 });
    apply(&mut c, Change::TemporaryHp { amount: 3 });
    hit(&mut c, 2, false);
    assert_eq!(c.combat.temporary_hp, 1);
    assert_eq!(c.hp, 11);
    hit(&mut c, 3, false);
    assert_eq!(c.hp, 9);
    assert_eq!(c.combat.temporary_hp, 0);
    apply(&mut c, Change::Heal { amount: 2 });
    assert_eq!(c.hp, 11);
    hit(&mut c, 11, false);
    assert_eq!(c.hp, 0);
    apply(&mut c, Change::DeathSave { roll: 10 });
    apply(&mut c, Change::DeathSave { roll: 9 });
    apply(&mut c, Change::DeathSave { roll: 15 });
    apply(&mut c, Change::DeathSave { roll: 19 });
    assert!(c.combat.stable);
    assert_eq!(c.combat.failures, 0);
    hit(&mut c, 1, false);
    assert!(!c.combat.stable);
    assert_eq!(c.combat.failures, 1);
    apply(&mut c, Change::DeathSave { roll: 20 });
    assert_eq!(c.hp, 1);
    assert_eq!(c.combat.failures, 0);
    apply(&mut c, Change::ShortRest { die: 5 });
    assert_eq!(c.hp, 7);
    assert_eq!(c.combat.hit_dice_spent, 1);
    apply(&mut c, Change::TemporaryHp { amount: 3 });
    apply(&mut c, Change::Exhaustion { level: 2 });
    apply(&mut c, Change::LongRest);
    assert_eq!(c.hp, 11);
    assert_eq!(c.combat.temporary_hp, 0);
    assert_eq!(c.combat.hit_dice_spent, 0);
    assert_eq!(c.combat.exhaustion, 1);
    hit(&mut c, 11, false);
    apply(&mut c, Change::Stabilize);
    assert!(c.combat.stable);
    hit(&mut c, 1, true);
    assert_eq!(c.combat.failures, 2);
    apply(&mut c, Change::DeathSave { roll: 1 });
    assert!(c.combat.dead);
    assert!(combat::apply(&mut c, Change::Heal { amount: 1 }).is_err());
    c.change_hp(1);
    assert!(!c.combat.dead);
}
#[test]
fn massive_damage_and_failure_atomicity() {
    let mut c = hero();
    hit(&mut c, 22, false);
    assert!(c.combat.dead);
    assert!(
        combat::apply(
            &mut c,
            Change::Damage {
                amount: 1,
                critical: false
            }
        )
        .is_err()
    );
    assert!(combat::apply(&mut c, Change::Stabilize).is_err());
    let mut c = hero();
    hit(&mut c, 11, false);
    hit(&mut c, 11, false);
    assert!(c.combat.dead);
    let mut c = hero();
    for x in [
        Change::Damage {
            amount: 10001,
            critical: false,
        },
        Change::Heal { amount: 10001 },
        Change::TemporaryHp { amount: 10001 },
        Change::DeathSave { roll: 10 },
        Change::Stabilize,
        Change::ShortRest { die: 0 },
        Change::ShortRest { die: 11 },
        Change::Exhaustion { level: 6 },
        Change::Coins {
            coins: [1000000, 0, 0, 0, 0],
        },
        Change::RemoveAttack { index: 0 },
        Change::AddAttack {
            attack: atk(999, false, false),
        },
    ] {
        let before = c.clone();
        assert!(combat::apply(&mut c, x).is_err());
        assert_eq!(before, c);
    }
    hit(&mut c, 1, false);
    apply(&mut c, Change::ShortRest { die: 1 });
    assert!(combat::apply(&mut c, Change::ShortRest { die: 1 }).is_err());
    hit(&mut c, 11, false);
    assert!(combat::apply(&mut c, Change::LongRest).is_err());
    assert!(combat::apply(&mut c, Change::ShortRest { die: 1 }).is_err());
    assert!(combat::apply(&mut c, Change::DeathSave { roll: 21 }).is_err());
    apply(&mut c, Change::Stabilize);
    assert!(combat::apply(&mut c, Change::DeathSave { roll: 10 }).is_err());
    hit(&mut c, 1, false);
    apply(&mut c, Change::DeathSave { roll: 1 });
    assert!(c.combat.dead);
    assert!(combat::apply(&mut c, Change::DeathSave { roll: 20 }).is_err());
}
#[test]
fn conditions_wallet_and_validation() {
    let mut c = hero();
    for condition in CONDITIONS {
        apply(
            &mut c,
            Change::Condition {
                condition,
                active: true,
            },
        );
        apply(
            &mut c,
            Change::Condition {
                condition,
                active: true,
            },
        );
    }
    assert_eq!(c.combat.conditions.len(), 14);
    apply(
        &mut c,
        Change::Condition {
            condition: Condition::Prone,
            active: false,
        },
    );
    assert_eq!(c.combat.conditions.len(), 13);
    apply(
        &mut c,
        Change::Coins {
            coins: [1, 2, 3, 4, 5],
        },
    );
    assert_eq!(c.combat.coins, [1, 2, 3, 4, 5]);
    let base = c.clone();
    let changes: [fn(&mut Combat); 11] = [
        |x| x.temporary_hp = 10001,
        |x| x.hit_dice_spent = 2,
        |x| x.successes = 3,
        |x| x.failures = 4,
        |x| x.exhaustion = 6,
        |x| x.conditions = vec![Condition::Prone; 15],
        |x| x.coins[0] = 1000000,
        |x| x.attacks = vec![atk(0, false, false); 31],
        |x| x.stable = true,
        |x| x.conditions = vec![Condition::Prone; 2],
        |x| x.attacks = vec![atk(999, false, false)],
    ];
    for f in changes {
        let mut invalid = base.clone();
        f(&mut invalid.combat);
        assert!(invalid.validate().is_err());
    }
    let mut z = hero();
    z.hp = 0;
    for f in [
        |x: &mut Combat| x.dead = true,
        |x: &mut Combat| x.failures = 3,
        |x: &mut Combat| {
            x.stable = true;
            x.dead = true;
        },
        |x: &mut Combat| {
            x.stable = true;
            x.successes = 1;
        },
        |x: &mut Combat| {
            x.stable = true;
            x.failures = 1;
        },
        |x: &mut Combat| {
            x.dead = true;
            x.failures = 3;
            x.successes = 1;
        },
    ] {
        let mut invalid = z.clone();
        f(&mut invalid.combat);
        assert!(invalid.validate().is_err());
    }
}
#[test]
fn all_weapon_definitions_attack_and_damage() {
    let mut c = hero();
    assert_eq!(WEAPONS.len(), 38);
    for (i, w) in WEAPONS.iter().enumerate() {
        let v = atk(i, w.ranged, false).view(&c).unwrap();
        assert_eq!(v.count, w.count);
        assert_eq!(v.sides, w.sides);
        assert_eq!(v.flat, i16::from(w.count == 0));
        assert_eq!(v.attack_bonus, 4);
        if w.versatile > 0 {
            assert_eq!(atk(i, false, true).view(&c).unwrap().sides, w.versatile);
        }
    }
    assert!(atk(0, true, false).view(&c).is_err());
    assert!(atk(0, false, true).view(&c).is_err());
    assert!(atk(999, false, false).view(&c).is_err());
    let mut a = atk(0, false, false);
    a.magic_bonus = 4;
    assert!(a.view(&c).is_err());
    for (class, weapon, trained) in [
        (Class::Wizard, 18, false),
        (Class::Monk, 26, true),
        (Class::Monk, 18, false),
        (Class::Rogue, 25, true),
        (Class::Rogue, 26, true),
        (Class::Rogue, 18, false),
        (Class::Paladin, 18, true),
    ] {
        c.class = class;
        assert_eq!(atk(weapon, false, false).view(&c).unwrap().trained, trained);
    }
    c.class = Class::Wizard;
    c.hp = c.derived().max_hp;
    let mut a = atk(25, true, false);
    a.training_override = Some(true);
    a.magic_bonus = 2;
    assert_eq!(a.view(&c).unwrap().attack_bonus, 6);
    a.training_override = Some(false);
    assert_eq!(a.view(&c).unwrap().attack_bonus, 4);
    apply(
        &mut c,
        Change::AddAttack {
            attack: atk(18, false, false),
        },
    );
    assert_eq!(
        combat::attack_roll(&c, 0, RollMode::Normal, &[19])
            .unwrap()
            .total,
        22
    );
    assert_eq!(
        combat::damage_roll(&c, 0, true, &[5, 5, 5, 5])
            .unwrap()
            .total,
        26
    );
    assert_eq!(combat::damage_roll(&c, 0, false, &[0, 0]).unwrap().total, 4);
    apply(
        &mut c,
        Change::AddAttack {
            attack: atk(32, true, false),
        },
    );
    assert_eq!(combat::damage_roll(&c, 1, true, &[]).unwrap().total, 3);
    assert!(combat::damage_roll(&c, 1, false, &[0]).is_err());
    assert!(combat::attack_roll(&c, 99, RollMode::Normal, &[0]).is_err());
    assert!(combat::damage_roll(&c, 99, false, &[]).is_err());
    apply(&mut c, Change::RemoveAttack { index: 0 });
    assert_eq!(c.combat.attacks.len(), 1);
    let mut low = hero();
    low.scores[0] = 3;
    low.hp = 1;
    apply(
        &mut low,
        Change::AddAttack {
            attack: atk(0, false, false),
        },
    );
    assert_eq!(combat::damage_roll(&low, 0, false, &[0]).unwrap().total, 0);
}
fn call(v: Value) -> Value {
    serde_json::from_slice(&wayfarer_rules::execute_json(v.to_string().as_bytes())).unwrap()
}
#[test]
fn api_and_migration() {
    let c = hero();
    assert_eq!(
        call(json!({"action":"weapon_catalog"}))["weapons"]
            .as_array()
            .unwrap()
            .len(),
        38
    );
    let v = call(
        json!({"action":"combat","character":c,"change":{"operation":"add_attack","attack":atk(0,false,false)}}),
    );
    let c = v["sheet"]["character"].clone();
    assert_eq!(
        call(
            json!({"action":"attack_roll","character":c,"index":0,"mode":"normal","entropy":[19]})
        )["roll"]["total"],
        24
    );
    assert_eq!(
        call(
            json!({"action":"damage_roll","character":c,"index":0,"critical":false,"entropy":[3]})
        )["roll"]["total"],
        6
    );
    assert_eq!(
        call(
            json!({"action":"combat","character":c,"change":{"operation":"exhaustion","level":6}})
        )["kind"],
        "error"
    );
    let mut old = c;
    old.as_object_mut().unwrap().remove("combat");
    let decoded: Character = serde_json::from_value(old).unwrap();
    assert_eq!(decoded.combat, Combat::default());
}
#[test]
fn invalid_character_and_entropy_are_rejected() {
    let mut invalid = hero();
    invalid.hp = 999;
    assert!(combat::apply(&mut invalid, Change::LongRest).is_err());
    assert!(combat::attack_roll(&invalid, 0, RollMode::Normal, &[0]).is_err());
    assert!(combat::damage_roll(&invalid, 0, false, &[]).is_err());
    let mut c = hero();
    apply(
        &mut c,
        Change::AddAttack {
            attack: atk(0, false, false),
        },
    );
    assert!(combat::damage_roll(&c, 0, false, &[]).is_err());
}
#[test]
fn maximum_collection_payload_fits_protocol() {
    use wayfarer_rules::{
        Item, MAX_DOCUMENT,
        collection::{Change as CollectionChange, Collection},
        origin::{Background, Language, Origin, Size, Species},
    };
    let mut c = hero();
    c.apply_origin(Origin {
        species: Species::Human,
        size: Size::Medium,
        elf_lineage: None,
        background: Background::Sage,
        languages: [Language::Elvish, Language::Draconic],
        base_scores: [10; 6],
        bonuses: [0, 0, 1, 2, 0, 0],
        feature_notes: vec!["🧭".repeat(200); 30],
    })
    .unwrap();
    c.inventory = vec![
        Item {
            name: "🧭".repeat(80),
            quantity: 999,
            ..Item::default()
        };
        100
    ];
    c.combat.attacks = vec![atk(0, false, false); 30];
    c.spellbook.entries = wayfarer_rules::spellcasting::SPELLS
        .iter()
        .map(|s| wayfarer_rules::spellcasting::SpellChoice {
            name: s.name.into(),
            prepared: false,
        })
        .collect();
    c.validate().unwrap();
    let mut collection = Collection::default();
    for _ in 0..20 {
        collection = collection
            .apply(CollectionChange::Add {
                character: c.clone(),
            })
            .unwrap()
            .collection;
    }
    for _ in 0..100 {
        collection
            .library
            .apply(wayfarer_rules::library::Change::Add {
                name: "🧭".repeat(100),
                description: "🧭".repeat(2000),
                data: wayfarer_rules::library::HomebrewData::Rule,
            })
            .unwrap();
    }
    use wayfarer_rules::campaign::{Campaign, Encounter, Participant, PartyMember, Session};
    let mut id = 1u32;
    let mut next_id = || {
        let n = id;
        id += 1;
        n
    };
    collection.campaigns.campaigns = (0..10)
        .map(|_| Campaign {
            id: next_id(),
            archived: false,
            dm_pins: Vec::new(),
            name: "🧭".repeat(80),
            notes: "🧭".repeat(1000),
            prep: None,
            npcs: Vec::new(),
            world: Vec::new(),
            quests: Vec::new(),
            templates: Vec::new(),
            rewards: Vec::new(),
            maps: Vec::new(),
            companions: Vec::new(),
            party: (0..10)
                .map(|_| PartyMember {
                    id: next_id(),
                    name: "🧭".repeat(80),
                    character_id: None,
                })
                .collect(),
            sessions: (0..24)
                .map(|_| Session {
                    id: next_id(),
                    date: "2026-12-29".into(),
                    title: "🧭".repeat(80),
                    notes: "\n".repeat(1200),
                    events: Vec::new(),
                    scenes: Vec::new(),
                    handouts: Vec::new(),
                    recap: None,
                    journals: Vec::new(),
                })
                .collect(),
            encounters: (0..4)
                .map(|_| Encounter {
                    id: next_id(),
                    name: "🧭".repeat(80),
                    round: 1,
                    turn: None,
                    undo_edit: None,
                    redo_edit: None,
                    history: Vec::new(),
                    completion: None,
                    spell_effects: Vec::new(),
                    participants: (0..30)
                        .map(|_| Participant {
                            id: next_id(),
                            name: "🧭".repeat(100),
                            source: "🧭".repeat(100),
                            ac: 40,
                            max_hp: 10000,
                            hp: 10000,
                            initiative: 100,
                            xp: None,
                            creature: None,
                            companion: None,
                            homebrew_snapshot: None,
                            resources: Default::default(),
                            conditions: Vec::new(),
                            concentration: None,
                            vitality: Default::default(),
                            death_saves: None,
                            economy: None,
                        })
                        .collect(),
                })
                .collect(),
        })
        .collect();
    collection.campaigns.next_id = id;
    collection.validate().unwrap();
    let cmd =
        json!({"action":"collection","collection":collection,"change":{"operation":"inspect"}})
            .to_string();
    assert!(cmd.len() < MAX_DOCUMENT, "payload: {}", cmd.len());
    assert_eq!(
        call(serde_json::from_str(&cmd).unwrap())["view"]["collection"]["characters"]
            .as_array()
            .unwrap()
            .len(),
        20
    );
    // A near-full existing collection remains readable. Reject growth beyond
    // the wire budget before committing, and allow reductions.
    let mut accepted = collection.clone();
    let ids = accepted
        .campaigns
        .campaigns
        .iter()
        .map(|c| c.id)
        .collect::<Vec<_>>();
    let mut rejected = false;
    for id in ids {
        let change = CollectionChange::Campaign {
            change: wayfarer_rules::campaign::Change::SetPrep {
                campaign: id,
                agenda: "\n".repeat(8192),
                brief: "\n".repeat(8192),
            },
        };
        match accepted.clone().apply(change) {
            Ok(view) => accepted = view.collection,
            Err(e) => {
                assert!(e.to_string().contains("Ledger storage budget"));
                rejected = true;
                break;
            }
        }
    }
    assert!(rejected);
    assert!(accepted.clone().apply(CollectionChange::Inspect).is_ok());
    let mut oversized = accepted.clone();
    oversized.campaigns.campaigns[0].prep = Some(wayfarer_rules::campaign::Preparation {
        agenda: "\n".repeat(8192),
        brief: "\n".repeat(8192),
        tasks: vec![],
    });
    oversized.campaigns.campaigns[1].prep = Some(wayfarer_rules::campaign::Preparation {
        agenda: "\n".repeat(8192),
        brief: "\n".repeat(8192),
        tasks: vec![],
    });
    assert!(
        serde_json::to_vec(&oversized).unwrap().len() > wayfarer_rules::collection::MAX_SAVED_BYTES
    );
    let first = oversized.campaigns.campaigns[0].id;
    assert!(
        oversized
            .apply(CollectionChange::Campaign {
                change: wayfarer_rules::campaign::Change::SetPrep {
                    campaign: first,
                    agenda: "shorter".into(),
                    brief: "".into()
                }
            })
            .is_ok()
    );
}

#[test]
fn direct_death_and_reset_preserve_temporary_hp() {
    let mut c = hero();
    c.hp = 0;
    c.combat.temporary_hp = 2;
    c.combat.die();
    assert!(c.combat.dead);
    assert_eq!(c.combat.failures, 3);
    c.validate().unwrap();
    c.combat.reset_death();
    assert!(!c.combat.dead);
    assert_eq!(c.combat.temporary_hp, 2);
    c.validate().unwrap();
}

fn feature(
    name: &str,
    maximum: u16,
    remaining: u16,
    recharge: combat::Recharge,
) -> combat::FeatureResource {
    combat::FeatureResource {
        name: name.into(),
        maximum,
        remaining,
        recharge,
        preset: None,
    }
}
#[test]
fn explicit_character_resources_refresh_on_correct_rest_and_inspiration_never_stacks() {
    use combat::Recharge::*;
    let mut c = hero();
    for r in [
        feature("Rally", 2, 1, ShortRest),
        feature("Ward", 3, 0, LongRest),
        feature("Talisman", 4, 2, Manual),
    ] {
        apply(&mut c, Change::AddFeature { resource: r });
    }
    apply(&mut c, Change::GrantInspiration);
    let old = c.clone();
    assert!(combat::apply(&mut c, Change::GrantInspiration).is_err());
    assert_eq!(c, old);
    apply(
        &mut c,
        Change::SpendFeature {
            name: "Rally".into(),
        },
    );
    assert_eq!(c.combat.features[0].remaining, 0);
    assert!(
        combat::apply(
            &mut c,
            Change::SpendFeature {
                name: "Rally".into()
            }
        )
        .is_err()
    );
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    assert_eq!(
        c.combat
            .features
            .iter()
            .map(|r| r.remaining)
            .collect::<Vec<_>>(),
        [2, 0, 2]
    );
    assert_eq!(c.combat.hit_dice_spent, 0);
    assert!(c.combat.heroic_inspiration);
    apply(
        &mut c,
        Change::SpendFeature {
            name: "Rally".into(),
        },
    );
    apply(&mut c, Change::LongRest);
    assert_eq!(
        c.combat
            .features
            .iter()
            .map(|r| r.remaining)
            .collect::<Vec<_>>(),
        [2, 3, 2]
    );
    assert!(c.combat.heroic_inspiration);
    apply(&mut c, Change::SpendInspiration);
    assert!(!c.combat.heroic_inspiration);
    assert!(combat::apply(&mut c, Change::SpendInspiration).is_err());
    apply(
        &mut c,
        Change::RestoreFeature {
            name: "Talisman".into(),
        },
    );
    assert_eq!(c.combat.features[2].remaining, 3);
    assert!(
        combat::apply(
            &mut c,
            Change::RestoreFeature {
                name: "Ward".into()
            }
        )
        .is_err()
    );
    apply(
        &mut c,
        Change::RemoveFeature {
            name: "Ward".into(),
        },
    );
    assert_eq!(c.combat.features.len(), 2);
    assert!(
        combat::apply(
            &mut c,
            Change::RemoveFeature {
                name: "Ward".into()
            }
        )
        .is_err()
    );
    assert!(
        combat::apply(
            &mut c,
            Change::SpendFeature {
                name: "Ward".into()
            }
        )
        .is_err()
    );
    assert!(
        combat::apply(
            &mut c,
            Change::RestoreFeature {
                name: "Ward".into()
            }
        )
        .is_err()
    );
    let json = serde_json::to_string(&c).unwrap();
    assert_eq!(serde_json::from_str::<Character>(&json).unwrap(), c);
}
#[test]
fn multi_die_short_rest_is_atomic_and_legacy_spell_rest_refreshes_features() {
    use combat::Recharge::*;
    let mut c = hero();
    c.set_progression(wayfarer_rules::progression::Progression {
        level: 3,
        experience: 900,
    })
    .unwrap();
    c.hp = 1;
    apply(
        &mut c,
        Change::AddFeature {
            resource: feature("Focus", 3, 0, ShortRest),
        },
    );
    for dice in [vec![1, 0], vec![1, 11], vec![1; 4]] {
        let old = c.clone();
        assert!(combat::apply(&mut c, Change::ShortRestDice { dice }).is_err());
        assert_eq!(c, old);
    }
    apply(&mut c, Change::ShortRestDice { dice: vec![4, 5] });
    assert_eq!(c.hp, 12);
    assert_eq!(c.combat.hit_dice_spent, 2);
    assert_eq!(c.combat.features[0].remaining, 3);
    apply(&mut c, Change::ShortRest { die: 1 });
    assert_eq!(c.hp, 14);
    assert_eq!(c.combat.hit_dice_spent, 3);
    apply(
        &mut c,
        Change::SpendFeature {
            name: "Focus".into(),
        },
    );
    wayfarer_rules::spellcasting::apply(
        &mut c,
        wayfarer_rules::spellcasting::Change::FinishShortRest,
    )
    .unwrap();
    assert_eq!(c.combat.features[0].remaining, 3);
    assert!(combat::apply(&mut c, Change::ShortRestDice { dice: vec![1] }).is_err());
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    assert_eq!(c.combat.hit_dice_spent, 3);
    c.hp = 0;
    let before = c.clone();
    assert!(combat::apply(&mut c, Change::ShortRestDice { dice: vec![] }).is_err());
    assert_eq!(c, before);
}
#[test]
fn feature_validation_bounds_and_legacy_defaults() {
    use combat::Recharge::*;
    let mut c = hero();
    let mut legacy = serde_json::to_value(&c).unwrap();
    legacy["combat"]
        .as_object_mut()
        .unwrap()
        .remove("heroic_inspiration");
    legacy["combat"].as_object_mut().unwrap().remove("features");
    assert_eq!(serde_json::from_value::<Character>(legacy).unwrap(), c);
    apply(
        &mut c,
        Change::AddFeature {
            resource: feature("Focus", 1, 1, Manual),
        },
    );
    for resource in [
        feature("", 1, 0, Manual),
        feature(" Focus ", 1, 0, Manual),
        feature("Other", 0, 0, Manual),
        feature("Other", 1000, 0, Manual),
        feature("Other", 1, 2, Manual),
        feature("focus", 1, 0, LongRest),
    ] {
        let old = c.clone();
        assert!(combat::apply(&mut c, Change::AddFeature { resource }).is_err());
        assert_eq!(c, old);
    }
    for i in 1..24 {
        apply(
            &mut c,
            Change::AddFeature {
                resource: feature(&format!("Use {i}"), 1, 0, Manual),
            },
        );
    }
    assert!(
        combat::apply(
            &mut c,
            Change::AddFeature {
                resource: feature("Extra", 1, 0, Manual)
            }
        )
        .is_err()
    );
}

#[test]
fn multi_hit_dice_apply_minimum_healing_per_die() {
    let mut c = Character::new(
        "Wanderer".into(),
        Class::Fighter,
        "Human".into(),
        "Sage".into(),
        [10, 10, 3, 10, 10, 10],
    )
    .unwrap();
    c.set_progression(wayfarer_rules::progression::Progression {
        level: 3,
        experience: 900,
    })
    .unwrap();
    c.hp = 1;
    apply(&mut c, Change::ShortRestDice { dice: vec![1, 2] });
    assert_eq!(c.hp, 3);
    assert_eq!(c.combat.hit_dice_spent, 2);
}

#[test]
fn edit_attacks_link_explicit_resources_and_keep_rolls_pure() {
    let mut c = hero();
    let a = atk(0, false, false);
    let old = serde_json::to_value(&a).unwrap();
    assert!(old.get("resource").is_none());
    assert_eq!(serde_json::from_value::<Attack>(old).unwrap(), a);
    apply(&mut c, Change::AddAttack { attack: a.clone() });
    assert!(combat::apply(&mut c, Change::SpendAttackResource { index: 0 }).is_err());
    assert!(combat::apply(&mut c, Change::SpendAttackResource { index: 99 }).is_err());
    apply(
        &mut c,
        Change::AddFeature {
            resource: feature("Focus", 2, 2, combat::Recharge::ShortRest),
        },
    );
    let mut edited = atk(25, true, false);
    edited.magic_bonus = 1;
    edited.resource = Some("Focus".into());
    assert!(
        combat::apply(
            &mut c,
            Change::EditAttack {
                index: 99,
                attack: edited.clone()
            }
        )
        .is_err()
    );
    let mut invalid = edited.clone();
    invalid.resource = Some("Missing".into());
    assert!(
        combat::apply(
            &mut c,
            Change::EditAttack {
                index: 0,
                attack: invalid
            }
        )
        .is_err()
    );
    assert_eq!(c.combat.attacks[0], a);
    apply(
        &mut c,
        Change::EditAttack {
            index: 0,
            attack: edited.clone(),
        },
    );
    assert_eq!(c.combat.attacks.len(), 1);
    assert_eq!(c.combat.attacks[0], edited);
    assert_eq!(c.derived().attacks[0].attack_bonus, 5);
    assert!(
        combat::apply(
            &mut c,
            Change::RemoveFeature {
                name: "Focus".into()
            }
        )
        .is_err()
    );
    combat::attack_roll(&c, 0, RollMode::Normal, &[18]).unwrap();
    combat::damage_roll(&c, 0, true, &[0, 1]).unwrap();
    assert_eq!(c.combat.features[0].remaining, 2);
    apply(&mut c, Change::SpendAttackResource { index: 0 });
    assert_eq!(c.combat.features[0].remaining, 1);
    apply(&mut c, Change::SpendAttackResource { index: 0 });
    assert_eq!(c.combat.features[0].remaining, 0);
    let old = c.clone();
    assert!(combat::apply(&mut c, Change::SpendAttackResource { index: 0 }).is_err());
    assert_eq!(c, old);
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    assert_eq!(c.combat.features[0].remaining, 2);
    edited.resource = None;
    apply(
        &mut c,
        Change::EditAttack {
            index: 0,
            attack: edited,
        },
    );
    apply(
        &mut c,
        Change::RemoveFeature {
            name: "Focus".into(),
        },
    );
    assert_eq!(c.combat.features.len(), 0);
}
#[test]
fn champion_critical_threshold_uses_fighter_level_not_total() {
    use wayfarer_rules::{
        progression::{ClassLevel, Progression, allocate},
        subclasses::{self, Subclass},
    };
    let mut c = hero();
    apply(
        &mut c,
        Change::AddAttack {
            attack: atk(0, false, false),
        },
    );
    let p = |level| Progression {
        level,
        experience: 0,
    };
    c.set_progression(p(3)).unwrap();
    assert_eq!(c.derived().attacks[0].critical_threshold, 20);
    subclasses::apply(
        &mut c,
        subclasses::Change::Choose {
            subclass: Subclass::Champion,
        },
    )
    .unwrap();
    assert_eq!(c.derived().attacks[0].critical_threshold, 19);
    c.set_progression(p(15)).unwrap();
    assert_eq!(c.derived().attacks[0].critical_threshold, 18);
    allocate(
        &mut c,
        p(16),
        vec![ClassLevel {
            class: Class::Rogue,
            level: 2,
        }],
    )
    .unwrap();
    assert_eq!(c.derived().attacks[0].critical_threshold, 19);
    subclasses::apply(
        &mut c,
        subclasses::Change::Remove {
            subclass: Subclass::Champion,
        },
    )
    .unwrap();
    assert_eq!(c.derived().attacks[0].critical_threshold, 20);
}

#[test]
fn guided_fighter_charges_recover_and_reconcile_without_granting_effects() {
    use combat::{FighterResource::*, Recharge::*};
    use wayfarer_rules::progression::{ClassLevel, Progression, allocate};
    let p = |level| Progression {
        level,
        experience: 0,
    };
    let add = |preset| Change::AddFighterFeature { preset };
    let spend = |name: &str| Change::SpendFeature { name: name.into() };
    let mut c = hero();
    assert_eq!(c.class, Class::Fighter);
    let old = c.clone();
    assert!(combat::apply(&mut c, add(ActionSurge)).is_err());
    assert!(combat::apply(&mut c, add(Indomitable)).is_err());
    assert_eq!(c, old);
    apply(&mut c, add(SecondWind));
    assert_eq!(c.combat.features[0].maximum, 2);
    assert_eq!(c.combat.features[0].recharge, ShortRestOne);
    assert_eq!(c.combat.features[0].preset, Some(SecondWind));
    assert!(combat::apply(&mut c, add(SecondWind)).is_err());
    apply(&mut c, spend("Second Wind"));
    apply(&mut c, spend("Second Wind"));
    let hp = c.hp;
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    assert_eq!(c.combat.features[0].remaining, 1);
    assert_eq!(c.hp, hp);
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    assert_eq!(c.combat.features[0].remaining, 2);
    apply(&mut c, spend("Second Wind"));
    c.set_progression(p(4)).unwrap();
    assert_eq!(
        (c.combat.features[0].remaining, c.combat.features[0].maximum),
        (2, 3)
    );
    apply(&mut c, add(ActionSurge));
    assert_eq!(c.combat.features[1].maximum, 1);
    c.set_progression(p(9)).unwrap();
    apply(&mut c, add(Indomitable));
    assert_eq!(c.combat.features[2].maximum, 1);
    apply(&mut c, spend("Action Surge"));
    apply(&mut c, spend("Indomitable"));
    c.set_progression(p(10)).unwrap();
    assert_eq!(
        (c.combat.features[0].remaining, c.combat.features[0].maximum),
        (3, 4)
    );
    c.set_progression(p(13)).unwrap();
    assert_eq!(
        (c.combat.features[2].remaining, c.combat.features[2].maximum),
        (1, 2)
    );
    c.set_progression(p(17)).unwrap();
    assert_eq!(
        (c.combat.features[1].remaining, c.combat.features[1].maximum),
        (1, 2)
    );
    assert_eq!(
        (c.combat.features[2].remaining, c.combat.features[2].maximum),
        (2, 3)
    );
    let old = c.clone();
    assert!(c.set_progression(p(8)).is_err());
    assert_eq!(c, old);
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    assert_eq!(c.combat.features[1].remaining, 2);
    assert_eq!(c.combat.features[2].remaining, 2);
    apply(&mut c, Change::LongRest);
    assert_eq!(c.combat.features[2].remaining, 3);
    let saved = serde_json::to_vec(&c).unwrap();
    assert_eq!(serde_json::from_slice::<Character>(&saved).unwrap(), c);
    let mut bad = c.clone();
    bad.combat.features[0].maximum = 5;
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.combat.features[0].recharge = Manual;
    assert!(bad.validate().is_err());
    let mut bad = c.clone();
    bad.combat.features[0].name = "Forged".into();
    assert!(bad.validate().is_err());
    let old = c.clone();
    assert!(
        c.update(
            c.name.clone(),
            Class::Rogue,
            c.ancestry.clone(),
            c.background.clone(),
            c.scores
        )
        .is_err()
    );
    assert_eq!(c, old);

    let mut c = hero();
    c.scores = [14; 6];
    // A total-level increase in another class does not increase Fighter charges.
    allocate(
        &mut c,
        p(10),
        vec![ClassLevel {
            class: Class::Rogue,
            level: 9,
        }],
    )
    .unwrap();
    apply(&mut c, add(SecondWind));
    assert_eq!(c.combat.features[0].maximum, 2);
    assert!(combat::apply(&mut c, add(ActionSurge)).is_err());
    let mut c = hero();
    c.scores = [14; 6];
    c.update(
        c.name.clone(),
        Class::Rogue,
        c.ancestry.clone(),
        c.background.clone(),
        c.scores,
    )
    .unwrap();
    assert!(combat::apply(&mut c, add(SecondWind)).is_err());
    allocate(
        &mut c,
        p(5),
        vec![ClassLevel {
            class: Class::Fighter,
            level: 4,
        }],
    )
    .unwrap();
    apply(&mut c, add(SecondWind));
    assert_eq!(c.combat.features[0].maximum, 3);
    let old = c.clone();
    assert!(allocate(&mut c, p(5), vec![]).is_err());
    assert_eq!(c, old);
}

#[test]
fn imported_custom_partial_recharge_is_bounded_and_manual_is_unchanged() {
    use combat::Recharge::*;
    let mut c = hero();
    apply(
        &mut c,
        Change::AddFeature {
            resource: feature("Custom", 3, 0, ShortRestOne),
        },
    );
    apply(
        &mut c,
        Change::AddFeature {
            resource: feature("Manual", 3, 0, Manual),
        },
    );
    apply(&mut c, Change::ShortRestDice { dice: vec![] });
    assert_eq!(c.combat.features[0].remaining, 1);
    assert_eq!(c.combat.features[1].remaining, 0);
    let custom = c.combat.features.clone();
    c.set_progression(wayfarer_rules::progression::Progression {
        level: 4,
        experience: 0,
    })
    .unwrap();
    assert_eq!(c.combat.features, custom);
    apply(&mut c, Change::LongRest);
    assert_eq!(c.combat.features[0].remaining, 3);
    assert_eq!(c.combat.features[1].remaining, 0);
}

#[test]
fn damage_mitigation_is_ordered_typed_bounded_and_pure() {
    let preview = |kind: &str, amount, resistant, vulnerable, immune| {
        call(
            json!({"action":"damage_preview","damage_type":kind,"amount":amount,
            "resistant":resistant,"vulnerable":vulnerable,"immune":immune}),
        )
    };
    for kind in [
        "acid",
        "bludgeoning",
        "cold",
        "fire",
        "force",
        "lightning",
        "necrotic",
        "piercing",
        "poison",
        "psychic",
        "radiant",
        "slashing",
        "thunder",
    ] {
        for (resistant, vulnerable, immune, expected) in [
            (false, false, false, 23),
            (true, false, false, 11),
            (false, true, false, 46),
            (true, true, false, 22),
            (true, true, true, 0),
            (false, false, true, 0),
            (true, false, true, 0),
            (false, true, true, 0),
        ] {
            let result = preview(kind, 23, resistant, vulnerable, immune);
            assert_eq!(result["kind"], "damage_preview");
            assert_eq!(result["preview"]["damage_type"], kind);
            assert_eq!(result["preview"]["amount"], expected);
        }
    }
    assert_eq!(
        preview("force", 1, true, false, false)["preview"]["amount"],
        0
    );
    assert_eq!(
        preview("fire", 0, false, true, false)["preview"]["amount"],
        0
    );
    assert_eq!(
        preview("fire", 10000, false, true, false)["preview"]["amount"],
        20000
    );
    assert_eq!(preview("fire", 10001, false, false, false)["kind"], "error");
    assert_eq!(preview("unknown", 12, false, false, false)["kind"], "error");
}

#[test]
fn named_temporary_modifiers_adjust_exact_stats_and_rolls_without_base_changes() {
    use combat::{EffectModifier, ModifierTarget::*};
    let mut c = hero();
    apply(
        &mut c,
        Change::AddAttack {
            attack: atk(0, false, false),
        },
    );
    let base = c.derived();
    let make = |source: &str, target, index, bonus| Change::AddModifier {
        modifier: EffectModifier {
            source: source.into(),
            target,
            index,
            bonus,
        },
    };
    for change in [
        make("Ward", ArmorClass, None, 2),
        make("Fatigue", Initiative, None, -2),
        make("Focus", SavingThrow, Some(1), 3),
        make("Focus", SavingThrow, Some(0), -1),
        make("Focus", Skill, Some(11), 2),
        make("Aim", WeaponAttack, None, 1),
    ] {
        apply(&mut c, change);
    }
    let d = c.derived();
    assert_eq!(d.ac, base.ac + 2);
    assert_eq!(d.initiative, base.initiative - 2);
    assert_eq!(d.saves[1], base.saves[1] + 3);
    assert_eq!(d.saves[0], base.saves[0] - 1);
    assert_eq!(d.skills[11], base.skills[11] + 2);
    assert_eq!(d.passive_perception, base.passive_perception + 2);
    assert_eq!(d.modifiers, base.modifiers);
    assert_eq!(d.max_hp, base.max_hp);
    assert_eq!(d.proficiency, base.proficiency);
    assert_eq!(d.attacks[0].attack_bonus, base.attacks[0].attack_bonus + 1);
    assert_eq!(d.attacks[0].damage_bonus, base.attacks[0].damage_bonus);
    assert_eq!(
        combat::attack_roll(&c, 0, RollMode::Normal, &[19])
            .unwrap()
            .total,
        20 + i64::from(d.attacks[0].attack_bonus)
    );
    let before = c.clone();
    for change in [
        make("ward", ArmorClass, None, 1),
        make("", ArmorClass, None, 1),
        make(" Bad", ArmorClass, None, 1),
        make("Invalid", ArmorClass, Some(1), 1),
        make("Invalid", SavingThrow, None, 1),
        make("Invalid", SavingThrow, Some(6), 1),
        make("Invalid", Skill, Some(18), 1),
        make("Invalid", Skill, None, 1),
        make("Invalid", Initiative, None, 0),
        make("Invalid", Initiative, None, 11),
        make("Invalid", Initiative, None, -11),
        Change::RemoveModifier { index: 99 },
    ] {
        assert!(combat::apply(&mut c, change).is_err());
        assert_eq!(c, before);
    }
    for _ in 0..6 {
        apply(&mut c, Change::RemoveModifier { index: 0 });
    }
    assert_eq!(c.derived(), base);
    c.update(
        c.name.clone(),
        Class::Wizard,
        c.ancestry.clone(),
        c.background.clone(),
        c.scores,
    )
    .unwrap();
    let base = c.derived().spellcasting.unwrap();
    apply(&mut c, make("Wand", SpellAttack, None, 2));
    apply(&mut c, make("Seal", SpellDc, None, 1));
    let d = c.derived().spellcasting.unwrap();
    assert_eq!(d.casting.attack, base.casting.attack + 2);
    assert_eq!(d.casting.dc, base.casting.dc + 1);
    let saved = serde_json::to_vec(&c).unwrap();
    assert_eq!(serde_json::from_slice::<Character>(&saved).unwrap(), c);
}

#[test]
fn temporary_modifier_capacity_and_ac_bounds_are_atomic() {
    use combat::{EffectModifier, ModifierTarget::*};
    let mut c = hero();
    c.scores[1] = 3;
    let make = |source: &str, target, bonus| Change::AddModifier {
        modifier: EffectModifier {
            source: source.into(),
            target,
            index: None,
            bonus,
        },
    };
    let old = c.clone();
    assert!(combat::apply(&mut c, make("Too low", ArmorClass, -10)).is_err());
    assert_eq!(c, old);
    for i in 0..12 {
        apply(&mut c, make(&format!("Source {i}"), Initiative, 1));
    }
    let old = c.clone();
    assert!(combat::apply(&mut c, make("Over capacity", Initiative, 1)).is_err());
    assert_eq!(c, old);
}

#[test]
fn nested_inventory_containers_track_carried_and_stored_weight_without_cycles() {
    let mut c = serde_json::to_value(hero()).unwrap();
    let add = |character: Value, item: Value| {
        call(json!({"action":"add_item","character":character,"item":item}))
    };
    let edit = |character: Value, index, item: Value| {
        call(json!({"action":"edit_item","character":character,"index":index,"item":item}))
    };
    let remove = |character: Value, index| {
        call(json!({"action":"remove_item","character":character,"index":index}))
    };
    let bag = json!({"name":"Backpack","quantity":1,"weight_hundredths":200,"container_id":0,"stored":false});
    let r = add(c, bag);
    assert_eq!(r["kind"], "sheet");
    c = r["sheet"]["character"].clone();
    let root = c["inventory"][0]["container_id"].as_u64().unwrap();
    assert!(root > 0);
    let nested = json!({"name":"Pouch","quantity":1,"weight_hundredths":100,"container_id":0,"parent_container":root});
    let r = add(c, nested);
    assert_eq!(r["kind"], "sheet");
    c = r["sheet"]["character"].clone();
    let pouch = c["inventory"][1]["container_id"].as_u64().unwrap();
    let r = add(
        c,
        json!({"name":"Coin","quantity":10,"weight_hundredths":5,"parent_container":pouch}),
    );
    assert_eq!(r["kind"], "sheet");
    c = r["sheet"]["character"].clone();
    let r = add(
        c,
        json!({"name":"Note","quantity":1,"parent_container":root}),
    );
    assert_eq!(
        r["sheet"]["derived"]["inventory"]["known_weight_hundredths"],
        350
    );
    assert_eq!(r["sheet"]["derived"]["inventory"]["unknown_quantity"], 1);
    c = r["sheet"]["character"].clone();
    let mut item = c["inventory"][0].clone();
    item["stored"] = json!(true);
    let r = edit(c, 0, item);
    assert_eq!(r["kind"], "sheet");
    assert_eq!(
        r["sheet"]["derived"]["inventory"]["known_weight_hundredths"],
        0
    );
    assert_eq!(
        r["sheet"]["derived"]["inventory"]["stored"]["known_weight_hundredths"],
        350
    );
    assert_eq!(
        r["sheet"]["derived"]["inventory"]["stored"]["unknown_quantity"],
        1
    );
    c = r["sheet"]["character"].clone();
    let mut item = c["inventory"][0].clone();
    item["parent_container"] = json!(pouch);
    item["stored"] = json!(false);
    assert_eq!(edit(c.clone(), 0, item)["kind"], "error");
    assert_eq!(remove(c.clone(), 0)["kind"], "error");
    let mut item = c["inventory"][1].clone();
    item["parent_container"] = json!(999);
    assert_eq!(edit(c.clone(), 1, item)["kind"], "error");
    let mut item = c["inventory"][1].clone();
    item["container_id"] = json!(root);
    assert_eq!(edit(c.clone(), 1, item)["kind"], "error");
    let mut item = c["inventory"][1].clone();
    item["stored"] = json!(true);
    assert_eq!(edit(c.clone(), 1, item)["kind"], "error");
    assert_eq!(
        add(
            c.clone(),
            json!({"name":"Bad bag","quantity":2,"container_id":0})
        )["kind"],
        "error"
    );
    assert_eq!(
        add(
            c.clone(),
            json!({"name":"Fake bag","quantity":1,"container_id":999})
        )["kind"],
        "error"
    );
    let mut item = c["inventory"][2].clone();
    item["parent_container"] = Value::Null;
    let r = edit(c, 2, item);
    assert_eq!(
        r["sheet"]["derived"]["inventory"]["known_weight_hundredths"],
        50
    );
    assert_eq!(
        r["sheet"]["derived"]["inventory"]["stored"]["known_weight_hundredths"],
        300
    );
    let c = r["sheet"]["character"].clone();
    let r = call(json!({"action":"inspect","character":c}));
    assert_eq!(r["kind"], "sheet");
    assert_eq!(r["sheet"]["character"], c);
}

#[test]
fn container_id_allocation_bounds_and_invalid_derived_links_are_safe() {
    let mut c = serde_json::to_value(hero()).unwrap();
    let add = |character: Value, item: Value| {
        call(json!({"action":"add_item","character":character,"item":item}))
    };
    let edit = |character: Value, index, item: Value| {
        call(json!({"action":"edit_item","character":character,"index":index,"item":item}))
    };
    let remove = |character: Value, index| {
        call(json!({"action":"remove_item","character":character,"index":index}))
    };
    assert_eq!(
        add(
            c.clone(),
            json!({"name":"Ordinary","quantity":1,"stored":true})
        )["kind"],
        "error"
    );
    let mut bad = c.clone();
    bad["next_container_id"] = json!(0);
    assert_eq!(
        call(json!({"action":"inspect","character":bad}))["kind"],
        "error"
    );
    let mut bad = c.clone();
    bad["next_container_id"] = json!(u32::MAX);
    assert_eq!(
        add(bad, json!({"name":"Bag","quantity":1,"container_id":0}))["kind"],
        "error"
    );
    let r = add(c, json!({"name":"Bag","quantity":1}));
    c = r["sheet"]["character"].clone();
    let item = json!({"name":"Bag","quantity":1,"container_id":0});
    let r = edit(c, 0, item.clone());
    assert_eq!(r["kind"], "sheet");
    c = r["sheet"]["character"].clone();
    let first = c["inventory"][0]["container_id"].as_u64().unwrap();
    assert_eq!(edit(c.clone(), 0, item.clone())["kind"], "error");
    let r = remove(c, 0);
    assert_eq!(r["kind"], "sheet");
    c = r["sheet"]["character"].clone();
    let r = add(c, item.clone());
    assert_eq!(r["kind"], "sheet");
    c = r["sheet"]["character"].clone();
    assert!(c["inventory"][0]["container_id"].as_u64().unwrap() > first);
    for i in 1..20 {
        let r = add(
            c,
            json!({"name":format!("Bag {i}"),"quantity":1,"container_id":0}),
        );
        assert_eq!(r["kind"], "sheet");
        c = r["sheet"]["character"].clone();
    }
    assert_eq!(add(c.clone(), item)["kind"], "error");
    for invalid_id in [
        0,
        c["next_container_id"].as_u64().unwrap(),
        c["inventory"][1]["container_id"].as_u64().unwrap(),
    ] {
        let mut bad = c.clone();
        bad["inventory"][0]["container_id"] = json!(invalid_id);
        assert_eq!(
            call(json!({"action":"inspect","character":bad}))["kind"],
            "error"
        );
    }
    let id = c["inventory"][0]["container_id"].as_u64().unwrap();
    let mut bad = c.clone();
    bad["inventory"][0]["parent_container"] = json!(id);
    let bad: Character = serde_json::from_value(bad).unwrap();
    assert!(bad.validate().is_err());
    let _ = bad.derived();
    let mut bad = c.clone();
    bad["inventory"][0]["parent_container"] = json!(99999);
    let bad: Character = serde_json::from_value(bad).unwrap();
    assert!(bad.validate().is_err());
    let _ = bad.derived();
    let mut item = c["inventory"][0].clone();
    item["container_id"] = Value::Null;
    let r = edit(c, 0, item);
    assert_eq!(r["kind"], "sheet");
}
