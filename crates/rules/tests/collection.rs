use serde_json::{Value, json};
use wayfarer_rules::{
    Character, Class, Error,
    collection::{Change, Collection, MAX_CHARACTERS},
};
fn character(name: &str) -> Character {
    Character::new(
        name.into(),
        Class::Cleric,
        "Human".into(),
        "Sage".into(),
        [10; 6],
    )
    .unwrap()
}
fn add(c: Collection, name: &str) -> Collection {
    c.apply(Change::Add {
        character: character(name),
    })
    .unwrap()
    .collection
}
#[test]
fn stable_independent_characters_and_delete() {
    let c = Collection::default().apply(Change::Inspect).unwrap();
    assert!(c.sheet.is_none());
    let c = add(c.collection, "A");
    let c = add(c, "B");
    assert_eq!(c.active, Some(2));
    let v = c.clone().apply(Change::Select { id: 1 }).unwrap();
    assert_eq!(v.sheet.unwrap().character.name, "A");
    let mut replacement = character("A renamed");
    replacement.change_hp(-4);
    let c = v
        .collection
        .apply(Change::Replace {
            id: 1,
            character: replacement,
        })
        .unwrap()
        .collection;
    let v = c
        .apply(Change::Duplicate {
            id: 1,
            name: "A copy".into(),
        })
        .unwrap();
    assert_eq!(v.collection.active, Some(3));
    assert_eq!(v.sheet.as_ref().unwrap().character.hp, 4);
    let c = v
        .collection
        .apply(Change::Delete { id: 2 })
        .unwrap()
        .collection;
    assert_eq!(c.active, Some(3));
    let c = c.apply(Change::Delete { id: 3 }).unwrap().collection;
    assert_eq!(c.active, Some(1));
    let v = c.apply(Change::Delete { id: 1 }).unwrap();
    assert!(v.sheet.is_none());
    assert_eq!(v.collection.next_id, 4);
    let c = add(v.collection, "D");
    assert_eq!(c.active, Some(4));
    assert_eq!(c.characters.len(), 1);
}
#[test]
fn reject_bad_collection_and_selection() {
    let c = add(Collection::default(), "A");
    for change in [
        Change::Select { id: 999 },
        Change::Delete { id: 999 },
        Change::Replace {
            id: 999,
            character: character("B"),
        },
        Change::Duplicate {
            id: 999,
            name: "B".into(),
        },
    ] {
        assert!(c.clone().apply(change).is_err());
    }
    let mut bad = character("A");
    bad.hp = 999;
    assert!(
        c.clone()
            .apply(Change::Replace {
                id: 1,
                character: bad.clone()
            })
            .is_err()
    );
    assert!(
        c.clone()
            .apply(Change::Add {
                character: bad.clone()
            })
            .is_err()
    );
    assert!(
        c.clone()
            .apply(Change::Duplicate {
                id: 1,
                name: "".into()
            })
            .is_err()
    );
    for edit in [
        |c: &mut Collection| c.version = 0,
        |c: &mut Collection| c.next_id = 0,
        |c: &mut Collection| c.characters[0].id = 0,
        |c: &mut Collection| c.characters[0].id = c.next_id,
        |c: &mut Collection| c.active = None,
        |c: &mut Collection| c.active = Some(999),
        |c: &mut Collection| c.characters.push(c.characters[0].clone()),
    ] {
        let mut b = c.clone();
        edit(&mut b);
        assert!(b.validate().is_err());
    }
    let mut b = c.clone();
    b.characters[0].character = bad;
    assert!(b.validate().is_err());
    assert!(b.apply(Change::Inspect).is_err());
}
#[test]
fn capacity_and_id_exhaustion() {
    let mut c = Collection::default();
    for _ in 0..MAX_CHARACTERS {
        c = add(c, "A");
    }
    assert!(matches!(
        c.clone().apply(Change::Add {
            character: character("B")
        }),
        Err(Error::Invalid("Character collection is full"))
    ));
    let mut b = c;
    b.characters.push(b.characters[0].clone());
    assert!(b.validate().is_err());
    let c = Collection {
        next_id: u32::MAX,
        ..Collection::default()
    };
    assert!(matches!(
        c.apply(Change::Add {
            character: character("B")
        }),
        Err(Error::Invalid("Character ID space exhausted"))
    ));
}
#[test]
fn command_and_json_backup() {
    let c = add(Collection::default(), "A");
    let result = wayfarer_rules::execute_json(
        json!({"action":"collection","collection":c,"change":{"operation":"inspect"}})
            .to_string()
            .as_bytes(),
    );
    let v: Value = serde_json::from_slice(&result).unwrap();
    assert_eq!(v["view"]["sheet"]["character"]["name"], "A");
    let restored: Collection = serde_json::from_value(v["view"]["collection"].clone()).unwrap();
    assert_eq!(restored, c);
}

fn command(c: Collection, change: Value) -> Collection {
    c.apply(Change::Campaign {
        change: serde_json::from_value::<wayfarer_rules::campaign::Change>(change).unwrap(),
    })
    .unwrap()
    .collection
}
#[test]
fn campaign_bundle_remaps_nested_links_and_missing_character_ids() {
    let mut source = add(add(Collection::default(), "Mira"), "Absent");
    source = command(
        source,
        json!({"operation":"add_campaign","name":"Lantern Road"}),
    );
    for (name, id) in [("Mira", 1), ("Absent", 2)] {
        source = command(
            source,
            json!({"operation":"add_party_member","campaign":1,"name":name,"character_id":id}),
        );
    }
    source = source.apply(Change::Delete { id: 2 }).unwrap().collection;
    source = command(
        source,
        json!({"operation":"add_party_member","campaign":1,"name":"Guest","character_id":null}),
    );
    source = command(
        source,
        json!({"operation":"set_prep","campaign":1,"agenda":"SECRET agenda","brief":"Public brief"}),
    );
    source = command(
        source,
        json!({"operation":"add_prep_task","campaign":1,"title":"Map"}),
    );
    source = command(
        source,
        json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":{"kind":"location","name":"Inn","notes":"","related":null,"relationship":""}}),
    );
    let loc = source.campaigns.campaigns[0].world[0].id;
    source = command(
        source,
        json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":{"kind":"faction","name":"Keepers","notes":"","related":loc,"relationship":"Meet here"}}),
    );
    let faction = source.campaigns.campaigns[0].world[1].id;
    let member = source.campaigns.campaigns[0].party[0].id;
    source = command(
        source,
        json!({"operation":"set_npc","campaign":1,"id":null,"profile":{"name":"Arin","role":"Guide","location":"Old town","attitude":"friendly","notes":"SECRET NPC","party_member":member,"location_id":loc,"faction_id":faction}}),
    );
    source = command(
        source,
        json!({"operation":"set_quest","campaign":1,"id":null,"profile":{"name":"Key","notes":"SECRET quest","reward":"50 gp","status":"open"}}),
    );
    let quest = source.campaigns.campaigns[0].quests[0].id;
    source = command(
        source,
        json!({"operation":"set_objective","campaign":1,"quest":quest,"id":null,"title":"Find it","done":true}),
    );
    source = command(
        source,
        json!({"operation":"add_encounter","campaign":1,"name":"Bridge"}),
    );
    let enc = source.campaigns.campaigns[0].encounters[0].id;
    source = command(
        source,
        json!({"operation":"add_participant","campaign":1,"encounter":enc,"name":"Mira","ac":12,"max_hp":8,"hp":7,"initiative":17,"source":"Character snapshot"}),
    );
    source = command(
        source,
        json!({"operation":"start","campaign":1,"encounter":enc}),
    );
    let participant_id = source.campaigns.campaigns[0].encounters[0].participants[0].id;
    source = command(
        source,
        json!({"operation":"health","campaign":1,"encounter":enc,"id":participant_id,"delta":-3}),
    );

    source = command(
        source,
        json!({"operation":"add_session","campaign":1,"date":"2026-12-29","title":"Bridge","notes":"Recap"}),
    );
    let session = source.campaigns.campaigns[0].sessions[0].id;
    source = command(
        source,
        json!({"operation":"set_event","campaign":1,"session":session,"id":null,"profile":{"title":"Found","world_time":"Dusk","notes":"","quest":quest,"encounter":enc}}),
    );
    source = command(
        source,
        json!({"operation":"copy_encounter","campaign":1,"source":enc,"from_template":false,"to_template":true,"name":"Bridge template"}),
    );
    let original = source.clone();
    let target = source
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(source.clone()),
        })
        .unwrap()
        .collection;
    assert_eq!(target.active, source.active);
    assert_eq!(
        target.campaigns.campaigns[0],
        original.campaigns.campaigns[0]
    );
    assert_eq!(target.characters.len(), 2);
    let imported = &target.campaigns.campaigns[1];
    assert_ne!(imported.id, original.campaigns.campaigns[0].id);
    assert_eq!(imported.prep.as_ref().unwrap().agenda, "SECRET agenda");
    assert_eq!(
        imported.party[0].character_id,
        Some(target.characters[1].id)
    );
    assert_ne!(imported.party[1].character_id, Some(2));
    assert!(
        !target
            .characters
            .iter()
            .any(|e| Some(e.id) == imported.party[1].character_id)
    );
    assert_eq!(
        imported.npcs[0].profile.party_member,
        Some(imported.party[0].id)
    );
    assert_eq!(
        imported.npcs[0].profile.location_id,
        Some(imported.world[0].id)
    );
    assert_eq!(
        imported.npcs[0].profile.faction_id,
        Some(imported.world[1].id)
    );
    assert_eq!(
        imported.world[1].profile.related,
        Some(imported.world[0].id)
    );
    assert_eq!(
        imported.sessions[0].events[0].profile.quest,
        Some(imported.quests[0].id)
    );
    assert_eq!(
        imported.sessions[0].events[0].profile.encounter,
        Some(imported.encounters[0].id)
    );
    assert_eq!(
        imported.encounters[0].turn,
        Some(imported.encounters[0].participants[0].id)
    );
    assert_eq!(
        imported.encounters[0].undo_edit.unwrap().id,
        imported.encounters[0].participants[0].id
    );
    assert_eq!(imported.encounters[0].undo_edit.unwrap().hp, 7);
    assert_eq!(imported.encounters[0].participants[0].hp, 4);
    assert!(imported.quests[0].objectives[0].done);
    assert_ne!(
        imported.templates[0].id,
        original.campaigns.campaigns[0].templates[0].id
    );
    assert_ne!(
        imported.templates[0].participants[0].id,
        original.campaigns.campaigns[0].templates[0].participants[0].id
    );
    assert_eq!(imported.templates[0].participants[0].hp, 8);
    assert!(target.validate().is_ok());
    let empty = Collection::default()
        .apply(Change::ImportCampaign {
            bundle: Box::new(source.clone()),
        })
        .unwrap()
        .collection;
    assert_ne!(empty.active, None);
    let mut legacy = source.clone();
    legacy.campaigns.campaigns[0].encounters[0].undo_edit = None;
    let imported_legacy = Collection::default()
        .apply(Change::ImportCampaign {
            bundle: Box::new(legacy),
        })
        .unwrap()
        .collection;
    assert!(
        imported_legacy.campaigns.campaigns[0].encounters[0]
            .undo_edit
            .is_none()
    );

    let mut malformed = source.clone();
    malformed.campaigns.campaigns[0].party[0].character_id = Some(999);
    assert!(
        target
            .clone()
            .apply(Change::ImportCampaign {
                bundle: Box::new(malformed)
            })
            .is_err()
    );
    let unrelated = add(source.clone(), "Unrelated");
    assert!(
        target
            .clone()
            .apply(Change::ImportCampaign {
                bundle: Box::new(unrelated)
            })
            .is_err()
    );
    let mut malformed = source.clone();
    malformed
        .library
        .homebrew
        .push(wayfarer_rules::library::HomebrewEntry {
            id: 1,
            name: "Extra".into(),
            description: "Extra rule".into(),
            data: wayfarer_rules::library::HomebrewData::Rule,
        });
    malformed.library.next_id = 2;
    assert!(malformed.validate().is_ok());
    assert!(
        target
            .clone()
            .apply(Change::ImportCampaign {
                bundle: Box::new(malformed)
            })
            .is_err()
    );
    assert!(
        target
            .clone()
            .apply(Change::ImportCampaign {
                bundle: Box::new(Collection::default())
            })
            .is_err()
    );
    let simple = command(
        Collection::default(),
        json!({"operation":"add_campaign","name":"Empty"}),
    );
    assert!(
        target
            .clone()
            .apply(Change::ImportCampaign {
                bundle: Box::new(simple)
            })
            .is_ok()
    );
    let mut exhausted = target.clone();
    exhausted.campaigns.next_id = u32::MAX;
    assert!(
        exhausted
            .apply(Change::ImportCampaign {
                bundle: Box::new(source.clone())
            })
            .is_err()
    );
    let mut exhausted = target.clone();
    exhausted.next_id = u32::MAX - 1;
    assert!(
        exhausted
            .apply(Change::ImportCampaign {
                bundle: Box::new(source.clone())
            })
            .is_err()
    );
    let mut full = target.clone();
    while full.characters.len() < MAX_CHARACTERS {
        full = add(full, "Other");
    }
    assert!(
        full.apply(Change::ImportCampaign {
            bundle: Box::new(source.clone())
        })
        .is_err()
    );
    let mut crowded = target;
    while crowded.campaigns.campaigns.len() < 10 {
        crowded = command(crowded, json!({"operation":"add_campaign","name":"Extra"}));
    }
    assert!(
        crowded
            .apply(Change::ImportCampaign {
                bundle: Box::new(source)
            })
            .is_err()
    );
}

