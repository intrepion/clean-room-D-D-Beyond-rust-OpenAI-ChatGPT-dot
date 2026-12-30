use serde_json::Value;
use wayfarer_rules::{
    collection::{Change as CollectionChange, Collection},
    library::{Change, HomebrewData, HomebrewEntry, Library, RULES, ReferenceKey},
};
fn add(l: &mut Library, data: HomebrewData) {
    l.apply(Change::Add {
        name: "Original".into(),
        description: "A local note.\r\nSecond\tline.".into(),
        data,
    })
    .unwrap();
}
#[test]
fn structured_homebrew_bookmarks_and_stable_ids() {
    let mut l = Library::default();
    add(
        &mut l,
        HomebrewData::Spell {
            level: 2,
            school: "Evocation".into(),
            ritual: false,
            concentration: true,
            details: None,
        },
    );
    add(
        &mut l,
        HomebrewData::Item {
            weight_quarters: 4,
            cost_cp: 100,
            details: None,
        },
    );
    add(
        &mut l,
        HomebrewData::Creature {
            ac: 12,
            hp: 8,
            initiative: -1,
            details: None,
        },
    );
    add(&mut l, HomebrewData::Rule);
    for key in [
        ReferenceKey::Spell {
            name: "Fireball".into(),
        },
        ReferenceKey::Weapon { index: 1 },
        ReferenceKey::Rule {
            key: "d20-checks".into(),
        },
        ReferenceKey::Homebrew { id: 1 },
    ] {
        l.apply(Change::Bookmark {
            key: key.clone(),
            enabled: true,
        })
        .unwrap();
        l.apply(Change::Bookmark {
            key: key.clone(),
            enabled: true,
        })
        .unwrap();
        assert!(l.bookmarks.contains(&key));
    }
    assert_eq!(l.bookmarks.len(), 4);
    l.apply(Change::Edit {
        id: 1,
        name: "New title".into(),
        description: "New original description".into(),
        data: HomebrewData::Rule,
    })
    .unwrap();
    assert_eq!(l.homebrew[0].id, 1);
    assert!(l.bookmarks.contains(&ReferenceKey::Homebrew { id: 1 }));
    l.apply(Change::Delete { id: 1 }).unwrap();
    assert!(!l.bookmarks.contains(&ReferenceKey::Homebrew { id: 1 }));
    add(&mut l, HomebrewData::Rule);
    assert_eq!(l.homebrew.last().unwrap().id, 5);
    l.apply(Change::Bookmark {
        key: ReferenceKey::Rule {
            key: "d20-checks".into(),
        },
        enabled: false,
    })
    .unwrap();
    assert_eq!(l.bookmarks.len(), 2);
}
#[test]
fn malformed_records_are_atomic() {
    let mut l = Library::default();
    add(&mut l, HomebrewData::Rule);
    for data in [
        HomebrewData::Spell {
            level: 10,
            school: "Evocation".into(),
            ritual: false,
            concentration: false,
            details: None,
        },
        HomebrewData::Spell {
            level: 0,
            school: "".into(),
            ritual: false,
            concentration: false,
            details: None,
        },
        HomebrewData::Item {
            weight_quarters: 40001,
            cost_cp: 0,
            details: None,
        },
        HomebrewData::Item {
            weight_quarters: 0,
            cost_cp: 100000001,
            details: None,
        },
        HomebrewData::Creature {
            ac: 0,
            hp: 10,
            initiative: 0,
            details: None,
        },
        HomebrewData::Creature {
            ac: 10,
            hp: 0,
            initiative: 0,
            details: None,
        },
        HomebrewData::Creature {
            ac: 10,
            hp: 10,
            initiative: 31,
            details: None,
        },
    ] {
        let before = l.clone();
        assert!(
            l.apply(Change::Add {
                name: "x".into(),
                description: "y".into(),
                data
            })
            .is_err()
        );
        assert_eq!(l, before);
    }
    for (name, description) in [
        ("".into(), "x".into()),
        ("x".into(), " ".into()),
        ("x".into(), "a".repeat(2001)),
        ("x".into(), "bad\u{0000}".into()),
    ] {
        assert!(
            l.apply(Change::Add {
                name,
                description,
                data: HomebrewData::Rule
            })
            .is_err()
        );
    }
    for key in [
        ReferenceKey::Spell {
            name: "Unknown".into(),
        },
        ReferenceKey::Weapon { index: 999 },
        ReferenceKey::Rule {
            key: "bogus".into(),
        },
        ReferenceKey::Homebrew { id: 999 },
    ] {
        assert!(l.apply(Change::Bookmark { key, enabled: true }).is_err());
    }
    assert!(
        l.apply(Change::Edit {
            id: 999,
            name: "x".into(),
            description: "y".into(),
            data: HomebrewData::Rule
        })
        .is_err()
    );
    assert!(l.apply(Change::Delete { id: 999 }).is_err());
}
#[test]
fn validation_limits_duplicate_ids_and_backups() {
    let mut l = Library::default();
    add(&mut l, HomebrewData::Rule);
    let key = ReferenceKey::Rule {
        key: "d20-checks".into(),
    };
    l.apply(Change::Bookmark {
        key: key.clone(),
        enabled: true,
    })
    .unwrap();
    let changes: [fn(&mut Library); 10] = [
        |x| x.version = 2,
        |x| x.next_id = 0,
        |x| x.bookmarks = vec![ReferenceKey::Weapon { index: 0 }; 501],
        |x| x.homebrew = vec![x.homebrew[0].clone(); 101],
        |x| x.homebrew[0].id = 0,
        |x| x.homebrew[0].id = x.next_id,
        |x| x.homebrew.push(x.homebrew[0].clone()),
        |x| x.homebrew[0].name = "".into(),
        |x| x.bookmarks.push(x.bookmarks[0].clone()),
        |x| x.bookmarks.push(ReferenceKey::Weapon { index: 999 }),
    ];
    for f in changes {
        let mut b = l.clone();
        f(&mut b);
        assert!(b.validate().is_err());
    }
    let mut x = Library {
        next_id: u32::MAX,
        ..Library::default()
    };
    assert!(
        x.apply(Change::Add {
            name: "x".into(),
            description: "y".into(),
            data: HomebrewData::Rule
        })
        .is_err()
    );
    let c = Collection {
        library: l.clone(),
        ..Collection::default()
    };
    let v = c
        .clone()
        .apply(CollectionChange::Library {
            change: Change::Bookmark {
                key,
                enabled: false,
            },
        })
        .unwrap();
    assert!(v.collection.library.bookmarks.is_empty());
    assert!(v.sheet.is_none());
    let mut bad = c.clone();
    bad.library.version = 0;
    assert!(bad.apply(CollectionChange::Inspect).is_err());
    let mut old = serde_json::to_value(&c).unwrap();
    old.as_object_mut().unwrap().remove("library");
    assert_eq!(
        serde_json::from_value::<Collection>(old).unwrap().library,
        Library::default()
    );
    let r: Value = serde_json::from_slice(&wayfarer_rules::execute_json(
        b"{\"action\":\"rule_catalog\"}",
    ))
    .unwrap();
    assert_eq!(r["rules"].as_array().unwrap().len(), RULES.len());
    let mut b = Library::default();
    b.homebrew.push(HomebrewEntry {
        id: 1,
        name: "x".into(),
        description: "y".into(),
        data: HomebrewData::Rule,
    });
    assert!(b.validate().is_err());
}

