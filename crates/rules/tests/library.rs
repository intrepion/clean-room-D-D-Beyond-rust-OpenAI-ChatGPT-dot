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
        },
    );
    add(
        &mut l,
        HomebrewData::Item {
            weight_quarters: 4,
            cost_cp: 100,
        },
    );
    add(
        &mut l,
        HomebrewData::Creature {
            ac: 12,
            hp: 8,
            initiative: -1,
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
        },
        HomebrewData::Spell {
            level: 0,
            school: "".into(),
            ritual: false,
            concentration: false,
        },
        HomebrewData::Item {
            weight_quarters: 40001,
            cost_cp: 0,
        },
        HomebrewData::Item {
            weight_quarters: 0,
            cost_cp: 100000001,
        },
        HomebrewData::Creature {
            ac: 0,
            hp: 10,
            initiative: 0,
        },
        HomebrewData::Creature {
            ac: 10,
            hp: 0,
            initiative: 0,
        },
        HomebrewData::Creature {
            ac: 10,
            hp: 10,
            initiative: 31,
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