#[test]
fn campaign_import_preserves_insertion_tie_order_after_undo() {
    let mut source = command(
        Collection::default(),
        json!({"operation":"add_campaign","name":"Bridge"}),
    );
    source = command(
        source,
        json!({"operation":"add_encounter","campaign":1,"name":"Fight"}),
    );
    for name in ["First", "Second"] {
        source = command(
            source,
            json!({"operation":"add_participant","campaign":1,"encounter":2,"name":name,"ac":10,"max_hp":10,"hp":10,"initiative":10,"source":"SRD creature","creature":"Zombie"}),
        );
    }
    source = command(
        source,
        json!({"operation":"vitality","campaign":1,"encounter":2,"id":4,"change":{"operation":"temporary_hp","amount":4}}),
    );
    source = command(
        source,
        json!({"operation":"vitality","campaign":1,"encounter":2,"id":4,"change":{"operation":"track_death_saves","enabled":true}}),
    );
    source = command(
        source,
        json!({"operation":"initiative","campaign":1,"encounter":2,"id":4,"initiative":20}),
    );
    source = command(
        source,
        json!({"operation":"set_resource","campaign":1,"encounter":2,"id":4,"name":"Spell use","remaining":1}),
    );
    source = command(
        source,
        json!({"operation":"set_condition","campaign":1,"encounter":2,"id":4,"condition":"restrained","rounds":3}),
    );
    source = command(
        source,
        json!({"operation":"set_concentration","campaign":1,"encounter":2,"id":4,"concentration":"Web"}),
    );
    let mut target = source
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(source.clone()),
        })
        .unwrap()
        .collection;
    let c = &target.campaigns.campaigns[1];
    let (campaign, encounter) = (c.id, c.encounters[0].id);
    assert_eq!(c.encounters[0].participants[0].name, "Second");
    assert_eq!(c.encounters[0].participants[0].vitality.temporary_hp, 4);
    assert!(c.encounters[0].participants[0].tracks_death_saves());

    assert_eq!(
        c.encounters[0].participants[0].creature.as_deref(),
        Some("Zombie")
    );
    assert_eq!(
        c.encounters[0].participants[0].resources,
        vec![("Spell use".to_string(), 1)]
    );

    assert_eq!(
        c.encounters[0].participants[0].conditions,
        vec![(wayfarer_rules::combat::Condition::Restrained, 3)]
    );
    assert_eq!(
        c.encounters[0].participants[0].concentration.as_deref(),
        Some("Web")
    );
    target = command(
        target,
        json!({"operation":"undo_combat_edit","campaign":campaign,"encounter":encounter}),
    );
    assert_eq!(
        target.campaigns.campaigns[1].encounters[0].participants[0].name,
        "First"
    );
    assert_eq!(
        target.campaigns.campaigns[1].encounters[0].participants[1]
            .vitality
            .temporary_hp,
        4
    );
    assert!(target.campaigns.campaigns[1].encounters[0].participants[1].tracks_death_saves());
    assert_eq!(target.campaigns.campaigns[0], source.campaigns.campaigns[0]);
}

#[test]
fn timed_history_and_redo_survive_independent_finished_campaign_import() {
    let mut source = command(
        Collection::default(),
        json!({"operation":"add_campaign","name":"Bridge"}),
    );
    source = command(
        source,
        json!({"operation":"add_encounter","campaign":1,"name":"Fight"}),
    );
    source = command(
        source,
        json!({"operation":"add_participant","campaign":1,"encounter":2,"name":"Adventurer","ac":10,"max_hp":10,"hp":10,"initiative":10,"source":"Character snapshot"}),
    );
    let t = 1798609200000u64;
    let time_command = |c: Collection, change: Value| {
        c.apply(Change::CampaignTimed {
            change: serde_json::from_value(change).unwrap(),
            timestamp_ms: t,
        })
        .unwrap()
        .collection
    };
    source = time_command(
        source,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":-5}),
    );
    source = time_command(
        source,
        json!({"operation":"undo_combat_edit","campaign":1,"encounter":2}),
    );
    source = time_command(
        source,
        json!({"operation":"finish_encounter","campaign":1,"encounter":2,"notes":"Victory"}),
    );
    let old = &source.campaigns.campaigns[0].encounters[0];
    assert_eq!(old.redo_edit.unwrap().hp, 5);
    assert_eq!(old.completion.as_ref().unwrap().timestamp_ms, Some(t));
    let old_history = old.history.clone();
    let mut target = source
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(source.clone()),
        })
        .unwrap()
        .collection;
    let c = &target.campaigns.campaigns[1];
    let (cid, eid) = (c.id, c.encounters[0].id);
    assert_eq!(c.encounters[0].history, old_history);
    assert_eq!(
        c.encounters[0].redo_edit.unwrap().id,
        c.encounters[0].participants[0].id
    );
    assert_ne!(
        c.encounters[0].redo_edit.unwrap().id,
        old.redo_edit.unwrap().id
    );
    target = time_command(
        target,
        json!({"operation":"reopen_encounter","campaign":cid,"encounter":eid}),
    );
    target = time_command(
        target,
        json!({"operation":"redo_combat_edit","campaign":cid,"encounter":eid}),
    );
    assert_eq!(
        target.campaigns.campaigns[1].encounters[0].participants[0].hp,
        5
    );
    assert_eq!(target.campaigns.campaigns[0], source.campaigns.campaigns[0]);
}