#[test]
fn creature_bookmarks_are_canonical_and_portable() {
    let mut collection = Collection::default();
    for name in ["Aboleth", "Goblin Warrior", "Zombie"] {
        let key = ReferenceKey::Creature { name: name.into() };
        collection
            .library
            .apply(Change::Bookmark {
                key: key.clone(),
                enabled: true,
            })
            .unwrap();
        assert!(collection.library.contains(&key));
    }
    let before = collection.clone();
    assert!(
        collection
            .library
            .apply(Change::Bookmark {
                key: ReferenceKey::Creature {
                    name: "Not an SRD creature".into()
                },
                enabled: true
            })
            .is_err()
    );
    assert_eq!(collection, before);
    let restored: Collection =
        serde_json::from_slice(&serde_json::to_vec(&collection).unwrap()).unwrap();
    restored.validate().unwrap();
    assert_eq!(restored, collection);
}

#[test]
fn saved_dice_and_tables_are_validated_and_backed_up() {
    use wayfarer_rules::RollMode;
    let mut l = Library::default();
    let data = HomebrewData::Roll {
        sides: 20,
        count: 1,
        bonus: -2,
        mode: RollMode::Advantage,
        table: false,
    };
    add(&mut l, data.clone());
    let saved = l.clone();
    let table = |sides, count, bonus, mode, description: &str| Change::Add {
        name: "Random encounter".into(),
        description: description.into(),
        data: HomebrewData::Roll {
            sides,
            count,
            bonus,
            mode,
            table: true,
        },
    };
    for change in [
        table(4, 2, 0, RollMode::Normal, "A\nB\nC\nD"),
        table(4, 1, 1, RollMode::Normal, "A\nB\nC\nD"),
        table(20, 1, 0, RollMode::Advantage, "A\nB\nC\nD"),
        table(4, 1, 0, RollMode::Normal, "A\nB\nC"),
        table(4, 1, 0, RollMode::Normal, "A\n \nC\nD"),
        table(3, 1, 0, RollMode::Normal, "A\nB\nC"),
    ] {
        assert!(l.apply(change).is_err());
        assert_eq!(l, saved);
    }
    l.apply(table(4, 1, 0, RollMode::Normal, "A\r\nB\nC\nD\n"))
        .unwrap();
    assert_eq!(l.homebrew[1].description.lines().nth(3), Some("D"));
    l.apply(Change::Bookmark {
        key: ReferenceKey::Homebrew { id: 2 },
        enabled: true,
    })
    .unwrap();
    let c = Collection {
        library: l.clone(),
        ..Collection::default()
    };
    let bytes = serde_json::to_vec(&c).unwrap();
    let decoded: Collection = serde_json::from_slice(&bytes).unwrap();
    assert!(decoded.validate().is_ok());
    assert_eq!(decoded.library, l);
    let mut bad: Value = serde_json::from_slice(&bytes).unwrap();
    bad["library"]["homebrew"][0]["data"]["count"] = serde_json::json!(2);
    assert!(
        serde_json::from_value::<Collection>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    let mut bad = l.clone();
    bad.homebrew[1].data = HomebrewData::Roll {
        sides: 4,
        count: 1,
        bonus: 0,
        mode: RollMode::Normal,
        table: true,
    };
    bad.homebrew[1].description = format!("{}\nB\nC\nD", "x".repeat(101));
    assert!(bad.validate().is_err());
}

#[test]
fn complete_licensed_glossary_has_stable_keys_sources_and_links() {
    use std::collections::BTreeSet;
    assert_eq!(RULES.len(), 155);
    let keys = RULES.iter().map(|r| r.key).collect::<BTreeSet<_>>();
    assert_eq!(keys.len(), RULES.len());
    for r in RULES {
        assert!(!r.name.is_empty() && !r.term.is_empty() && !r.text.is_empty());
        assert!((176..=191).contains(&r.page) && r.end_page >= r.page && r.end_page <= 191);
        assert!(
            [
                "Rule",
                "Action",
                "Area of Effect",
                "Attitude",
                "Condition",
                "Hazard"
            ]
            .contains(&r.category)
        );
        for &related in r.related {
            assert!(keys.contains(related) && related != r.key);
        }
    }
    for old in [
        "d20-checks",
        "advantage",
        "critical-hit",
        "short-rest",
        "long-rest",
        "death-saves",
        "concentration",
        "blinded",
        "charmed",
        "deafened",
        "frightened",
        "grappled",
        "incapacitated",
        "invisible",
        "paralyzed",
        "petrified",
        "poisoned",
        "prone",
        "restrained",
        "stunned",
        "unconscious",
    ] {
        assert!(keys.contains(old), "{old}");
    }
    let check = RULES.iter().find(|r| r.key == "ability-check").unwrap();
    assert_eq!(check.page, 176);
    assert!(check.related.contains(&"proficiency"));
    let capacity = RULES.iter().find(|r| r.key == "carrying-capacity").unwrap();
    assert!(capacity.text.contains("Tiny Str. × 7.5 lb."));
    let types = RULES.iter().find(|r| r.key == "damage-types").unwrap();
    assert!(types.text.contains("Acid Corrosive"));
    let mut l = Library::default();
    for &key in &keys {
        l.apply(Change::Bookmark {
            key: ReferenceKey::Rule {
                key: key.to_owned(),
            },
            enabled: true,
        })
        .unwrap();
    }
    assert_eq!(l.bookmarks.len(), 155);
    assert!(
        l.apply(Change::Bookmark {
            key: ReferenceKey::Rule {
                key: "unlicensed-fiction".into()
            },
            enabled: true
        })
        .is_err()
    );
}

#[test]
fn author_details_and_portable_bundle_are_atomic() {
    use serde_json::json;
    fn parse(v: Value) -> Change {
        serde_json::from_value(v).unwrap()
    }
    let mut library = Library::default();
    let data = [
        json!({"kind":"spell","level":2,"school":"Evocation","ritual":false,"concentration":true,"details":{"casting_time":"Action","range":"60 feet","duration":"1 minute","components":"V, S"}}),
        json!({"kind":"item","weight_quarters":8,"cost_cp":400,"details":{"category":"Wondrous item","requires_attunement":true}}),
        json!({"kind":"creature","ac":14,"hp":35,"initiative":2,"details":{"size":"Medium","creature_type":"Elemental","speed":30,"abilities":[12,14,13,10,11,9],"actions":[{"name":"Gust","effect":"Push a target, GM adjudicates.","attack_bonus":null,"save":{"ability":0,"dc":12},"damage":{"sides":6,"count":2,"bonus":1}},{"name":"Strike","effect":"A melee attack.","attack_bonus":4,"save":null,"damage":null}]}}),
        json!({"kind":"feat","category":"general","prerequisite":"Level 4+","repeatable":false}),
        json!({"kind":"feat","category":"origin","prerequisite":"","repeatable":true}),
    ];
    for (i, d) in data.iter().enumerate() {
        library.apply(parse(json!({"operation":"add","name":format!("Author {i}"),"description":"Original note.","data":d}))).unwrap();
    }
    library
        .apply(Change::Bookmark {
            key: ReferenceKey::Homebrew { id: 3 },
            enabled: true,
        })
        .unwrap();
    library
        .apply(Change::Bookmark {
            key: ReferenceKey::Rule {
                key: "d20-checks".into(),
            },
            enabled: true,
        })
        .unwrap();
    let bundle = library.export_homebrew().unwrap();
    assert_eq!(bundle.entries.len(), 5);
    assert_eq!(bundle.bookmarked, vec![3]);
    let c = Collection {
        library: library.clone(),
        ..Collection::default()
    };
    let request = json!({"action":"homebrew_export","collection":c});
    let response: Value = serde_json::from_slice(&wayfarer_rules::execute_json(
        &serde_json::to_vec(&request).unwrap(),
    ))
    .unwrap();
    assert_eq!(response["kind"], "homebrew_bundle");
    assert_eq!(response["bundle"], serde_json::to_value(&bundle).unwrap());
    assert!(response["bundle"].get("characters").is_none());
    let mut other = Library::default();
    add(&mut other, HomebrewData::Rule);
    other
        .apply(Change::Import {
            bundle: bundle.clone(),
        })
        .unwrap();
    assert_eq!(other.homebrew.len(), 6);
    assert_eq!(other.homebrew[1].id, 2);
    assert_eq!(other.homebrew[3].data, library.homebrew[2].data);
    assert_eq!(other.bookmarks, vec![ReferenceKey::Homebrew { id: 4 }]);
    assert_eq!(other.homebrew[0].name, "Original");
    let old = other.clone();
    let mut invalid = vec![];
    let mut b = bundle.clone();
    b.version = 2;
    invalid.push(b);
    let mut b = bundle.clone();
    b.format = "wrong".into();
    invalid.push(b);
    let mut b = bundle.clone();
    b.entries = vec![b.entries[0].clone(); 101];
    invalid.push(b);
    let mut b = bundle.clone();
    b.bookmarked = vec![3; 101];
    invalid.push(b);
    let mut b = bundle.clone();
    b.entries.clear();
    invalid.push(b);
    let mut b = bundle.clone();
    b.entries[1].id = b.entries[0].id;
    invalid.push(b);
    let mut b = bundle.clone();
    b.entries[0].id = 0;
    invalid.push(b);
    let mut b = bundle.clone();
    b.bookmarked.push(999);
    invalid.push(b);
    let mut b = bundle.clone();
    b.bookmarked.push(3);
    invalid.push(b);
    let mut b = bundle.clone();
    b.entries[0].name = "".into();
    invalid.push(b);
    for b in invalid {
        assert!(other.apply(Change::Import { bundle: b }).is_err());
        assert_eq!(other, old);
    }
    let mut exhausted = other.clone();
    exhausted.next_id = u32::MAX;
    assert!(
        exhausted
            .apply(Change::Import {
                bundle: bundle.clone()
            })
            .is_err()
    );
    let mut full = Library::default();
    for _ in 0..100 {
        add(&mut full, HomebrewData::Rule);
    }
    assert!(full.apply(Change::Import { bundle }).is_err());
    assert_eq!(full.homebrew.len(), 100);
    assert!(Library::default().export_homebrew().is_err());
    for (idx,field,value) in [
        (0,"casting_time",json!("")),
        (0,"range",json!("")),
        (0,"duration",json!("")),
        (0,"components",json!("")),
        (1,"category",json!("")),
        (2,"size",json!("Colossal")),
        (2,"creature_type",json!("")),
        (2,"speed",json!(301)),
        (2,"abilities",json!([0,1,2,3,4,5])),
        (2,"actions",json!((0..13).map(|i|json!({"name":format!("A{i}"),"effect":"Text","attack_bonus":null,"save":null,"damage":null})).collect::<Vec<_>>())),
    ]{
        let mut d=data[idx].clone();d["details"][field]=value;
        assert!(other.apply(parse(json!({"operation":"add","name":"Bad","description":"Note","data":d}))).is_err());assert_eq!(other,old);
    }
    for (field, value) in [
        ("name", json!("")),
        ("effect", json!("")),
        ("attack_bonus", json!(101)),
        ("save", json!({"ability":6,"dc":12})),
        ("save", json!({"ability":1,"dc":0})),
        ("damage", json!({"sides":5,"count":2,"bonus":0})),
    ] {
        let mut d = data[2].clone();
        d["details"]["actions"][0][field] = value;
        assert!(
            other
                .apply(parse(
                    json!({"operation":"add","name":"Bad","description":"Note","data":d})
                ))
                .is_err()
        );
        assert_eq!(other, old);
    }
    let mut d = data[2].clone();
    d["details"]["actions"][1]["name"] = json!("GUST");
    assert!(
        other
            .apply(parse(
                json!({"operation":"add","name":"Bad","description":"Note","data":d})
            ))
            .is_err()
    );
    assert_eq!(other, old);
    let mut d = data[3].clone();
    d["prerequisite"] = json!("x".repeat(161));
    assert!(
        other
            .apply(parse(
                json!({"operation":"add","name":"Bad","description":"Note","data":d})
            ))
            .is_err()
    );
    // Old source documents serialize without new optional keys.
    let old_data = json!({"kind":"creature","ac":12,"hp":10,"initiative":1});
    let parsed: HomebrewData = serde_json::from_value(old_data.clone()).unwrap();
    assert_eq!(serde_json::to_value(parsed).unwrap(), old_data);
}

#[test]
fn authored_monster_timing_and_usage_metadata_are_bounded_and_portable() {
    use serde_json::json;
    let action = |name, kind| json!({"name":name,"effect":"GM adjudicates.","kind":kind,"attack_bonus":null,"save":null,"damage":null});
    let mut details = json!({"size":"Medium","creature_type":"Construct","speed":30,"abilities":[14,13,12,10,10,8],
       "legendary_uses":3,"lair_legendary_uses":4,
       "actions":[action("Bite","action"),action("Shield","trait"),action("Dash","bonus_action"),action("Counter","reaction"),action("Roar","legendary_action")]});
    details["actions"][1]["uses_per_day"] = json!(3);
    details["actions"][2]["recharge_min"] = json!(5);
    let data = json!({"kind":"creature","ac":14,"hp":35,"initiative":2,"details":details});
    let change = |data: Value| {
        serde_json::from_value::<Change>(json!({"operation":"add","name":"Clockwork Guardian","description":"Original.","data":data})).unwrap()
    };
    let mut l = Library::default();
    l.apply(change(data.clone())).unwrap();
    let stored = serde_json::to_value(&l.homebrew[0]).unwrap();
    // Default action is omitted (legacy serialized data stays unchanged).
    assert!(
        stored["data"]["details"]["actions"][0]
            .get("kind")
            .is_none()
    );
    assert_eq!(stored["data"]["details"]["actions"][1]["kind"], "trait");
    assert_eq!(stored["data"]["details"]["actions"][2]["recharge_min"], 5);
    assert_eq!(stored["data"]["details"]["actions"][3]["kind"], "reaction");
    assert_eq!(
        stored["data"]["details"]["actions"][4]["kind"],
        "legendary_action"
    );
    assert_eq!(stored["data"]["details"]["actions"][1]["uses_per_day"], 3);
    assert_eq!(stored["data"]["details"]["legendary_uses"], 3);
    assert_eq!(stored["data"]["details"]["lair_legendary_uses"], 4);
    let bundle = l.export_homebrew().unwrap();
    let mut other = Library::default();
    other.apply(Change::Import { bundle }).unwrap();
    assert_eq!(other.homebrew[0].data, l.homebrew[0].data);
    let old = other.clone();
    for (key, value) in [
        ("legendary_uses", json!(null)),
        ("legendary_uses", json!(0)),
        ("legendary_uses", json!(21)),
        ("lair_legendary_uses", json!(2)),
        ("lair_legendary_uses", json!(21)),
    ] {
        let mut d = data.clone();
        d["details"][key] = value;
        assert!(other.apply(change(d)).is_err());
        assert_eq!(other, old);
    }
    let mut d = data.clone();
    d["details"]["actions"][4]["kind"] = json!("action");
    assert!(other.apply(change(d)).is_err());
    for (idx, key, value) in [
        (2, "recharge_min", json!(1)),
        (2, "recharge_min", json!(7)),
        (1, "uses_per_day", json!(0)),
        (1, "uses_per_day", json!(100)),
        (1, "recharge_min", json!(6)),
    ] {
        let mut d = data.clone();
        d["details"]["actions"][idx][key] = value;
        assert!(other.apply(change(d)).is_err());
        assert_eq!(other, old);
    }
    let mut d = data.clone();
    d["details"]["lair_legendary_uses"] = Value::Null;
    other.apply(change(d)).unwrap();
    let mut d = data.clone();
    d["details"]["actions"][4]["kind"] = json!("action");
    d["details"]["legendary_uses"] = Value::Null;
    d["details"]["lair_legendary_uses"] = Value::Null;
    other.apply(change(d.clone())).unwrap();
    let mut invalid = d;
    invalid["details"]["lair_legendary_uses"] = json!(2);
    assert!(other.apply(change(invalid)).is_err());
    let mut bad = data;
    bad["details"]["actions"][0]["kind"] = json!("unknown");
    assert!(serde_json::from_value::<HomebrewData>(bad).is_err());
}