fn reward_party() -> Collection {
    let mut c = add(add(add(Collection::default(), "Mira"), "Ash"), "Guest");
    c = command(c, json!({"operation":"add_campaign","name":"Road"}));
    for (name, id) in [("Mira", 1), ("Ash", 2)] {
        c = command(
            c,
            json!({"operation":"add_party_member","campaign":1,"name":name,"character_id":id}),
        );
    }
    c
}
fn award(c: &Collection) -> Value {
    json!({"operation":"grant_reward","grant":{"campaign":1,"expected_id":c.campaigns.next_id,"title":"Bridge reward","loot":"A silver key","recipients":[2,1],"xp":101,"coins":[17,0,0,3,0]}})
}
fn try_change(c: &Collection, change: Value) -> Result<Collection, Error> {
    c.clone()
        .apply(serde_json::from_value(change).unwrap())
        .map(|v| v.collection)
}
#[test]
fn reward_split_reversal_atomic_and_replay_safe() {
    let c = reward_party();
    let request = award(&c);
    let mut paid = try_change(&c, request.clone()).unwrap();
    let r = &paid.campaigns.campaigns[0].rewards[0];
    let id = r.id;
    assert_eq!(r.shares[0].name, "Mira");
    assert_eq!(r.shares[0].xp, 51);
    assert_eq!(r.shares[1].xp, 50);
    assert_eq!(r.shares[0].coins, [9, 0, 0, 2, 0]);
    assert_eq!(r.shares[1].coins, [8, 0, 0, 1, 0]);
    assert_eq!(paid.characters[0].character.progression.experience, 51);
    assert_eq!(paid.characters[0].character.progression.level, 1);
    assert_eq!(paid.characters[2], c.characters[2]);
    assert!(try_change(&paid, request).is_err());
    let reverse = json!({"operation":"reverse_reward","campaign":1,"id":id});
    assert!(
        try_change(
            &paid,
            json!({"operation":"reverse_reward","campaign":1,"id":999})
        )
        .is_err()
    );
    let mut spent = paid.clone();
    spent.characters[1].character.combat.coins[0] = 0;
    assert!(try_change(&spent, reverse.clone()).is_err());
    let missing = paid
        .clone()
        .apply(Change::Delete { id: 2 })
        .unwrap()
        .collection;
    assert!(try_change(&missing, reverse.clone()).is_err());
    paid.characters[0].character.progression.experience += 300;
    paid.characters[0].character.combat.coins[4] = 7;
    let undone = try_change(&paid, reverse.clone()).unwrap();
    assert_eq!(undone.characters[0].character.progression.experience, 300);
    assert_eq!(undone.characters[0].character.combat.coins, [0, 0, 0, 0, 7]);
    assert_eq!(undone.characters[1], c.characters[1]);
    assert!(undone.campaigns.campaigns[0].rewards[0].reversed);
    assert!(try_change(&undone, reverse).is_err());
}
#[test]
fn reward_rejects_bad_grants_and_saved_records() {
    let c = reward_party();
    for (field, value) in [
        ("recipients", json!([])),
        ("recipients", json!([1, 1])),
        ("recipients", json!([3])),
        ("recipients", json!((1..=11).collect::<Vec<_>>())),
        ("campaign", json!(999)),
        ("title", json!("")),
        ("loot", json!("x".repeat(1201))),
    ] {
        let mut request = award(&c);
        request["grant"][field] = value;
        assert!(try_change(&c, request).is_err(), "{field}");
    }
    let mut no_award = award(&c);
    no_award["grant"]["xp"] = json!(0);
    no_award["grant"]["coins"] = json!([0, 0, 0, 0, 0]);
    no_award["grant"]["loot"] = json!(" ");
    assert!(try_change(&c, no_award.clone()).is_err());
    let mut xp_only = no_award.clone();
    xp_only["grant"]["xp"] = json!(11);
    assert!(try_change(&c, xp_only).is_ok());
    let mut coins_only = no_award.clone();
    coins_only["grant"]["coins"] = json!([0, 0, 0, 1, 0]);
    assert!(try_change(&c, coins_only).is_ok());
    no_award["grant"]["loot"] = json!("a map");
    assert!(try_change(&c, no_award).is_ok());
    let mut over = c.clone();
    over.characters[0].character.progression.experience = u32::MAX;
    assert!(try_change(&over, award(&over)).is_err());
    let mut over = c.clone();
    over.characters[1].character.combat.coins[0] = 999999;
    assert!(try_change(&over, award(&over)).is_err());
    let over = c
        .clone()
        .apply(Change::Delete { id: 1 })
        .unwrap()
        .collection;
    assert!(try_change(&over, award(&over)).is_err());
    let mut exhausted = c.clone();
    exhausted.campaigns.next_id = u32::MAX;
    assert!(try_change(&exhausted, award(&exhausted)).is_err());
    let paid = try_change(&c, award(&c)).unwrap();
    let doc = serde_json::to_value(&paid).unwrap();
    let check = |field: &str, value: Value| {
        let mut bad = doc.clone();
        bad["campaigns"]["campaigns"][0]["rewards"][0][field] = value;
        let bad: Collection = serde_json::from_value(bad).unwrap();
        assert!(bad.validate().is_err(), "{field}");
    };
    check("id", json!(1));
    check("shares", json!([]));
    check(
        "shares",
        json!(vec![
            doc["campaigns"]["campaigns"][0]["rewards"][0]["shares"]
                [0]
            .clone();
            11
        ]),
    );
    let shares = doc["campaigns"]["campaigns"][0]["rewards"][0]["shares"].clone();
    for (field, value) in [
        ("character_id", json!(0)),
        ("character_id", json!(2)),
        ("character_id", json!(4)),
        ("name", json!("")),
        ("coins", json!([1000000, 0, 0, 0, 0])),
    ] {
        let mut bad = shares.clone();
        bad[0][field] = value;
        check("shares", bad);
    }
    let mut bad = paid.clone();
    bad.campaigns.campaigns[0].rewards = vec![bad.campaigns.campaigns[0].rewards[0].clone(); 81];
    assert!(bad.validate().is_err());
}
#[test]
fn reward_import_copies_balances_and_remaps_historical_recipients() {
    let c = reward_party();
    let mut paid = try_change(&c, award(&c)).unwrap();
    paid = paid.apply(Change::Delete { id: 3 }).unwrap().collection;
    let destination = add(reward_party(), "Unrelated");
    let imported = destination
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(paid.clone()),
        })
        .unwrap()
        .collection;
    let copied = &imported.campaigns.campaigns[1];
    let r = &copied.rewards[0];
    assert_ne!(r.id, paid.campaigns.campaigns[0].rewards[0].id);
    assert_eq!(r.shares[0].character_id, 5);
    assert_eq!(r.shares[1].character_id, 6);
    assert_eq!(imported.characters[4].character.progression.experience, 51);
    let reverse = json!({"operation":"reverse_reward","campaign":copied.id,"id":r.id});
    let undone = try_change(&imported, reverse).unwrap();
    assert_eq!(undone.characters[4].character.progression.experience, 0);
    assert_eq!(&undone.characters[..4], &destination.characters);
    // Removed historical recipient is not exported with the party.
    paid = command(
        paid,
        json!({"operation":"remove_party_member","campaign":1,"id":3}),
    );
    paid = paid.apply(Change::Delete { id: 2 }).unwrap().collection;
    // Two grants referencing the same absent recipient must reserve one identity.
    let mut second = paid.campaigns.campaigns[0].rewards[0].clone();
    second.id = paid.campaigns.next_id;
    paid.campaigns.next_id += 1;
    second.reversed = true;
    paid.campaigns.campaigns[0].rewards.push(second);
    let imported = destination
        .apply(Change::ImportCampaign {
            bundle: Box::new(paid),
        })
        .unwrap()
        .collection;
    let copy = &imported.campaigns.campaigns[1];
    let r = &copy.rewards[0];
    assert_eq!(
        r.shares[1].character_id,
        copy.rewards[1].shares[1].character_id
    );
    assert!(
        !imported
            .characters
            .iter()
            .any(|e| e.id == r.shares[1].character_id)
    );
    assert!(
        try_change(
            &imported,
            json!({"operation":"reverse_reward","campaign":copy.id,"id":r.id})
        )
        .is_err()
    );
}

#[test]
fn party_rests_are_atomic_and_only_affect_selected_linked_sheets() {
    use wayfarer_rules::{combat, spellcasting};
    let mut c = reward_party();
    c.characters[1].character = Character::new(
        "Ash".into(),
        Class::Warlock,
        "Human".into(),
        "Sage".into(),
        [10; 6],
    )
    .unwrap();
    for entry in &mut c.characters {
        let ch = &mut entry.character;
        let spell = if ch.class == Class::Warlock {
            "Hex"
        } else {
            "Bless"
        };
        ch.combat.hit_dice_spent = 1;
        ch.combat.temporary_hp = 3;
        ch.combat.exhaustion = 2;
        combat::apply(
            ch,
            combat::Change::Damage {
                amount: 2,
                critical: false,
            },
        )
        .unwrap();
        combat::apply(
            ch,
            combat::Change::AddFeature {
                resource: combat::FeatureResource {
                    name: "Focus".into(),
                    maximum: 2,
                    remaining: 0,
                    recharge: combat::Recharge::ShortRest,
                    preset: None,
                },
            },
        )
        .unwrap();
        combat::apply(
            ch,
            combat::Change::AddFeature {
                resource: combat::FeatureResource {
                    name: "Daily".into(),
                    maximum: 2,
                    remaining: 0,
                    recharge: combat::Recharge::LongRest,
                    preset: None,
                },
            },
        )
        .unwrap();
        combat::apply(
            ch,
            combat::Change::AddFeature {
                resource: combat::FeatureResource {
                    name: "Partial".into(),
                    maximum: 3,
                    remaining: 0,
                    recharge: combat::Recharge::ShortRestOne,
                    preset: None,
                },
            },
        )
        .unwrap();
        spellcasting::apply(ch, spellcasting::Change::Add { name: spell.into() }).unwrap();
        spellcasting::apply(
            ch,
            spellcasting::Change::Prepare {
                name: spell.into(),
                prepared: true,
            },
        )
        .unwrap();
        spellcasting::apply(
            ch,
            spellcasting::Change::Cast {
                name: spell.into(),
                slot: 1,
                ritual: false,
                replace_concentration: false,
            },
        )
        .unwrap();
    }
    let rest = |long, ids: Vec<u32>| json!({"operation":"party_rest","campaign":1,"recipients":ids,"long":long});
    let short = try_change(&c, rest(false, vec![1, 2])).unwrap();
    for i in 0..2 {
        let before = &c.characters[i].character;
        let after = &short.characters[i].character;
        assert_eq!(after.hp, before.hp);
        assert_eq!(after.combat.hit_dice_spent, before.combat.hit_dice_spent);
        if i == 0 {
            assert_eq!(after.spellbook, before.spellbook);
        } else {
            assert_eq!(after.spellbook.spent, [0; 9]);
            assert_eq!(
                after.spellbook.concentration,
                before.spellbook.concentration
            );
        }
        assert_eq!(after.combat.features[0].remaining, 2);
        assert_eq!(after.combat.features[1].remaining, 0);
        assert_eq!(after.combat.features[2].remaining, 1);
    }
    let long = try_change(&short, rest(true, vec![2])).unwrap();
    let ch = &long.characters[1].character;
    assert_eq!(ch.hp, ch.derived().max_hp);
    assert_eq!(ch.combat.features[1].remaining, 2);
    assert_eq!(ch.combat.features[2].remaining, 3);
    assert_eq!(ch.combat.hit_dice_spent, 0);
    assert_eq!(ch.combat.temporary_hp, 0);
    assert_eq!(ch.combat.exhaustion, 1);
    let cleric = try_change(&short, rest(true, vec![1])).unwrap();
    assert_eq!(cleric.characters[0].character.spellbook.spent, [0; 9]);
    assert_eq!(ch.spellbook.spent, [0; 9]);
    assert_eq!(long.characters[0], short.characters[0]);
    assert_eq!(long.characters[2], c.characters[2]);
    assert_eq!(long.campaigns, c.campaigns);
    assert_eq!(long.active, c.active);
    for ids in [vec![], vec![1, 1], vec![3], (1..=11).collect()] {
        assert!(try_change(&c, rest(true, ids)).is_err());
    }
    let missing = c
        .clone()
        .apply(Change::Delete { id: 2 })
        .unwrap()
        .collection;
    assert!(try_change(&missing, rest(true, vec![1, 2])).is_err());
    let mut down = c.clone();
    combat::apply(
        &mut down.characters[1].character,
        combat::Change::Damage {
            amount: 100,
            critical: false,
        },
    )
    .unwrap();
    assert!(try_change(&down, rest(true, vec![1, 2])).is_err());
    assert!(try_change(&down, rest(false, vec![1, 2])).is_err());
    let mut bad = rest(true, vec![1]);
    bad["campaign"] = json!(999);
    assert!(try_change(&c, bad).is_err());
    // The serialized request consumes a snapshot; rejection returns only an error.
    let raw = serde_json::to_vec(
        &json!({"action":"collection","collection":down,"change":rest(true,vec![1,2])}),
    )
    .unwrap();
    let reply: Value = serde_json::from_slice(&wayfarer_rules::execute_json(&raw)).unwrap();
    assert_eq!(reply["kind"], "error");
    assert!(reply.get("view").is_none());
}

#[test]
fn player_snapshot_is_an_explicit_read_only_allowlist() {
    use wayfarer_rules::campaign::Change as C;
    let mut c = add(add(Collection::default(), "Player"), "PRIVATE-other");
    c.characters[0]
        .character
        .inventory
        .push(wayfarer_rules::Item {
            name: "PRIVATE-inventory".into(),
            quantity: 1,
            ..Default::default()
        });
    c.campaigns
        .apply_at(
            C::AddCampaign {
                name: "Road".into(),
            },
            None,
        )
        .unwrap();
    c.campaigns
        .apply_at(
            C::EditCampaign {
                id: 1,
                name: "Road".into(),
                notes: "PRIVATE-campaign".into(),
            },
            None,
        )
        .unwrap();
    c.campaigns
        .apply_at(
            C::AddPartyMember {
                campaign: 1,
                name: "Player".into(),
                character_id: Some(1),
            },
            None,
        )
        .unwrap();
    c.campaigns
        .apply_at(
            C::AddPartyMember {
                campaign: 1,
                name: "PRIVATE-guest".into(),
                character_id: None,
            },
            None,
        )
        .unwrap();
    c.campaigns
        .apply_at(
            C::SetPrep {
                campaign: 1,
                agenda: "PRIVATE-prep".into(),
                brief: "<b>Meet at dawn</b>".into(),
            },
            None,
        )
        .unwrap();
    c.campaigns
        .apply_at(
            C::AddSession {
                campaign: 1,
                date: "2026-12-29".into(),
                title: "PRIVATE-session".into(),
                notes: "PRIVATE-recap".into(),
            },
            None,
        )
        .unwrap();
    use wayfarer_rules::campaign::{Attitude, NpcProfile, QuestProfile, QuestStatus};
    c.campaigns
        .apply_at(
            C::SetNpc {
                campaign: 1,
                id: None,
                profile: NpcProfile {
                    name: "PRIVATE-npc".into(),
                    role: "Spy".into(),
                    location: "Cave".into(),
                    attitude: Attitude::Neutral,
                    notes: "PRIVATE-npc-notes".into(),
                    party_member: None,
                    location_id: None,
                    faction_id: None,
                },
            },
            None,
        )
        .unwrap();
    c.campaigns
        .apply_at(
            C::SetQuest {
                campaign: 1,
                id: None,
                profile: QuestProfile {
                    name: "PRIVATE-quest".into(),
                    notes: "PRIVATE-quest-notes".into(),
                    reward: "PRIVATE-reward".into(),
                    status: QuestStatus::Open,
                },
            },
            None,
        )
        .unwrap();
    c.campaigns
        .apply_at(
            C::AddEncounter {
                campaign: 1,
                name: "PRIVATE-encounter".into(),
            },
            None,
        )
        .unwrap();
    let encounter = c.campaigns.campaigns[0].encounters[0].id;
    c.campaigns.apply_at(
        serde_json::from_value(json!({"operation":"add_participant","campaign":1,"encounter":encounter,"name":"Guard","ac":12,"max_hp":10,"hp":10,"initiative":5,"source":"Homebrew snapshot","homebrew_snapshot":{"name":"PRIVATE-source","description":"PRIVATE-stat-reference"}})).unwrap(),
        None,
    ).unwrap();
    c.library
        .apply(wayfarer_rules::library::Change::Add {
            name: "PRIVATE-homebrew".into(),
            description: "PRIVATE-homebrew-description".into(),
            data: wayfarer_rules::library::HomebrewData::Rule,
        })
        .unwrap();
    let before = c.clone();
    let export = |c: &Collection, campaign, character_id| -> Value {
        serde_json::from_slice(&wayfarer_rules::execute_json(&serde_json::to_vec(&json!({
            "action": "player_snapshot", "collection": c, "campaign": campaign, "character_id": character_id
        })).unwrap())).unwrap()
    };
    let response = export(&c, 1, 1);
    assert_eq!(response["kind"], "player_snapshot");
    assert_eq!(
        response["snapshot"],
        json!({"format":"wayfarer-player-snapshot","version":1,"campaign":"Road","brief":"<b>Meet at dawn</b>","character":{"name":"Player","class":"cleric","level":1,"hp":8,"max_hp":8,"ac":10}})
    );
    assert!(!response.to_string().contains("PRIVATE"));
    assert_eq!(c, before);
    for (campaign, id) in [(99, 1), (1, 2), (1, 99)] {
        assert_eq!(export(&c, campaign, id)["kind"], "error");
    }
    c.campaigns.campaigns[0].prep = None;
    assert_eq!(export(&c, 1, 1)["snapshot"]["brief"], "");
    c.characters[0].character.hp = 999;
    assert_eq!(export(&c, 1, 1)["kind"], "error");
}

#[test]
fn original_reedwater_sample_imports_as_independent_playable_campaign() {
    let doc: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    assert_eq!(doc["format"], "wayfarer-campaign");
    assert_eq!(doc["version"], 1);
    let bundle: Collection = serde_json::from_value(doc["collection"].clone()).unwrap();
    bundle.validate().unwrap();
    let initial = add(Collection::default(), "Existing adventurer");
    let imported = initial
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(bundle.clone()),
        })
        .unwrap()
        .collection;
    assert_eq!(imported.characters[0], initial.characters[0]);
    assert_eq!(imported.active, initial.active);
    let c = &imported.campaigns.campaigns[0];
    assert_eq!(c.name, "The Ferry at Reedwater");
    assert_eq!(c.party.len(), 2);
    assert_eq!(c.sessions.len(), 2);
    assert_eq!(c.quests.len(), 2);
    let char_id = c.party[0].character_id.unwrap();
    let projected =
        serde_json::to_string(&imported.player_snapshot(c.id, char_id).unwrap()).unwrap();
    assert!(projected.contains("Bera is waiting"));
    assert!(!projected.contains("Tovin opened"));
    let map = c.maps.first().unwrap();
    let view = serde_json::to_value(imported.player_map(c.id, map.id).unwrap()).unwrap();
    assert_eq!(view["tokens"].as_array().unwrap().len(), 2);
    assert_eq!(view["terrain"][7], 4);
    assert_eq!(map.encounter, Some(c.encounters[0].id));
    assert!(map.tokens.iter().all(|t| {
        c.encounters[0]
            .participants
            .iter()
            .any(|p| Some(p.id) == t.participant)
    }));
    let mut copy = imported
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(bundle),
        })
        .unwrap()
        .collection;
    assert_eq!(copy.campaigns.campaigns[0], *c);
    assert_ne!(copy.campaigns.campaigns[1].maps[0].id, map.id);
    let mut fighter = copy
        .characters
        .iter()
        .find(|e| e.id == char_id)
        .unwrap()
        .character
        .clone();
    fighter.change_hp(-2);
    copy = copy
        .apply(Change::Replace {
            id: char_id,
            character: fighter,
        })
        .unwrap()
        .collection;
    assert_eq!(
        copy.characters
            .iter()
            .find(|e| e.id == copy.campaigns.campaigns[1].party[0].character_id.unwrap())
            .unwrap()
            .character
            .hp,
        11
    );
}

#[test]
fn archive_reopen_preserves_full_campaign_history_and_independent_backups() {
    let fixture: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    let original: Collection = serde_json::from_value(fixture["collection"].clone()).unwrap();
    let mut full = original.clone();
    for n in 0..22 {
        full = command(
            full,
            json!({"operation":"add_session","campaign":1,"date":"2027-01-03","title":format!("Session {}",n+3),"notes":"A past session"}),
        );
    }
    full = command(
        full,
        json!({"operation":"add_campaign","name":"Another road"}),
    );
    full = try_change(&full, award(&full)).unwrap();
    assert_eq!(full.campaigns.campaigns[0].rewards.len(), 1);
    assert_eq!(full.campaigns.campaigns[0].sessions.len(), 24);
    let archived = command(
        full.clone(),
        json!({"operation":"set_campaign_archived","id":1,"archived":true}),
    );
    let mut expected = serde_json::to_value(&full).unwrap();
    assert!(
        expected["campaigns"]["campaigns"][0]
            .get("archived")
            .is_none()
    );
    expected["campaigns"]["campaigns"][0]["archived"] = json!(true);
    assert_eq!(serde_json::to_value(&archived).unwrap(), expected);
    let restored: Collection = serde_json::from_value(expected).unwrap();
    restored.validate().unwrap();
    assert_eq!(restored, archived);
    let repeated = command(
        restored.clone(),
        json!({"operation":"set_campaign_archived","id":1,"archived":true}),
    );
    assert_eq!(repeated, restored);
    assert_eq!(
        command(
            restored.clone(),
            json!({"operation":"set_campaign_archived","id":1,"archived":false})
        ),
        full
    );
    // Archiving organizes the library, not access rights or a reward reversal.
    assert_eq!(
        restored.player_snapshot(1, 1).unwrap(),
        full.player_snapshot(1, 1).unwrap()
    );
    let bad: wayfarer_rules::campaign::Change =
        serde_json::from_value(json!({"operation":"set_campaign_archived","id":0,"archived":true}))
            .unwrap();
    assert!(
        restored
            .clone()
            .apply(Change::Campaign { change: bad })
            .is_err()
    );

    let archived_bundle = command(
        original,
        json!({"operation":"set_campaign_archived","id":1,"archived":true}),
    );
    let imported = restored
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(archived_bundle),
        })
        .unwrap()
        .collection;
    assert_eq!(
        imported.campaigns.campaigns[..2],
        restored.campaigns.campaigns
    );
    let copy = &imported.campaigns.campaigns[2];
    assert_eq!(serde_json::to_value(copy).unwrap()["archived"], true);
    assert_ne!(copy.id, 1);
    assert_ne!(copy.maps[0].id, restored.campaigns.campaigns[0].maps[0].id);
    let copy_id = copy.id;
    let reopened = command(
        imported,
        json!({"operation":"set_campaign_archived","id":copy_id,"archived":false}),
    );
    assert_eq!(
        serde_json::to_value(&reopened.campaigns.campaigns[0]).unwrap()["archived"],
        true
    );
    assert!(
        serde_json::to_value(&reopened.campaigns.campaigns[2])
            .unwrap()
            .get("archived")
            .is_none()
    );
}

#[test]
fn session_plans_reorder_link_complete_and_copy_without_changing_play_history() {
    let fixture: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    let mut authored = fixture["collection"].clone();
    for session in authored["campaigns"]["campaigns"][0]["sessions"]
        .as_array_mut()
        .unwrap()
    {
        session.as_object_mut().unwrap().remove("scenes");
    }
    let original: Collection = serde_json::from_value(authored).unwrap();
    original.validate().unwrap();
    let session = original.campaigns.campaigns[0].sessions[0].id;
    let encounter = original.campaigns.campaigns[0].encounters[0].id;
    let change =
        |c: &Collection, v: Value| try_change(c, json!({"operation":"campaign","change":v}));
    let set = |id: Option<u32>, title: &str, minutes: u16, notes: &str, link: Option<u32>| json!({"operation":"set_scene","campaign":1,"session":session,"id":id,"profile":{"title":title,"minutes":minutes,"notes":notes,"encounter":link}});
    let first = original.campaigns.next_id;
    let a = change(
        &original,
        set(None, "Meet Bera", 1, "Discuss the rope", None),
    )
    .unwrap();
    let b = change(
        &a,
        set(None, "Cross the gate", 240, "A long scene", Some(encounter)),
    )
    .unwrap();
    let second = first + 1;
    let order = |c: &Collection| {
        serde_json::to_value(&c.campaigns.campaigns[0].sessions[0]).unwrap()["scenes"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["id"].as_u64().unwrap())
            .collect::<Vec<_>>()
    };
    assert_eq!(order(&b), [u64::from(first), u64::from(second)]);
    let move_scene = |id, earlier| json!({"operation":"move_scene","campaign":1,"session":session,"id":id,"earlier":earlier});
    assert!(change(&b, move_scene(first, true)).is_err());
    assert!(change(&b, move_scene(second, false)).is_err());
    let moved = change(&b, move_scene(second, true)).unwrap();
    assert_eq!(order(&moved), [u64::from(second), u64::from(first)]);
    assert_eq!(change(&moved, move_scene(second, false)).unwrap(), b);
    assert!(change(&b, move_scene(0, true)).is_err());
    let done = |id, done| json!({"operation":"set_scene_done","campaign":1,"session":session,"id":id,"done":done});
    let marked = change(&moved, done(second, true)).unwrap();
    assert_eq!(change(&marked, done(second, false)).unwrap(), moved);
    assert!(change(&marked, done(0, true)).is_err());
    let edited = change(
        &marked,
        set(
            Some(second),
            "Gate negotiation",
            45,
            "Updated",
            Some(encounter),
        ),
    )
    .unwrap();
    let plan = serde_json::to_value(&edited.campaigns.campaigns[0].sessions[0]).unwrap();
    assert_eq!(plan["scenes"][0]["done"], true);
    assert_eq!(plan["scenes"][0]["profile"]["minutes"], 45);
    assert_eq!(edited.characters, original.characters);
    assert_eq!(
        edited.campaigns.campaigns[0].encounters,
        original.campaigns.campaigns[0].encounters
    );
    assert_eq!(
        edited.campaigns.campaigns[0].sessions[0].events,
        original.campaigns.campaigns[0].sessions[0].events
    );
    assert_eq!(
        edited.campaigns.campaigns[0].sessions[1],
        original.campaigns.campaigns[0].sessions[1]
    );
    for bad in [
        set(None, "", 10, "", None),
        set(None, "A", 0, "", None),
        set(None, "A", 241, "", None),
        set(None, "A", 10, &"x".repeat(1201), None),
        set(None, "A", 10, "", Some(0)),
        set(Some(0), "A", 10, "", None),
    ] {
        assert!(change(&edited, bad).is_err());
    }
    let mut wrong = set(None, "A", 10, "", None);
    wrong["session"] = json!(0);
    assert!(change(&edited, wrong).is_err());
    let mut full = edited.clone();
    for n in 2..20 {
        full = change(&full, set(None, &format!("Scene {n}"), 10, "", None)).unwrap();
    }
    assert!(change(&full, set(None, "21st", 10, "", None)).is_err());
    let mut duplicate = serde_json::to_value(&edited).unwrap();
    duplicate["campaigns"]["campaigns"][0]["sessions"][0]["scenes"][1]["id"] = json!(second);
    assert!(
        serde_json::from_value::<Collection>(duplicate)
            .unwrap()
            .validate()
            .is_err()
    );
    let restored: Collection =
        serde_json::from_value(serde_json::to_value(&edited).unwrap()).unwrap();
    assert_eq!(restored, edited);
    let imported = original
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(restored),
        })
        .unwrap()
        .collection;
    let copy = &imported.campaigns.campaigns[1];
    let planned = serde_json::to_value(&copy.sessions[0]).unwrap();
    assert_ne!(planned["scenes"][0]["id"], second);
    assert_eq!(
        planned["scenes"][0]["profile"]["encounter"],
        copy.encounters[0].id
    );
    assert_eq!(planned["scenes"][1]["profile"]["encounter"], Value::Null);
    assert_eq!(planned["scenes"][0]["done"], true);
    let deleted_encounter = change(
        &edited,
        json!({"operation":"delete_encounter","campaign":1,"id":encounter}),
    )
    .unwrap();
    let after =
        serde_json::to_value(&deleted_encounter.campaigns.campaigns[0].sessions[0]).unwrap();
    assert_eq!(after["scenes"][0]["profile"]["encounter"], Value::Null);
    assert_eq!(after["scenes"][0]["profile"]["title"], "Gate negotiation");
    let delete = |id| json!({"operation":"delete_scene","campaign":1,"session":session,"id":id});
    assert!(change(&edited, delete(0)).is_err());
    assert_eq!(
        order(&change(&edited, delete(second)).unwrap()),
        [u64::from(first)]
    );
}

#[test]
fn private_handouts_share_exact_player_projection_and_copy_without_leaking_dm_fields() {
    let fixture: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    let mut authored = fixture["collection"].clone();
    for session in authored["campaigns"]["campaigns"][0]["sessions"]
        .as_array_mut()
        .unwrap()
    {
        session.as_object_mut().unwrap().remove("handouts");
    }
    let original: Collection = serde_json::from_value(authored).unwrap();
    original.validate().unwrap();
    let session = original.campaigns.campaigns[0].sessions[0].id;
    let id = original.campaigns.next_id;
    let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==";
    let profile = json!({"title":"Lantern sketch","body":"A simple mark on the gate.","private_notes":"DM secret: Nella hid here","png":png});
    let op = |c: &Collection, v: Value| try_change(c, json!({"operation":"campaign","change":v}));
    let set = |id: Option<u32>, p: Value| json!({"operation":"set_handout","campaign":1,"session":session,"id":id,"profile":p});
    let share = |id, shared| json!({"operation":"set_handout_shared","campaign":1,"session":session,"id":id,"shared":shared});
    let project = |c: &Collection, campaign: u32, session: u32, id: u32, preview: bool| {
        wayfarer_rules::execute(serde_json::from_value(json!({"action":"player_handout","collection":c,"campaign":campaign,"session":session,"id":id,"preview":preview})).unwrap()).map(|v|serde_json::to_value(v).unwrap())
    };
    let draft = op(&original, set(None, profile.clone())).unwrap();
    assert!(project(&draft, 1, session, id, false).is_err());
    let expected = json!({"kind":"player_handout","handout":{"format":"wayfarer-player-handout","version":1,"title":"Lantern sketch","body":"A simple mark on the gate.","png":png}});
    assert_eq!(project(&draft, 1, session, id, true).unwrap(), expected);
    let shared = op(&draft, share(id, true)).unwrap();
    assert_eq!(project(&shared, 1, session, id, false).unwrap(), expected);
    assert!(project(&shared, 0, session, id, true).is_err());
    assert!(project(&shared, 1, 0, id, true).is_err());
    assert!(project(&shared, 1, session, 0, true).is_err());
    assert!(op(&shared, share(0, true)).is_err());
    let unshared = op(&shared, share(id, false)).unwrap();
    assert!(project(&unshared, 1, session, id, false).is_err());
    let mut updated = profile.clone();
    updated["body"] = json!("Players may see a new sketch.");
    let edited = op(&shared, set(Some(id), updated)).unwrap();
    assert!(project(&edited, 1, session, id, false).is_err());
    assert!(op(&edited, set(Some(0), profile.clone())).is_err());
    let before = serde_json::to_value(&shared).unwrap();
    let restored: Collection = serde_json::from_value(before.clone()).unwrap();
    assert_eq!(restored, shared);
    let copied = original
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(shared.clone()),
        })
        .unwrap()
        .collection;
    let c = &copied.campaigns.campaigns[1];
    let sid = c.sessions[0].id;
    let handout = serde_json::to_value(&c.sessions[0]).unwrap()["handouts"][0].clone();
    let hid = handout["id"].as_u64().unwrap() as u32;
    assert_ne!(hid, id);
    assert_eq!(project(&copied, c.id, sid, hid, false).unwrap(), expected);
    let deletion =
        |id| json!({"operation":"delete_handout","campaign":1,"session":session,"id":id});
    assert!(op(&shared, deletion(0)).is_err());
    assert!(project(&op(&shared, deletion(id)).unwrap(), 1, session, id, true).is_err());
    for (field, value) in [
        ("title", json!("")),
        ("body", json!("x".repeat(4001))),
        ("private_notes", json!("x".repeat(1201))),
        ("png", json!("https://example.invalid/x.png")),
    ] {
        let mut bad = profile.clone();
        bad[field] = value;
        assert!(op(&shared, set(None, bad)).is_err());
    }
    let mut image_only = profile.clone();
    image_only["body"] = json!("");
    assert!(op(&shared, set(None, image_only)).is_ok());
    let mut empty = profile.clone();
    empty["body"] = json!(" ");
    empty["png"] = Value::Null;
    assert!(op(&shared, set(None, empty)).is_err());
    let mut text = profile.clone();
    text["png"] = Value::Null;
    let text_only = op(&shared, set(None, text.clone())).unwrap();
    let text_id = shared.campaigns.next_id;
    assert!(
        project(&text_only, 1, session, text_id, true).unwrap()["handout"]
            .get("png")
            .is_none()
    );
    let mut full = text_only;
    for _ in 2..12 {
        full = op(&full, set(None, text.clone())).unwrap();
    }
    assert!(op(&full, set(None, text)).is_err());
    let mut duplicate = serde_json::to_value(&full).unwrap();
    duplicate["campaigns"]["campaigns"][0]["sessions"][0]["handouts"][1]["id"] = json!(id);
    assert!(
        serde_json::from_value::<Collection>(duplicate)
            .unwrap()
            .validate()
            .is_err()
    );
    assert_eq!(shared.characters, original.characters);
    assert_eq!(
        shared.campaigns.campaigns[0].encounters,
        original.campaigns.campaigns[0].encounters
    );
}

#[test]
fn dm_screen_pins_are_bounded_private_ordered_and_portable() {
    let fixture: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    let original: Collection = serde_json::from_value(fixture["collection"].clone()).unwrap();
    let note = json!({"kind":"note","title":"Secret door","body":"Tell only the DM"});
    let rule = json!({"kind":"rule","key":"ability-check"});
    let roll = json!({"kind":"roll","title":"Secret check","sides":20,"count":1,"bonus":4,"mode":"advantage"});
    let pins = json!([note, rule, roll]);
    let set = |c: &Collection, campaign, pins: Value| {
        try_change(
            c,
            json!({"operation":"campaign","change":{"operation":"set_dm_pins","campaign":campaign,"pins":pins}}),
        )
    };
    let pinned = set(&original, 1, pins.clone()).unwrap();
    let saved = serde_json::to_value(&pinned).unwrap();
    assert_eq!(saved["campaigns"]["campaigns"][0]["dm_pins"], pins);
    assert_eq!(pinned.characters, original.characters);
    assert_eq!(
        pinned.player_snapshot(1, 1).unwrap(),
        original.player_snapshot(1, 1).unwrap()
    );
    assert_eq!(set(&pinned, 1, json!([])).unwrap(), original);
    let reordered = set(&pinned, 1, json!([roll, note, rule])).unwrap();
    assert_eq!(
        serde_json::to_value(&reordered).unwrap()["campaigns"]["campaigns"][0]["dm_pins"][0],
        roll
    );
    let restored: Collection = serde_json::from_value(saved).unwrap();
    restored.validate().unwrap();
    assert_eq!(restored, pinned);
    let copied = original
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(restored),
        })
        .unwrap()
        .collection;
    assert_eq!(
        serde_json::to_value(&copied.campaigns.campaigns[1]).unwrap()["dm_pins"],
        pins
    );
    assert!(
        serde_json::to_value(&copied.campaigns.campaigns[0])
            .unwrap()
            .get("dm_pins")
            .is_none()
    );
    let dozen = json!(vec![note.clone(); 12]);
    assert!(set(&pinned, 1, dozen).is_ok());
    assert!(set(&pinned, 1, json!(vec![note.clone(); 13])).is_err());
    assert!(set(&pinned, 0, pins).is_err());
    for invalid in [
        json!({"kind":"note","title":"","body":"x"}),
        json!({"kind":"note","title":"X","body":" "}),
        json!({"kind":"note","title":"X","body":"x".repeat(1201)}),
        json!({"kind":"rule","key":"not-a-real-rule"}),
        json!({"kind":"roll","title":"","sides":20,"count":1,"bonus":4,"mode":"normal"}),
        json!({"kind":"roll","title":"X","sides":3,"count":1,"bonus":0,"mode":"normal"}),
        json!({"kind":"roll","title":"X","sides":6,"count":2,"bonus":0,"mode":"advantage"}),
    ] {
        assert!(set(&pinned, 1, json!([invalid])).is_err());
    }
    assert!(set(&pinned, 1, json!([rule, rule])).is_err());
    assert_eq!(
        serde_json::to_value(&pinned.campaigns.campaigns[0]).unwrap()["dm_pins"],
        json!([note, rule, roll])
    );
}

#[test]
fn scoped_player_journals_and_public_recap_acknowledgments_are_private_and_revision_checked() {
    let fixture: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    let original: Collection = serde_json::from_value(fixture["collection"].clone()).unwrap();
    let session = original.campaigns.campaigns[0].sessions[0].id;
    let op = |c: &Collection, v: Value| try_change(c, json!({"operation":"campaign","change":v}));
    let recap = |text: &str| json!({"operation":"set_player_recap","campaign":1,"session":session,"text":text});
    let journal = |character, notes: &str| json!({"operation":"set_player_journal","campaign":1,"session":session,"character":character,"notes":notes});
    let ack = |character, revision| json!({"operation":"acknowledge_player_recap","campaign":1,"session":session,"character":character,"revision":revision});
    let view = |c: &Collection, campaign, session, character| {
        wayfarer_rules::execute(serde_json::from_value(json!({"action":"player_journal","collection":c,"campaign":campaign,"session":session,"character":character})).unwrap()).map(|v|serde_json::to_value(v).unwrap()["journal"].clone())
    };
    assert_eq!(
        view(&original, 1, session, 1).unwrap(),
        json!({"format":"wayfarer-player-journal","version":1,"recap":"","revision":0,"notes":"","acknowledged":null})
    );
    assert!(view(&original, 0, session, 1).is_err());
    assert!(view(&original, 1, 0, 1).is_err());
    assert!(view(&original, 1, session, 0).is_err());
    assert!(op(&original, journal(0, "intruder")).is_err());
    assert!(op(&original, ack(1, 0)).is_err());
    assert_eq!(op(&original, recap("")).unwrap(), original);
    let c = op(&original, recap("We reached Lantern Dock.")).unwrap();
    let ack_first = op(&c, ack(1, 1)).unwrap();
    assert_eq!(view(&ack_first, 1, session, 1).unwrap()["notes"], "");
    assert_eq!(op(&c, recap("We reached Lantern Dock.")).unwrap(), c);
    let c = op(&c, journal(1, "Sable private note")).unwrap();
    let c = op(&c, journal(2, "Neri private note")).unwrap();
    let c = op(&c, ack(1, 1)).unwrap();
    assert_eq!(
        view(&c, 1, session, 1).unwrap(),
        json!({"format":"wayfarer-player-journal","version":1,"recap":"We reached Lantern Dock.","revision":1,"notes":"Sable private note","acknowledged":1})
    );
    assert_eq!(
        view(&c, 1, session, 2).unwrap()["notes"],
        "Neri private note"
    );
    assert_eq!(
        view(&c, 1, session, 2).unwrap()["acknowledged"],
        Value::Null
    );
    let c = op(&c, journal(1, "Sable amended")).unwrap();
    assert_eq!(view(&c, 1, session, 1).unwrap()["acknowledged"], 1);
    let edited = op(&c, recap("We reached the gate.")).unwrap();
    assert_eq!(view(&edited, 1, session, 1).unwrap()["revision"], 2);
    assert_eq!(view(&edited, 1, session, 1).unwrap()["acknowledged"], 1);
    assert!(op(&edited, ack(1, 1)).is_err());
    assert!(op(&edited, ack(0, 2)).is_err());
    let accepted = op(&edited, ack(1, 2)).unwrap();
    assert_eq!(view(&accepted, 1, session, 1).unwrap()["acknowledged"], 2);
    let blank = op(&accepted, recap("")).unwrap();
    assert!(op(&blank, ack(1, 3)).is_err());
    assert!(op(&accepted, recap(&"x".repeat(1201))).is_err());
    assert!(op(&accepted, journal(1, &"x".repeat(1201))).is_err());
    assert_eq!(accepted.characters, original.characters);
    assert_eq!(
        accepted.campaigns.campaigns[0].sessions[0].notes,
        original.campaigns.campaigns[0].sessions[0].notes
    );
    let absent = accepted
        .clone()
        .apply(Change::Delete { id: 1 })
        .unwrap()
        .collection;
    assert!(view(&absent, 1, session, 1).is_err());
    assert!(op(&absent, journal(1, "missing character")).is_err());
    assert!(op(&absent, ack(1, 2)).is_err());
    assert_eq!(
        serde_json::to_value(&absent.campaigns.campaigns[0].sessions[0]).unwrap()["journals"],
        serde_json::to_value(&accepted.campaigns.campaigns[0].sessions[0]).unwrap()["journals"]
    );
    let copied = original
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(accepted.clone()),
        })
        .unwrap()
        .collection;
    let copy = &copied.campaigns.campaigns[1];
    let member = copy.party[0].character_id.unwrap();
    assert_eq!(
        view(&copied, copy.id, copy.sessions[0].id, member).unwrap()["notes"],
        "Sable amended"
    );
    assert!(view(&copied, copy.id, copy.sessions[0].id, 1).is_err());
    let removed=op(&accepted,json!({"operation":"remove_party_member","campaign":1,"id":original.campaigns.campaigns[0].party[0].id})).unwrap();
    assert!(view(&removed, 1, session, 1).is_err());
    assert_eq!(
        view(&removed, 1, session, 2).unwrap()["notes"],
        "Neri private note"
    );
    let mut bad = serde_json::to_value(&accepted).unwrap();
    bad["campaigns"]["campaigns"][0]["sessions"][0]["journals"][0]["acknowledged"] = json!(3);
    assert!(
        serde_json::from_value::<Collection>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    let raw = serde_json::to_value(&accepted).unwrap();
    for (field, value) in [
        ("member", json!(0)),
        (
            "member",
            raw["campaigns"]["campaigns"][0]["sessions"][0]["journals"][1]["member"].clone(),
        ),
        ("notes", json!("x".repeat(1201))),
        ("acknowledged", json!(0)),
    ] {
        let mut bad = raw.clone();
        bad["campaigns"]["campaigns"][0]["sessions"][0]["journals"][0][field] = value;
        assert!(
            serde_json::from_value::<Collection>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    let mut invalid = raw.clone();
    invalid["campaigns"]["campaigns"][0]["sessions"][0]["journals"] =
        json!(vec![raw["campaigns"]["campaigns"][0]["sessions"][0]["journals"][0].clone(); 11]);
    assert!(
        serde_json::from_value::<Collection>(invalid)
            .unwrap()
            .validate()
            .is_err()
    );
    for (field, value) in [("revision", json!(0)), ("text", json!("x".repeat(1201)))] {
        let mut bad = raw.clone();
        bad["campaigns"]["campaigns"][0]["sessions"][0]["recap"][field] = value;
        assert!(
            serde_json::from_value::<Collection>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    let mut max = raw;
    max["campaigns"]["campaigns"][0]["sessions"][0]["recap"]["revision"] = json!(u32::MAX);
    let max: Collection = serde_json::from_value(max).unwrap();
    assert!(op(&max, recap("Too many revisions")).is_err());
}

#[test]
fn character_biography_portrait_is_bounded_portable_and_does_not_change_rules() {
    let fixture: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    let original: Collection = serde_json::from_value(fixture["collection"].clone()).unwrap();
    let mut raw = serde_json::to_value(&original.characters[0].character).unwrap();
    assert!(raw.get("biography").is_none());
    let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP436DwHwAGwAKfEDfU4gAAAABJRU5ErkJggg==";
    let bio = json!({"personality":"Curious","ideals":"Keep promises","bonds":"The ferry crew","flaws":"Too trusting","backstory":"Sable grew up near the river.\nNow she travels.","portrait_png":png});
    raw["biography"] = bio.clone();
    let character: Character = serde_json::from_value(raw.clone()).unwrap();
    character.validate().unwrap();
    assert_eq!(
        character.derived(),
        original.characters[0].character.derived()
    );
    assert_eq!(character.hp, original.characters[0].character.hp);
    let saved = original
        .clone()
        .apply(Change::Replace {
            id: 1,
            character: character.clone(),
        })
        .unwrap()
        .collection;
    assert_eq!(saved.characters[1], original.characters[1]);
    assert_eq!(
        saved.player_snapshot(1, 1).unwrap(),
        original.player_snapshot(1, 1).unwrap()
    );
    assert_eq!(
        serde_json::to_value(&saved.characters[0].character).unwrap()["biography"],
        bio
    );
    let copy = original
        .clone()
        .apply(Change::ImportCampaign {
            bundle: Box::new(saved.clone()),
        })
        .unwrap()
        .collection;
    let new_id = copy.campaigns.campaigns[1].party[0].character_id.unwrap();
    assert_eq!(
        serde_json::to_value(
            &copy
                .characters
                .iter()
                .find(|e| e.id == new_id)
                .unwrap()
                .character
        )
        .unwrap()["biography"],
        bio
    );
    let updated=wayfarer_rules::execute(serde_json::from_value(json!({"action":"update","character":character,"name":"Sable Vale","class":original.characters[0].character.class,"ancestry":original.characters[0].character.ancestry,"background":original.characters[0].character.background,"scores":original.characters[0].character.scores})).unwrap()).unwrap();
    assert_eq!(
        serde_json::to_value(updated).unwrap()["sheet"]["character"]["biography"],
        bio
    );
    for (field, value) in [
        ("personality", json!("x".repeat(501))),
        ("ideals", json!("x".repeat(501))),
        ("bonds", json!("x".repeat(501))),
        ("flaws", json!("x".repeat(501))),
        ("backstory", json!("x".repeat(4001))),
        ("backstory", json!("bad\u{0000}control")),
        ("portrait_png", json!("https://example.invalid/x.png")),
    ] {
        let mut bad = raw.clone();
        bad["biography"][field] = value;
        assert!(
            serde_json::from_value::<Character>(bad)
                .unwrap()
                .validate()
                .is_err(),
            "{field}"
        );
    }
    let mut text_only = raw.clone();
    text_only["biography"]["portrait_png"] = Value::Null;
    assert!(
        serde_json::from_value::<Character>(text_only)
            .unwrap()
            .validate()
            .is_ok()
    );
    raw["biography"] = Value::Null;
    assert_eq!(
        serde_json::from_value::<Character>(raw).unwrap(),
        original.characters[0].character
    );
}

#[test]
fn imported_spell_effects_remap_every_identity() {
    let mut bundle = Collection::default();
    let c = &mut bundle.campaigns;
    for v in [
        json!({"operation":"add_campaign","name":"Road"}),
        json!({"operation":"add_encounter","campaign":1,"name":"Bridge"}),
        json!({"operation":"add_participant","campaign":1,"encounter":2,"name":"Caster","ac":10,"max_hp":10,"hp":10,"initiative":10,"source":"manual"}),
        json!({"operation":"add_participant","campaign":1,"encounter":2,"name":"Target","ac":10,"max_hp":10,"hp":10,"initiative":0,"source":"manual"}),
        json!({"operation":"set_spell_effect","campaign":1,"encounter":2,"id":null,"profile":{"name":"Ward","source":3,"targets":[4],"rounds":0,"concentration":false,"active":true}}),
    ] {
        c.apply(serde_json::from_value(v).unwrap()).unwrap();
    }
    let mut dest = Collection::default();
    dest.campaigns
        .apply(
            serde_json::from_value(json!({"operation":"add_campaign","name":"Existing"})).unwrap(),
        )
        .unwrap();
    let mut dest = dest
        .apply(Change::ImportCampaign {
            bundle: Box::new(bundle.clone()),
        })
        .unwrap()
        .collection;
    let e = &dest.campaigns.campaigns[1].encounters[0];
    let effect = &e.spell_effects[0];
    assert_ne!(effect.id, 5);
    assert_eq!(effect.profile.source, Some(e.participants[0].id));
    assert_eq!(effect.profile.targets, [e.participants[1].id]);
    let (campaign, encounter, source, target) = (
        dest.campaigns.campaigns[1].id,
        e.id,
        e.participants[0].id,
        e.participants[1].id,
    );
    dest.campaigns.apply(serde_json::from_value(json!({"operation":"remove_participant","campaign":campaign,"encounter":encounter,"id":source})).unwrap()).unwrap();
    let effect = &dest.campaigns.campaigns[1].encounters[0].spell_effects[0];
    assert!(effect.profile.active);
    assert!(effect.profile.source.is_none());
    dest.campaigns.apply(serde_json::from_value(json!({"operation":"remove_participant","campaign":campaign,"encounter":encounter,"id":target})).unwrap()).unwrap();
    assert!(
        dest.campaigns.campaigns[1].encounters[0]
            .spell_effects
            .is_empty()
    );
    assert!(
        bundle.campaigns.campaigns[0].encounters[0].spell_effects[0]
            .profile
            .active
    );
}

#[test]
fn campaign_import_remaps_companions_owners_and_live_and_template_links() {
    let mut bundle = Collection::default();
    for v in [
        json!({"operation":"add_campaign","name":"Road"}),
        json!({"operation":"add_encounter","campaign":1,"name":"Bridge"}),
        json!({"operation":"add_party_member","campaign":1,"name":"Owner","character_id":null}),
        json!({"operation":"set_companion","campaign":1,"id":null,"profile":{"name":"Wolf","owner":3,"summoned":false,"ac":12,"max_hp":11,"initiative":2,"creature":"Wolf","notes":""}}),
        json!({"operation":"add_companion_participant","campaign":1,"encounter":2,"companion":4}),
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    ] {
        bundle
            .campaigns
            .apply(serde_json::from_value(v).unwrap())
            .unwrap();
    }
    let mut dest = Collection::default();
    dest.campaigns
        .apply(serde_json::from_value(json!({"operation":"add_campaign","name":"Other"})).unwrap())
        .unwrap();
    dest.campaigns
        .apply(
            serde_json::from_value(
                json!({"operation":"add_encounter","campaign":1,"name":"Existing encounter"}),
            )
            .unwrap(),
        )
        .unwrap();
    let dest = dest
        .apply(Change::ImportCampaign {
            bundle: Box::new(bundle.clone()),
        })
        .unwrap()
        .collection;
    let c = &dest.campaigns.campaigns[1];
    let companion = &c.companions[0];
    assert_ne!(companion.id, 4);
    assert_eq!(companion.profile.owner, Some(c.party[0].id));
    assert_eq!(
        c.encounters[0].participants[0].companion,
        Some(companion.id)
    );
    assert_eq!(c.templates[0].participants[0].companion, Some(companion.id));
    assert_eq!(bundle.campaigns.campaigns[0].companions[0].id, 4);
}

fn reviewed_health_fixture() -> (Collection, u32, u32, u32) {
    let mut c = add(add(Collection::default(), "Twin"), "Twin");
    let campaign = |c: Collection, change: Value| {
        c.apply(serde_json::from_value(json!({"operation":"campaign","change":change})).unwrap())
            .unwrap()
            .collection
    };
    c = campaign(
        c,
        json!({"operation":"add_campaign","name":"Health review"}),
    );
    let cid = c.campaigns.campaigns[0].id;
    c = campaign(
        c,
        json!({"operation":"add_party_member","campaign":cid,"name":"Twin","character_id":1}),
    );
    c = campaign(
        c,
        json!({"operation":"add_party_member","campaign":cid,"name":"Twin","character_id":2}),
    );
    c = campaign(
        c,
        json!({"operation":"add_encounter","campaign":cid,"name":"Bridge"}),
    );
    let eid = c.campaigns.campaigns[0].encounters[0].id;
    let max = c.characters[0].character.derived().max_hp;
    c = campaign(
        c,
        json!({"operation":"add_participant","campaign":cid,"encounter":eid,"name":"Twin","ac":12,"max_hp":max,"hp":5,"initiative":10,"source":"Character snapshot"}),
    );
    let pid = c.campaigns.campaigns[0].encounters[0].participants[0].id;
    (c, cid, eid, pid)
}

#[test]
fn reviewed_snapshot_hp_reconciliation_changes_only_explicit_positive_live_sheet() {
    let (c, cid, eid, pid) = reviewed_health_fixture();
    let member = c.campaigns.campaigns[0].party[1].id;
    let max = c.characters[1].character.derived().max_hp;
    let review = |snapshot_hp: u16, sheet_hp: i16| -> Change {
        serde_json::from_value(json!({"operation":"reconcile_snapshot_hp","review":{
            "campaign":cid,"encounter":eid,"participant":pid,"member":member,"character":2,
            "round":1,"turn":null,"snapshot_hp":snapshot_hp,"sheet_hp":sheet_hp,"maximum":max
        }}))
        .unwrap()
    };
    let v = c.clone().apply(review(5, max)).unwrap().collection;
    let mut expected = c.clone();
    expected.characters[1].character.hp = 5;
    assert_eq!(v, expected);
    let mut healing = v;
    healing.campaigns.campaigns[0].encounters[0].participants[0].hp = max as u16;
    let mut healed = healing.clone();
    healed.characters[1].character.hp = max;
    assert_eq!(
        healing.apply(review(max as u16, 5)).unwrap().collection,
        healed
    );
}

#[test]
fn reviewed_snapshot_hp_rejects_stale_identity_health_and_manual_only_cases() {
    let (c, cid, eid, pid) = reviewed_health_fixture();
    let member = c.campaigns.campaigns[0].party[1].id;
    let max = c.characters[1].character.derived().max_hp;
    let valid = json!({"operation":"reconcile_snapshot_hp","review":{
        "campaign":cid,"encounter":eid,"participant":pid,"member":member,"character":2,
        "round":1,"turn":null,"snapshot_hp":5,"sheet_hp":max,"maximum":max
    }});
    let assert_reject = |collection: Collection, request: Value| {
        let before = collection.clone();
        assert!(
            collection
                .clone()
                .apply(serde_json::from_value::<Change>(request).unwrap())
                .is_err()
        );
        assert_eq!(collection, before);
    };
    for (field, value) in [
        ("campaign", json!(999)),
        ("encounter", json!(999)),
        ("participant", json!(999)),
        ("member", json!(999)),
        ("character", json!(999)),
        ("character", json!(1)),
        ("round", json!(2)),
        ("turn", json!(pid)),
        ("snapshot_hp", json!(4)),
        ("sheet_hp", json!(max - 1)),
        ("maximum", json!(max + 1)),
    ] {
        let mut bad = valid.clone();
        bad["review"][field] = value;
        assert_reject(c.clone(), bad);
    }
    let mut manual = c.clone();
    manual.campaigns.campaigns[0].encounters[0].participants[0].source = "Manual".into();
    assert_reject(manual, valid.clone());
    let mut mismatch = c.clone();
    mismatch.campaigns.campaigns[0].encounters[0].participants[0].max_hp = (max + 1) as u16;
    assert_reject(mismatch.clone(), valid.clone());
    let mut bad = valid.clone();
    bad["review"]["maximum"] = json!(max + 1);
    assert_reject(mismatch, bad);
    let mut zero = c.clone();
    zero.campaigns.campaigns[0].encounters[0].participants[0].hp = 0;
    let mut bad = valid.clone();
    bad["review"]["snapshot_hp"] = json!(0);
    assert_reject(zero, bad);
    let mut zero = c.clone();
    zero.characters[1].character.hp = 0;
    let mut bad = valid.clone();
    bad["review"]["sheet_hp"] = json!(0);
    assert_reject(zero, bad);
    let mut same = c.clone();
    same.characters[1].character.hp = 5;
    let mut bad = valid.clone();
    bad["review"]["sheet_hp"] = json!(5);
    assert_reject(same, bad);
    let mut temporary = c.clone();
    temporary.campaigns.campaigns[0].encounters[0].participants[0]
        .vitality
        .temporary_hp = 1;
    assert_reject(temporary, valid.clone());
    let mut temporary = c.clone();
    temporary.characters[1].character.combat.temporary_hp = 1;
    assert_reject(temporary, valid);
}

#[test]
fn reviewed_snapshot_hp_reversal_requires_exact_post_correction_and_restores_only_prior_hp() {
    let (c, cid, eid, pid) = reviewed_health_fixture();
    let member = c.campaigns.campaigns[0].party[1].id;
    let max = c.characters[1].character.derived().max_hp;
    let original = json!({"operation":"reconcile_snapshot_hp","review":{
        "campaign":cid,"encounter":eid,"participant":pid,"member":member,"character":2,
        "round":1,"turn":null,"snapshot_hp":5,"sheet_hp":max,"maximum":max
    }});
    let applied = c
        .clone()
        .apply(serde_json::from_value::<Change>(original).unwrap())
        .unwrap()
        .collection;
    let undo = json!({"operation":"reconcile_snapshot_hp","review":{
        "campaign":cid,"encounter":eid,"participant":pid,"member":member,"character":2,
        "round":1,"turn":null,"snapshot_hp":5,"sheet_hp":5,"maximum":max,"restore_hp":max
    }});
    let undone = applied
        .clone()
        .apply(serde_json::from_value::<Change>(undo.clone()).unwrap())
        .unwrap()
        .collection;
    assert_eq!(undone, c);
    let assert_reject = |collection: Collection, request: Value| {
        let before = collection.clone();
        assert!(
            collection
                .clone()
                .apply(serde_json::from_value::<Change>(request).unwrap())
                .is_err()
        );
        assert_eq!(collection, before);
    };
    assert_reject(undone, undo.clone()); // stale already reversed
    for restore in [0, -1, max + 1, 5] {
        let mut bad = undo.clone();
        bad["review"]["restore_hp"] = json!(restore);
        assert_reject(applied.clone(), bad);
    }
    let mut changed_sheet = applied.clone();
    changed_sheet.characters[1].character.hp = 6;
    let mut bad = undo.clone();
    bad["review"]["sheet_hp"] = json!(6);
    assert_reject(changed_sheet, bad);
    let mut changed_snapshot = applied.clone();
    changed_snapshot.campaigns.campaigns[0].encounters[0].participants[0].hp = 6;
    assert_reject(changed_snapshot, undo.clone());
    let mut stale = undo.clone();
    stale["review"]["round"] = json!(2);
    assert_reject(applied.clone(), stale);
    let mut temp = applied.clone();
    temp.characters[1].character.combat.temporary_hp = 1;
    assert_reject(temp, undo);
}

#[test]
fn reedwater_routes_are_private_preparation_and_clues_require_explicit_sharing() {
    let doc: Value =
        serde_json::from_str(include_str!("fixtures/reedwater-campaign.json")).unwrap();
    let fixture: Collection = serde_json::from_value(doc["collection"].clone()).unwrap();
    fixture.validate().unwrap();
    let c = &fixture.campaigns.campaigns[0];
    let first = serde_json::to_value(&c.sessions[0]).unwrap();
    let second = serde_json::to_value(&c.sessions[1]).unwrap();
    let scenes = first["scenes"].as_array().unwrap();
    assert_eq!(scenes.len(), 3);
    for (scene, title) in scenes.iter().zip([
        "Route A · Repair the rope",
        "Route B · Borrow the skiff",
        "Route C · Wait on high ground",
    ]) {
        assert_eq!(scene["profile"]["title"], title);
        assert_eq!(scene["done"], false);
    }
    assert_eq!(scenes[0]["profile"]["encounter"], c.encounters[0].id);
    assert_eq!(scenes[1]["profile"]["encounter"], Value::Null);
    assert_eq!(scenes[2]["profile"]["encounter"], Value::Null);
    assert_eq!(
        second["scenes"][0]["profile"]["title"],
        "Finale · The village decides"
    );
    let draft = &first["handouts"][0];
    let hid = draft["id"].as_u64().unwrap() as u32;
    let sid = c.sessions[0].id;
    let project = |col: &Collection, preview: bool| {
        wayfarer_rules::execute(serde_json::from_value(json!({"action":"player_handout","collection":col,"campaign":c.id,"session":sid,"id":hid,"preview":preview})).unwrap()).map(|x|serde_json::to_value(x).unwrap())
    };
    assert_eq!(draft["shared"], false);
    assert_eq!(second["handouts"][0]["shared"], false);
    assert!(project(&fixture, false).is_err());
    assert_eq!(
        project(&fixture, true).unwrap()["handout"]["title"],
        "Dock notice"
    );
    let changed = try_change(&fixture,json!({"operation":"campaign","change":{"operation":"set_handout_shared","campaign":c.id,"session":sid,"id":hid,"shared":true}})).unwrap();
    let exposed = project(&changed, false).unwrap();
    assert_eq!(
        exposed["handout"]["body"],
        "Ferry closed. Spare rope at the rack. Ask Bera before borrowing the skiff."
    );
    assert!(!exposed.to_string().contains("Tovin caused"));
    assert_eq!(changed.characters, fixture.characters);
    assert_eq!(changed.campaigns.campaigns[0].encounters, c.encounters);
    assert_eq!(changed.campaigns.campaigns[0].sessions[1], c.sessions[1]);
}
