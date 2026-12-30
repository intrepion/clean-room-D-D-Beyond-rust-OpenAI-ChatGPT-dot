use serde_json::{Value, json};
use wayfarer_rules::{
    campaign::{Campaigns, Change},
    collection::{Change as CollectionChange, Collection},
};
fn apply(c: &mut Campaigns, v: Value) {
    c.apply(serde_json::from_value::<Change>(v).unwrap())
        .unwrap();
}
fn reject(c: &mut Campaigns, v: Value) {
    let before = c.clone();
    assert!(
        c.apply(serde_json::from_value::<Change>(v).unwrap())
            .is_err()
    );
    assert_eq!(*c, before);
}
fn participant(n: &str, initiative: i16) -> Value {
    json!({"operation":"add_participant","campaign":1,"encounter":2,"name":n,"ac":13,"max_hp":10,"hp":8,"initiative":initiative,"source":"manual"})
}
fn setup() -> Campaigns {
    let mut c = Campaigns::default();
    apply(
        &mut c,
        json!({"operation":"add_campaign","name":"The Lantern Road"}),
    );
    apply(
        &mut c,
        json!({"operation":"add_encounter","campaign":1,"name":"Bridge"}),
    );
    c
}
#[test]
fn deterministic_order_and_turns() {
    let mut c = setup();
    reject(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    reject(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    for (name, initiative) in [("First", 10), ("Second", 20), ("Third", 10)] {
        apply(&mut c, participant(name, initiative));
    }
    let state = |c: &Campaigns| {
        let e = &c.campaigns[0].encounters[0];
        (
            e.round,
            e.turn,
            e.participants.iter().map(|p| p.id).collect::<Vec<_>>(),
        )
    };
    assert_eq!(state(&c), (1, None, vec![4, 3, 5]));
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    assert_eq!(state(&c), (1, Some(4), vec![4, 3, 5]));
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    assert_eq!(state(&c), (1, Some(3), vec![4, 3, 5]));
    apply(
        &mut c,
        json!({"operation":"initiative","campaign":1,"encounter":2,"id":3,"initiative":30}),
    );
    assert_eq!(state(&c), (1, Some(3), vec![3, 4, 5]));
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    assert_eq!(state(&c), (1, Some(5), vec![3, 4, 5]));
    apply(
        &mut c,
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":5}),
    );
    assert_eq!(state(&c), (2, Some(3), vec![3, 4]));
    apply(
        &mut c,
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":4}),
    );
    assert_eq!(state(&c), (2, Some(3), vec![3]));
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":-99}),
    );
    assert_eq!(c.campaigns[0].encounters[0].participants[0].hp, 0);
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":99}),
    );
    assert_eq!(c.campaigns[0].encounters[0].participants[0].hp, 10);
    apply(
        &mut c,
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":3}),
    );
    assert_eq!(state(&c), (2, None, vec![]));
    apply(
        &mut c,
        json!({"operation":"edit_campaign","id":1,"name":"New","notes":"Session one"}),
    );
    assert_eq!(c.campaigns[0].notes, "Session one");
    apply(
        &mut c,
        json!({"operation":"delete_encounter","campaign":1,"id":2}),
    );
    assert!(c.campaigns[0].encounters.is_empty());
    apply(&mut c, json!({"operation":"delete_campaign","id":1}));
    assert!(c.campaigns.is_empty());
    assert_eq!(c.next_id, 6);
}
#[test]
fn invalid_imports_and_limits() {
    let mut c = setup();
    apply(&mut c, participant("A", 10));
    apply(&mut c, participant("B", 9));
    let good = serde_json::to_value(&c).unwrap();
    for (path, value) in [
        ("/next_id", json!(0)),
        ("/campaigns/0/id", json!(0)),
        ("/campaigns/0/id", json!(200)),
        ("/campaigns/0/name", json!("")),
        ("/campaigns/0/notes", json!("x".repeat(1001))),
        ("/campaigns/0/encounters/0/id", json!(1)),
        ("/campaigns/0/encounters/0/name", json!("")),
        ("/campaigns/0/encounters/0/round", json!(0)),
        ("/campaigns/0/encounters/0/turn", json!(99)),
        (
            "/campaigns/0/encounters/0/participants/1/initiative",
            json!(11),
        ),
        ("/campaigns/0/encounters/0/participants/0/id", json!(2)),
        ("/campaigns/0/encounters/0/participants/0/name", json!("")),
        ("/campaigns/0/encounters/0/participants/0/source", json!("")),
        ("/campaigns/0/encounters/0/participants/0/ac", json!(0)),
        ("/campaigns/0/encounters/0/participants/0/max_hp", json!(0)),
        ("/campaigns/0/encounters/0/participants/0/hp", json!(11)),
        (
            "/campaigns/0/encounters/0/participants/0/initiative",
            json!(101),
        ),
    ] {
        let mut bad = good.clone();
        *bad.pointer_mut(path).unwrap() = value;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err(),
            "{path}"
        );
    }
    let mut bad = good.clone();
    bad["campaigns"] = json!(vec![good["campaigns"][0].clone(); 11]);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    let mut bad = good.clone();
    bad["campaigns"][0]["encounters"] =
        json!(vec![good["campaigns"][0]["encounters"][0].clone(); 5]);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    let mut bad = good.clone();
    bad["campaigns"][0]["encounters"][0]["participants"] = json!(vec![
            good["campaigns"][0]["encounters"][0]["participants"][0]
                .clone();
            31
        ]);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    for v in [
        json!({"operation":"edit_campaign","id":99,"name":"X","notes":""}),
        json!({"operation":"delete_encounter","campaign":1,"id":99}),
        json!({"operation":"initiative","campaign":1,"encounter":2,"id":99,"initiative":0}),
        json!({"operation":"health","campaign":1,"encounter":2,"id":99,"delta":1}),
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":99}),
        participant("", 10),
        participant("Too fast", 101),
    ] {
        reject(&mut c, v);
    }
    c.next_id = u32::MAX;
    reject(&mut c, json!({"operation":"add_campaign","name":"New"}));
    let mut collection = Collection::default();
    collection = collection
        .apply(CollectionChange::Campaign {
            change: Change::AddCampaign {
                name: "Campaign".into(),
            },
        })
        .unwrap()
        .collection;
    assert_eq!(collection.campaigns.campaigns.len(), 1);
    assert!(collection.characters.is_empty());
}

#[test]
fn journal_preserves_old_campaigns_and_validates_atomic_edits() {
    let mut c: Campaigns = serde_json::from_value(json!({
        "next_id":2,"campaigns":[{"id":1,"name":"Old","notes":"Prior notes","encounters":[]}]
    }))
    .unwrap();
    assert!(c.campaigns[0].sessions.is_empty());
    apply(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2026-12-29","title":"The bridge","notes":"Found a key"}),
    );
    apply(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2024-02-29","title":"First meeting","notes":""}),
    );
    assert_eq!(
        c.campaigns[0]
            .sessions
            .iter()
            .map(|s| s.id)
            .collect::<Vec<_>>(),
        vec![3, 2]
    );
    apply(
        &mut c,
        json!({"operation":"edit_session","campaign":1,"id":2,"date":"2024-02-29","title":"Bridge retold","notes":"Retained key"}),
    );
    assert_eq!(c.campaigns[0].sessions[0].title, "Bridge retold");
    assert_eq!(c.campaigns[0].notes, "Prior notes");
    for date in [
        "",
        "2025-02-29",
        "2024-02-30",
        "1900-02-29",
        "2026-04-31",
        "2026-00-01",
        "2026-01-00",
        "2026-13-01",
        "0000-01-01",
        "2026/01/01",
        "2026-01/01",
        "é24-01-01",
        "2026-1-01",
        "abcd-01-01",
        "2026-ab-01",
        "2026-01-xx",
    ] {
        reject(
            &mut c,
            json!({"operation":"add_session","campaign":1,"date":date,"title":"Invalid","notes":""}),
        );
    }
    for date in [
        "2000-02-29",
        "2026-04-30",
        "2026-01-31",
        "2026-06-30",
        "2026-09-30",
        "2026-11-30",
        "2025-02-28",
    ] {
        apply(
            &mut c,
            json!({"operation":"add_session","campaign":1,"date":date,"title":"Valid","notes":""}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2026-01-01","title":"","notes":""}),
    );
    reject(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2026-01-01","title":"Too long","notes":"x".repeat(1201)}),
    );
    reject(
        &mut c,
        json!({"operation":"edit_session","campaign":1,"id":999,"date":"2026-01-01","title":"Missing","notes":""}),
    );
    reject(
        &mut c,
        json!({"operation":"delete_session","campaign":1,"id":999}),
    );
    apply(&mut c, json!({"operation":"add_campaign","name":"Second"}));
    let second = c.campaigns[1].id;
    reject(
        &mut c,
        json!({"operation":"edit_session","campaign":second,"id":2,"date":"2026-01-01","title":"Wrong campaign","notes":""}),
    );
    assert!(c.campaigns[1].sessions.is_empty());
    reject(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2026-01-01","title":"Invalid control","notes":"\u{0000}"}),
    );
    apply(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2026-01-01","title":"Multiline","notes":"Line one\n\tLine two\r"}),
    );
    let encoded = serde_json::to_value(&c).unwrap();
    let decoded: Campaigns = serde_json::from_value(encoded.clone()).unwrap();
    assert_eq!(decoded, c);
    for (path, value) in [
        ("/campaigns/0/sessions/0/id", json!(1)),
        ("/campaigns/0/sessions/0/date", json!("wrong")),
        ("/campaigns/0/sessions/0/title", json!("")),
        ("/campaigns/0/sessions/0/notes", json!("x".repeat(1201))),
    ] {
        let mut bad = encoded.clone();
        *bad.pointer_mut(path).unwrap() = value;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    let mut bad = encoded.clone();
    bad["campaigns"][0]["sessions"]
        .as_array_mut()
        .unwrap()
        .swap(0, 1);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(
        &mut c,
        json!({"operation":"delete_session","campaign":1,"id":2}),
    );
    assert!(!c.campaigns[0].sessions.iter().any(|s| s.id == 2));
    while c.campaigns[0].sessions.len() < 24 {
        apply(
            &mut c,
            json!({"operation":"add_session","campaign":1,"date":"2026-01-01","title":"Session","notes":""}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2026-01-01","title":"Full","notes":""}),
    );
}

#[test]
fn party_membership_isolated_stable_and_bounded() {
    let mut c = setup();
    assert!(c.campaigns[0].party.is_empty());
    apply(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Mira","character_id":4}),
    );
    apply(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Guide","character_id":null}),
    );
    reject(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Duplicate","character_id":4}),
    );
    reject(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Bad","character_id":0}),
    );
    reject(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"","character_id":5}),
    );
    apply(
        &mut c,
        json!({"operation":"add_campaign","name":"Elsewhere"}),
    );
    let other = c.campaigns[1].id;
    apply(
        &mut c,
        json!({"operation":"add_party_member","campaign":other,"name":"Mira","character_id":4}),
    );
    assert_eq!(c.campaigns[1].party.len(), 1);
    reject(
        &mut c,
        json!({"operation":"remove_party_member","campaign":other,"id":3}),
    );
    apply(
        &mut c,
        json!({"operation":"remove_party_member","campaign":1,"id":3}),
    );
    assert_eq!(c.campaigns[0].party[0].name, "Guide");
    let good = serde_json::to_value(&c).unwrap();
    let mut bad = good.clone();
    bad["campaigns"][0]["party"][0]["id"] = json!(1);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    let mut bad = good.clone();
    bad["campaigns"][0]["party"][0]["name"] = json!("");
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    for _ in 1..10 {
        apply(
            &mut c,
            json!({"operation":"add_party_member","campaign":1,"name":"Guest","character_id":null}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Full","character_id":null}),
    );
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
}

#[test]
fn linked_party_member_remains_after_character_deletion() {
    use wayfarer_rules::{Character, Class};
    let hero = Character::new(
        "Mira".into(),
        Class::Cleric,
        "Human".into(),
        "Sage".into(),
        [10; 6],
    )
    .unwrap();
    let c = Collection::default()
        .apply(CollectionChange::Add { character: hero })
        .unwrap()
        .collection;
    let c = c
        .apply(CollectionChange::Campaign {
            change: Change::AddCampaign {
                name: "Lantern Road".into(),
            },
        })
        .unwrap()
        .collection;
    let add = |character_id| CollectionChange::Campaign {
        change: Change::AddPartyMember {
            campaign: 1,
            name: "Mira".into(),
            character_id: Some(character_id),
        },
    };
    assert!(c.clone().apply(add(99)).is_err());
    let c = c.apply(add(1)).unwrap().collection;
    assert_eq!(c.campaigns.campaigns[0].party[0].character_id, Some(1));
    let c = c
        .apply(CollectionChange::Delete { id: 1 })
        .unwrap()
        .collection;
    assert_eq!(c.campaigns.campaigns[0].party[0].name, "Mira");
    assert!(c.validate().is_ok());
}

#[test]
fn preparation_is_private_by_default_and_tasks_are_atomic() {
    let mut c = setup();
    assert!(c.campaigns[0].prep.is_none());
    apply(
        &mut c,
        json!({"operation":"add_prep_task","campaign":1,"title":"Print map"}),
    );
    let first = c.campaigns[0].prep.as_ref().unwrap().tasks[0].id;
    apply(
        &mut c,
        json!({"operation":"set_prep","campaign":1,"agenda":"Secret: hidden door","brief":"Meet at the bridge"}),
    );
    let p = c.campaigns[0].prep.as_ref().unwrap();
    assert_eq!(p.agenda, "Secret: hidden door");
    assert_eq!(p.brief, "Meet at the bridge");
    assert!(!p.tasks[0].done);
    apply(
        &mut c,
        json!({"operation":"toggle_prep_task","campaign":1,"id":first,"done":true}),
    );
    assert!(c.campaigns[0].prep.as_ref().unwrap().tasks[0].done);
    apply(
        &mut c,
        json!({"operation":"toggle_prep_task","campaign":1,"id":first,"done":false}),
    );
    reject(
        &mut c,
        json!({"operation":"toggle_prep_task","campaign":1,"id":999,"done":true}),
    );
    reject(
        &mut c,
        json!({"operation":"remove_prep_task","campaign":1,"id":999}),
    );
    reject(
        &mut c,
        json!({"operation":"set_prep","campaign":1,"agenda":"x".repeat(8193),"brief":""}),
    );
    reject(
        &mut c,
        json!({"operation":"set_prep","campaign":1,"agenda":"","brief":"x".repeat(8193)}),
    );
    reject(
        &mut c,
        json!({"operation":"set_prep","campaign":1,"agenda":"\u{0000}","brief":""}),
    );
    reject(
        &mut c,
        json!({"operation":"add_prep_task","campaign":1,"title":""}),
    );
    apply(
        &mut c,
        json!({"operation":"add_campaign","name":"Separate"}),
    );
    let other = c.campaigns[1].id;
    assert!(c.campaigns[1].prep.is_none());
    reject(
        &mut c,
        json!({"operation":"toggle_prep_task","campaign":other,"id":first,"done":true}),
    );
    reject(
        &mut c,
        json!({"operation":"remove_prep_task","campaign":other,"id":first}),
    );
    let good = serde_json::to_value(&c).unwrap();
    let mut bad = good.clone();
    bad["campaigns"][0]["prep"]["tasks"][0]["id"] = json!(1);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(
        &mut c,
        json!({"operation":"remove_prep_task","campaign":1,"id":first}),
    );
    assert!(c.campaigns[0].prep.as_ref().unwrap().tasks.is_empty());
    for _ in 0..20 {
        apply(
            &mut c,
            json!({"operation":"add_prep_task","campaign":1,"title":"Task"}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"add_prep_task","campaign":1,"title":"Too many"}),
    );
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
}

#[test]
fn npc_directory_validates_links_and_keeps_stable_identity() {
    let mut c = setup();
    assert!(c.campaigns[0].npcs.is_empty());
    let profile = json!({"name":"Arin","role":"Guide","location":"Lantern Inn","attitude":"friendly","notes":"Knows the road","party_member":null});
    apply(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":null,"profile":profile}),
    );
    let npc = c.campaigns[0].npcs[0].id;
    apply(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Mira","character_id":null}),
    );
    let member = c.campaigns[0].party[0].id;
    let mut updated = profile.clone();
    updated["party_member"] = json!(member);
    updated["attitude"] = json!("hostile");
    apply(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":npc,"profile":updated}),
    );
    assert_eq!(c.campaigns[0].npcs[0].id, npc);
    assert_eq!(
        serde_json::to_value(&c.campaigns[0].npcs[0].profile).unwrap(),
        updated
    );
    let mut bad = updated.clone();
    bad["party_member"] = json!(999);
    reject(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":npc,"profile":bad}),
    );
    for (field, value) in [
        ("name", json!("")),
        ("role", json!("x".repeat(81))),
        ("location", json!("x".repeat(81))),
        ("notes", json!("x".repeat(2049))),
    ] {
        let mut bad = profile.clone();
        bad[field] = value;
        reject(
            &mut c,
            json!({"operation":"set_npc","campaign":1,"id":null,"profile":bad}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":999,"profile":profile}),
    );
    reject(
        &mut c,
        json!({"operation":"delete_npc","campaign":1,"id":999}),
    );
    apply(&mut c, json!({"operation":"add_campaign","name":"Other"}));
    let other = c.campaigns[1].id;
    reject(
        &mut c,
        json!({"operation":"set_npc","campaign":other,"id":null,"profile":updated}),
    );
    assert!(c.campaigns[1].npcs.is_empty());
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["npcs"][0]["id"] = json!(1);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":null,"profile":profile}),
    );
    let unrelated = c.campaigns[0].npcs[1].id;
    apply(
        &mut c,
        json!({"operation":"remove_party_member","campaign":1,"id":member}),
    );
    assert!(c.campaigns[0].npcs[0].profile.party_member.is_none());
    assert_eq!(c.campaigns[0].npcs[1].id, unrelated);
    apply(
        &mut c,
        json!({"operation":"delete_npc","campaign":1,"id":unrelated}),
    );
    apply(
        &mut c,
        json!({"operation":"delete_npc","campaign":1,"id":npc}),
    );
    assert!(c.campaigns[0].npcs.is_empty());
    for _ in 0..50 {
        apply(
            &mut c,
            json!({"operation":"set_npc","campaign":1,"id":null,"profile":profile}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":null,"profile":profile}),
    );
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
}

#[test]
fn locations_and_factions_resolve_links_and_preserve_legacy_npc_location() {
    let mut c = setup();
    assert!(c.campaigns[0].world.is_empty());
    let loc = json!({"kind":"location","name":"Lantern Inn","notes":"Meeting place","related":null,"relationship":""});
    apply(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":loc}),
    );
    let location = c.campaigns[0].world[0].id;
    let faction = json!({"kind":"faction","name":"Keepers","notes":"Local guild","related":location,"relationship":"Meets at the inn"});
    apply(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":faction}),
    );
    let guild = c.campaigns[0].world[1].id;
    let legacy = json!({"name":"Arin","role":"Guide","location":"Old town","attitude":"neutral","notes":"","party_member":null});
    apply(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":null,"profile":legacy}),
    );
    let npc = c.campaigns[0].npcs[0].id;
    let mut profile = legacy.clone();
    profile["location_id"] = json!(location);
    profile["faction_id"] = json!(guild);
    apply(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":npc,"profile":profile}),
    );
    let mut wrong = profile.clone();
    wrong["location_id"] = json!(guild);
    reject(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":npc,"profile":wrong}),
    );
    let mut wrong = profile.clone();
    wrong["faction_id"] = json!(location);
    reject(
        &mut c,
        json!({"operation":"set_npc","campaign":1,"id":npc,"profile":wrong}),
    );
    let mut wrong = loc.clone();
    wrong["related"] = json!(location);
    reject(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":location,"profile":wrong}),
    );
    let mut wrong = loc.clone();
    wrong["related"] = json!(999);
    reject(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":wrong}),
    );
    for (field, value) in [
        ("name", json!("")),
        ("notes", json!("x".repeat(4097))),
        ("relationship", json!("x".repeat(1025))),
    ] {
        let mut wrong = loc.clone();
        wrong[field] = value;
        reject(
            &mut c,
            json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":wrong}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":999,"profile":loc}),
    );
    reject(
        &mut c,
        json!({"operation":"delete_world_entry","campaign":1,"id":999}),
    );
    let mut update = loc.clone();
    update["name"] = json!("Renamed Inn");
    apply(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":location,"profile":update}),
    );
    let mut wrong = loc.clone();
    wrong["kind"] = json!("faction");
    reject(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":location,"profile":wrong}),
    );
    apply(&mut c, json!({"operation":"add_campaign","name":"Other"}));
    let other = c.campaigns[1].id;
    reject(
        &mut c,
        json!({"operation":"set_world_entry","campaign":other,"id":null,"profile":faction}),
    );
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["world"][0]["id"] = json!(1);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":loc}),
    );
    let unrelated = c.campaigns[0].world[2].id;
    apply(
        &mut c,
        json!({"operation":"delete_world_entry","campaign":1,"id":location}),
    );
    assert!(c.campaigns[0].world[0].profile.related.is_none());
    assert_eq!(
        c.campaigns[0].world[0].profile.relationship,
        "Meets at the inn"
    );
    assert!(c.campaigns[0].npcs[0].profile.location_id.is_none());
    assert_eq!(c.campaigns[0].npcs[0].profile.location, "Old town");
    assert_eq!(c.campaigns[0].npcs[0].profile.faction_id, Some(guild));
    apply(
        &mut c,
        json!({"operation":"delete_world_entry","campaign":1,"id":guild}),
    );
    assert!(c.campaigns[0].npcs[0].profile.faction_id.is_none());
    assert_eq!(c.campaigns[0].world[0].id, unrelated);
    apply(
        &mut c,
        json!({"operation":"delete_world_entry","campaign":1,"id":unrelated}),
    );
    for _ in 0..60 {
        apply(
            &mut c,
            json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":loc}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_world_entry","campaign":1,"id":null,"profile":loc}),
    );
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
}

#[test]
fn quest_objectives_status_and_rewards_stay_isolated_and_validated() {
    let mut c = setup();
    assert!(c.campaigns[0].quests.is_empty());
    let q = json!({"name":"Find the key","notes":"Explore the inn","reward":"50 gp, reputation","status":"open"});
    apply(
        &mut c,
        json!({"operation":"set_quest","campaign":1,"id":null,"profile":q}),
    );
    let quest = c.campaigns[0].quests[0].id;
    apply(
        &mut c,
        json!({"operation":"set_objective","campaign":1,"quest":quest,"id":null,"title":"Search the cellar","done":false}),
    );
    let objective = c.campaigns[0].quests[0].objectives[0].id;
    apply(
        &mut c,
        json!({"operation":"set_objective","campaign":1,"quest":quest,"id":objective,"title":"Search the cellar","done":true}),
    );
    assert!(c.campaigns[0].quests[0].objectives[0].done);
    for status in ["completed", "failed", "open"] {
        let mut profile = q.clone();
        profile["status"] = json!(status);
        apply(
            &mut c,
            json!({"operation":"set_quest","campaign":1,"id":quest,"profile":profile}),
        );
    }
    assert_eq!(c.campaigns[0].quests[0].profile.reward, "50 gp, reputation");
    assert!(c.campaigns[0].quests[0].objectives[0].done);
    for (field, value) in [
        ("name", json!("")),
        ("notes", json!("x".repeat(4097))),
        ("reward", json!("x".repeat(1025))),
    ] {
        let mut bad = q.clone();
        bad[field] = value;
        reject(
            &mut c,
            json!({"operation":"set_quest","campaign":1,"id":null,"profile":bad}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_quest","campaign":1,"id":999,"profile":q}),
    );
    reject(
        &mut c,
        json!({"operation":"delete_quest","campaign":1,"id":999}),
    );
    reject(
        &mut c,
        json!({"operation":"set_objective","campaign":1,"quest":999,"id":null,"title":"Unknown","done":false}),
    );
    reject(
        &mut c,
        json!({"operation":"set_objective","campaign":1,"quest":quest,"id":999,"title":"Unknown","done":true}),
    );
    reject(
        &mut c,
        json!({"operation":"set_objective","campaign":1,"quest":quest,"id":null,"title":"","done":false}),
    );
    reject(
        &mut c,
        json!({"operation":"delete_objective","campaign":1,"quest":quest,"id":999}),
    );
    apply(&mut c, json!({"operation":"add_campaign","name":"Other"}));
    let other = c.campaigns[1].id;
    reject(
        &mut c,
        json!({"operation":"set_quest","campaign":other,"id":quest,"profile":q}),
    );
    assert!(c.campaigns[1].quests.is_empty());
    let good = serde_json::to_value(&c).unwrap();
    let mut bad = good.clone();
    bad["campaigns"][0]["quests"][0]["id"] = json!(1);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    let mut bad = good.clone();
    bad["campaigns"][0]["quests"][0]["objectives"][0]["id"] = json!(quest);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(
        &mut c,
        json!({"operation":"delete_objective","campaign":1,"quest":quest,"id":objective}),
    );
    assert!(c.campaigns[0].quests[0].objectives.is_empty());
    for _ in 0..20 {
        apply(
            &mut c,
            json!({"operation":"set_objective","campaign":1,"quest":quest,"id":null,"title":"Step","done":false}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_objective","campaign":1,"quest":quest,"id":null,"title":"Full","done":false}),
    );
    apply(
        &mut c,
        json!({"operation":"delete_quest","campaign":1,"id":quest}),
    );
    for _ in 0..40 {
        apply(
            &mut c,
            json!({"operation":"set_quest","campaign":1,"id":null,"profile":q}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_quest","campaign":1,"id":null,"profile":q}),
    );
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
}

#[test]
fn timeline_events_follow_session_and_clear_deleted_links() {
    let mut c = setup();
    apply(
        &mut c,
        json!({"operation":"add_session","campaign":1,"date":"2026-12-29","title":"Bridge session","notes":"Recap"}),
    );
    let session = c.campaigns[0].sessions[0].id;
    apply(
        &mut c,
        json!({"operation":"set_quest","campaign":1,"id":null,"profile":{"name":"Key","notes":"","reward":"","status":"open"}}),
    );
    let quest = c.campaigns[0].quests[0].id;
    let event = json!({"title":"Found the key","world_time":"Day 12, dusk","notes":"The guide helps","quest":quest,"encounter":2});
    apply(
        &mut c,
        json!({"operation":"set_event","campaign":1,"session":session,"id":null,"profile":event}),
    );
    let id = c.campaigns[0].sessions[0].events[0].id;
    let mut new = event.clone();
    new["title"] = json!("Opened the bridge");
    apply(
        &mut c,
        json!({"operation":"set_event","campaign":1,"session":session,"id":id,"profile":new}),
    );
    assert_eq!(c.campaigns[0].sessions[0].events[0].id, id);
    apply(
        &mut c,
        json!({"operation":"edit_session","campaign":1,"id":session,"date":"2026-12-30","title":"Edited recap","notes":""}),
    );
    assert_eq!(
        c.campaigns[0].sessions[0].events[0].profile.title,
        "Opened the bridge"
    );
    for (field, value) in [
        ("title", json!("")),
        ("world_time", json!("")),
        ("notes", json!("x".repeat(2049))),
        ("quest", json!(999)),
        ("encounter", json!(999)),
    ] {
        let mut bad = event.clone();
        bad[field] = value;
        reject(
            &mut c,
            json!({"operation":"set_event","campaign":1,"session":session,"id":null,"profile":bad}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_event","campaign":1,"session":999,"id":null,"profile":event}),
    );
    reject(
        &mut c,
        json!({"operation":"set_event","campaign":1,"session":session,"id":999,"profile":event}),
    );
    reject(
        &mut c,
        json!({"operation":"delete_event","campaign":1,"session":session,"id":999}),
    );
    let unlinked =
        json!({"title":"Rest","world_time":"Day 13,dawn","notes":"","quest":null,"encounter":null});
    apply(
        &mut c,
        json!({"operation":"set_event","campaign":1,"session":session,"id":null,"profile":unlinked}),
    );
    let unlinked_id = c.campaigns[0].sessions[0].events[1].id;
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["sessions"][0]["events"][0]["id"] = json!(session);
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(
        &mut c,
        json!({"operation":"delete_quest","campaign":1,"id":quest}),
    );
    assert!(c.campaigns[0].sessions[0].events[0].profile.quest.is_none());
    assert_eq!(
        c.campaigns[0].sessions[0].events[0].profile.encounter,
        Some(2)
    );
    apply(
        &mut c,
        json!({"operation":"delete_encounter","campaign":1,"id":2}),
    );
    assert!(
        c.campaigns[0].sessions[0].events[0]
            .profile
            .encounter
            .is_none()
    );
    assert_eq!(c.campaigns[0].sessions[0].events[1].id, unlinked_id);
    apply(
        &mut c,
        json!({"operation":"delete_event","campaign":1,"session":session,"id":id}),
    );
    assert_eq!(c.campaigns[0].sessions[0].events[0].id, unlinked_id);
    for _ in 1..20 {
        apply(
            &mut c,
            json!({"operation":"set_event","campaign":1,"session":session,"id":null,"profile":unlinked}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"set_event","campaign":1,"session":session,"id":null,"profile":unlinked}),
    );
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
}

#[test]
fn reusable_encounter_templates_never_change_original_fight() {
    let mut c = setup();
    apply(&mut c, participant("A", 10));
    apply(&mut c, participant("B", 10));
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":-5}),
    );
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    let original = c.campaigns[0].encounters[0].clone();
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Bridge template"}),
    );
    let template = c.campaigns[0].templates[0].clone();
    assert_eq!(c.campaigns[0].encounters[0], original);
    assert_eq!((template.round, template.turn), (1, None));
    assert!(template.participants.iter().all(|p| p.hp == p.max_hp));
    assert_ne!(template.participants[0].id, original.participants[0].id);
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":template.id,"from_template":true,"to_template":false,"name":"Bridge copy"}),
    );
    let copy = c.campaigns[0].encounters[1].clone();
    assert_ne!(copy.id, template.id);
    assert_ne!(copy.participants[0].id, template.participants[0].id);
    assert_eq!(copy.participants[0].name, "A");
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":false,"name":"Direct copy"}),
    );
    assert_eq!(c.campaigns[0].encounters.len(), 3);
    assert_eq!(c.campaigns[0].encounters[0], original);
    apply(
        &mut c,
        json!({"operation":"reset_encounter","campaign":1,"encounter":2}),
    );
    let reset = &c.campaigns[0].encounters[0];
    assert_eq!(reset.id, original.id);
    assert_eq!((reset.round, reset.turn), (1, None));
    assert!(reset.participants.iter().all(|p| p.hp == p.max_hp));
    assert_eq!(reset.participants[0].id, original.participants[0].id);
    assert_eq!(c.campaigns[0].templates[0], template);
    for change in [
        json!({"operation":"copy_encounter","campaign":1,"source":999,"from_template":false,"to_template":false,"name":"Missing"}),
        json!({"operation":"copy_encounter","campaign":1,"source":999,"from_template":true,"to_template":false,"name":"Missing"}),
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":""}),
        json!({"operation":"delete_template","campaign":1,"id":999}),
        json!({"operation":"reset_encounter","campaign":1,"encounter":999}),
    ] {
        reject(&mut c, change);
    }
    let good = serde_json::to_value(&c).unwrap();
    for (path, value) in [
        ("/campaigns/0/templates/0/round", json!(2)),
        (
            "/campaigns/0/templates/0/turn",
            json!(template.participants[0].id),
        ),
        ("/campaigns/0/templates/0/participants/0/hp", json!(1)),
        ("/campaigns/0/templates/0/id", json!(2)),
    ] {
        let mut bad = good.clone();
        *bad.pointer_mut(path).unwrap() = value;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    apply(
        &mut c,
        json!({"operation":"delete_template","campaign":1,"id":template.id}),
    );
    assert_eq!(c.campaigns[0].encounters[1], copy);
    for _ in 0..12 {
        apply(
            &mut c,
            json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Template"}),
        );
    }
    reject(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Full"}),
    );
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
}

#[test]
fn encounter_budget_uses_2024_per_character_xp_without_multipliers() {
    use wayfarer_rules::execute_json;
    let request = |levels: Value, xp: Value| -> Value {
        serde_json::from_slice(&execute_json(
            &serde_json::to_vec(&json!({"action":"encounter_budget","levels":levels,"xp":xp}))
                .unwrap(),
        ))
        .unwrap()
    };
    let table = [
        [50, 75, 100],
        [100, 150, 200],
        [150, 225, 400],
        [250, 375, 500],
        [500, 750, 1100],
        [600, 1000, 1400],
        [750, 1300, 1700],
        [1000, 1700, 2100],
        [1300, 2000, 2600],
        [1600, 2300, 3100],
        [1900, 2900, 4100],
        [2200, 3700, 4700],
        [2600, 4200, 5400],
        [2900, 4900, 6200],
        [3300, 5400, 7800],
        [3800, 6100, 9800],
        [4500, 7200, 11700],
        [5000, 8700, 14200],
        [5500, 10700, 17200],
        [6400, 13200, 22000],
    ];
    for (i, expected) in table.iter().enumerate() {
        let r = request(json!([i + 1]), json!([]));
        assert_eq!(r["budget"]["targets"], json!(expected));
    }
    for (xp, band) in [
        (150, "Within low budget"),
        (200, "Within low budget"),
        (201, "Within moderate budget"),
        (300, "Within moderate budget"),
        (301, "Within high budget"),
        (400, "Within high budget"),
        (401, "Above high budget"),
    ] {
        let r = request(json!([1, 1, 1, 1]), json!([xp - 100, 50, 50, 0]));
        assert_eq!(
            r,
            json!({"kind":"encounter_budget","budget":{"targets":[200,300,400],"known_xp":xp,"unknown":0,"band":band}})
        );
    }
    assert_eq!(
        request(json!([3, 3, 3, 3, 3]), json!([1125]))["budget"]["targets"],
        json!([750, 1125, 2000])
    );
    let r = request(json!([1, 3, 20]), json!([50, null, 0]));
    assert_eq!(
        r["budget"],
        json!({"targets":[6600,13500,22500],"known_xp":50,"unknown":1,"band":null})
    );
    for (levels, xp) in [
        (json!([]), json!([])),
        (json!(vec![1; 11]), json!([])),
        (json!([0]), json!([])),
        (json!([21]), json!([])),
        (json!([1]), json!(vec![0; 31])),
        (json!([1]), json!([1000001])),
    ] {
        assert_eq!(request(levels, xp)["kind"], "error");
    }
    assert_eq!(
        request(json!(vec![20; 10]), json!(vec![1000000; 30]))["budget"]["known_xp"],
        30000000
    );
}

#[test]
fn participant_xp_is_optional_validated_and_copied() {
    let mut c = setup();
    apply(&mut c, participant("Legacy", 10));
    assert_eq!(c.campaigns[0].encounters[0].participants[0].xp, None);
    assert!(
        serde_json::to_value(&c)
            .unwrap()
            .pointer("/campaigns/0/encounters/0/participants/0/xp")
            .is_none()
    );
    let mut invalid = participant("Bad", 9);
    invalid["xp"] = json!(1000001);
    reject(&mut c, invalid);
    let mut creature = participant("Threat", 9);
    creature["xp"] = json!(50);
    apply(&mut c, creature);
    let set = |id, xp| json!({"operation":"set_xp","campaign":1,"encounter":2,"id":id,"xp":xp});
    reject(&mut c, set(999, json!(0)));
    reject(&mut c, set(3, json!(1000001)));
    apply(&mut c, set(3, json!(0)));
    apply(&mut c, set(4, json!(200)));
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Snapshot"}),
    );
    let template = &c.campaigns[0].templates[0];
    assert_eq!(
        template
            .participants
            .iter()
            .map(|p| p.xp)
            .collect::<Vec<_>>(),
        vec![Some(0), Some(200)]
    );
    let id = template.id;
    apply(&mut c, set(4, Value::Null));
    assert_eq!(c.campaigns[0].encounters[0].participants[1].xp, None);
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":id,"from_template":true,"to_template":false,"name":"Rematch"}),
    );
    assert_eq!(c.campaigns[0].encounters[1].participants[1].xp, Some(200));
    let encoded = serde_json::to_string(&c).unwrap();
    assert_eq!(serde_json::from_str::<Campaigns>(&encoded).unwrap(), c);
    let mut corrupted = serde_json::to_value(&c).unwrap();
    corrupted["campaigns"][0]["templates"][0]["participants"][0]["xp"] = json!(1000001);
    assert!(
        serde_json::from_value::<Campaigns>(corrupted)
            .unwrap()
            .validate()
            .is_err()
    );
}

#[test]
fn previous_turn_respects_ties_and_round_boundaries() {
    let mut c = setup();
    let previous = json!({"operation":"previous","campaign":1,"encounter":2});
    let next = json!({"operation":"next","campaign":1,"encounter":2});
    let start = json!({"operation":"start","campaign":1,"encounter":2});
    let state = |c: &Campaigns| {
        let encounter = &c.campaigns[0].encounters[0];
        (encounter.round, encounter.turn)
    };
    reject(&mut c, previous.clone());
    apply(&mut c, participant("First tie", 10));
    apply(&mut c, participant("Second tie", 10));
    apply(&mut c, participant("Fast", 20));
    apply(&mut c, start);
    assert_eq!(state(&c), (1, Some(5)));
    reject(&mut c, previous.clone());
    apply(&mut c, next.clone());
    assert_eq!(state(&c), (1, Some(3)));
    apply(&mut c, next.clone());
    assert_eq!(state(&c), (1, Some(4)));
    apply(&mut c, next.clone());
    assert_eq!(state(&c), (2, Some(5)));
    for wanted in [(1, Some(4)), (1, Some(3)), (1, Some(5))] {
        apply(&mut c, previous.clone());
        assert_eq!(state(&c), wanted);
    }
    reject(&mut c, previous.clone());
    for id in [3, 4] {
        apply(
            &mut c,
            json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":id}),
        );
    }
    apply(&mut c, next);
    assert_eq!(state(&c), (2, Some(5)));
    apply(&mut c, previous);
    assert_eq!(state(&c), (1, Some(5)));
}

#[test]
fn undo_last_combat_edit_is_durable_isolated_and_exact() {
    let mut c = setup();
    let undo = json!({"operation":"undo_combat_edit","campaign":1,"encounter":2});
    reject(&mut c, undo.clone());
    apply(&mut c, participant("First", 10));
    apply(&mut c, participant("Second", 9));
    let hp =
        |id, delta| json!({"operation":"health","campaign":1,"encounter":2,"id":id,"delta":delta});
    let initiative = |id, value| json!({"operation":"initiative","campaign":1,"encounter":2,"id":id,"initiative":value});
    let e = |c: &Campaigns| c.campaigns[0].encounters[0].clone();
    let no_undo = serde_json::to_value(&c).unwrap();
    assert!(
        no_undo
            .pointer("/campaigns/0/encounters/0/undo_edit")
            .is_none()
    );
    apply(&mut c, hp(3, -999));
    let damaged = e(&c);
    assert_eq!(damaged.participants[0].hp, 0);
    assert_eq!(damaged.undo_edit.as_ref().unwrap().hp, 8);
    apply(&mut c, hp(3, -1));
    assert_eq!(e(&c), damaged);
    for edit in [
        json!({"id":0,"hp":8,"initiative":10}),
        json!({"id":3,"hp":11,"initiative":10}),
        json!({"id":3,"hp":8,"initiative":101}),
    ] {
        let mut bad = serde_json::to_value(&c).unwrap();
        bad["campaigns"][0]["encounters"][0]["undo_edit"] = edit;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    apply(
        &mut c,
        json!({"operation":"edit_campaign","id":1,"name":"Changed","notes":"Keep this"}),
    );
    apply(
        &mut c,
        json!({"operation":"add_encounter","campaign":1,"name":"Other"}),
    );
    let other = c.campaigns[0].encounters[1].clone();
    reject(
        &mut c,
        json!({"operation":"undo_combat_edit","campaign":1,"encounter":other.id}),
    );
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"set_xp","campaign":1,"encounter":2,"id":3,"xp":50}),
    );
    c = serde_json::from_str(&serde_json::to_string(&c).unwrap()).unwrap();
    apply(&mut c, undo.clone());
    assert_eq!(e(&c).participants[0].hp, 8);
    assert_eq!(e(&c).participants[0].xp, Some(50));
    assert_eq!(e(&c).turn, Some(4));
    assert_eq!(c.campaigns[0].notes, "Keep this");
    assert_eq!(c.campaigns[0].encounters[1], other);
    reject(&mut c, undo.clone());
    apply(&mut c, hp(3, 2));
    apply(&mut c, initiative(4, 30));
    apply(&mut c, initiative(4, 30));
    assert_eq!(e(&c).participants[0].id, 4);
    apply(&mut c, undo.clone());
    assert_eq!(e(&c).participants[0].id, 3);
    assert_eq!(e(&c).participants[0].hp, 10);
    assert_eq!(e(&c).participants[1].initiative, 9);
    assert_eq!(e(&c).turn, Some(4));
    reject(&mut c, undo.clone());
    apply(&mut c, hp(3, -5));
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    );
    assert!(c.campaigns[0].templates[0].undo_edit.is_none());
    let mut bad = serde_json::to_value(&c).unwrap();
    let p_id = c.campaigns[0].templates[0].participants[0].id;
    bad["campaigns"][0]["templates"][0]["undo_edit"] = json!({"id":p_id,"hp":8,"initiative":10});
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(&mut c, participant("Third", 0));
    reject(&mut c, undo.clone());
    apply(&mut c, hp(3, 1));
    apply(
        &mut c,
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":4}),
    );
    reject(&mut c, undo.clone());
    apply(&mut c, hp(3, -1));
    apply(
        &mut c,
        json!({"operation":"reset_encounter","campaign":1,"encounter":2}),
    );
    reject(&mut c, undo);
}

#[test]
fn monster_identity_and_resources_are_bounded_and_independent() {
    let mut c = setup();
    let mut monster = participant("Bridge zombie", 10);
    monster["creature"] = json!("Zombie");
    let mut bad = monster.clone();
    bad["creature"] = json!("Not a published creature");
    reject(&mut c, bad);
    apply(&mut c, monster.clone());
    apply(&mut c, monster);
    assert_eq!(
        c.campaigns[0].encounters[0].participants[0]
            .creature
            .as_deref(),
        Some("Zombie")
    );
    let resource = |id, name: &str, remaining| json!({"operation":"set_resource","campaign":1,"encounter":2,"id":id,"name":name,"remaining":remaining});
    reject(&mut c, resource(999, "Recharge", json!(0)));
    reject(&mut c, resource(3, "Recharge", json!(21)));
    reject(&mut c, resource(3, "", json!(1)));
    apply(&mut c, resource(3, "Recharge", json!(0)));
    apply(&mut c, resource(4, "Recharge", json!(1)));
    apply(&mut c, resource(3, "Recharge", json!(1)));
    apply(&mut c, resource(3, "Recharge", json!(0)));
    let e = &c.campaigns[0].encounters[0];
    assert_eq!(e.participants[0].resources[0].1, 0);
    assert_eq!(e.participants[1].resources[0].1, 1);
    let mut duplicate = serde_json::to_value(&c).unwrap();
    duplicate["campaigns"][0]["encounters"][0]["participants"][0]["resources"] =
        json!([["Recharge", 1], ["Recharge", 0]]);
    assert!(
        serde_json::from_value::<Campaigns>(duplicate)
            .unwrap()
            .validate()
            .is_err()
    );
    let serialized = serde_json::to_string(&c).unwrap();
    c = serde_json::from_str(&serialized).unwrap();
    c.validate().unwrap();
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    );
    let t = &c.campaigns[0].templates[0];
    assert!(t.participants.iter().all(|p| p.resources.is_empty()));
    assert_eq!(t.participants[0].creature.as_deref(), Some("Zombie"));
    let mut malformed = serde_json::to_value(&c).unwrap();
    malformed["campaigns"][0]["templates"][0]["participants"][0]["resources"] =
        json!([["Recharge", 0]]);
    assert!(
        serde_json::from_value::<Campaigns>(malformed)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(&mut c, resource(3, "Recharge", Value::Null));
    let e = &c.campaigns[0].encounters[0];
    assert!(e.participants[0].resources.is_empty());
    for i in 0..12 {
        apply(&mut c, resource(3, &format!("Resource {i}"), json!(1)));
    }
    reject(&mut c, resource(3, "Overflow", json!(1)));
    apply(
        &mut c,
        json!({"operation":"reset_encounter","campaign":1,"encounter":2}),
    );
    assert!(
        c.campaigns[0].encounters[0]
            .participants
            .iter()
            .all(|p| p.resources.is_empty())
    );
}

#[test]
fn combat_conditions_and_concentration_are_isolated_and_counted_explicitly() {
    let mut c = setup();
    apply(&mut c, participant("A", 10));
    apply(&mut c, participant("B", 9));
    let baseline = serde_json::to_value(&c).unwrap();
    assert!(
        baseline
            .pointer("/campaigns/0/encounters/0/participants/0/conditions")
            .is_none()
    );
    assert!(
        baseline
            .pointer("/campaigns/0/encounters/0/participants/0/concentration")
            .is_none()
    );
    let condition = |id, kind: &str, rounds| json!({"operation":"set_condition","campaign":1,"encounter":2,"id":id,"condition":kind,"rounds":rounds});
    let count = |id| json!({"operation":"tick_conditions","campaign":1,"encounter":2,"id":id});
    let concentration = |id, name| json!({"operation":"set_concentration","campaign":1,"encounter":2,"id":id,"concentration":name});
    reject(&mut c, condition(999, "prone", json!(1)));
    reject(&mut c, condition(3, "prone", json!(100)));
    reject(&mut c, count(999));
    reject(&mut c, concentration(999, json!("Web")));
    reject(&mut c, concentration(3, json!(" ")));
    reject(&mut c, concentration(3, json!("x".repeat(101))));
    apply(&mut c, condition(3, "prone", json!(0)));
    apply(&mut c, condition(3, "poisoned", json!(2)));
    apply(&mut c, condition(3, "stunned", json!(1)));
    apply(&mut c, condition(3, "poisoned", json!(3)));
    apply(&mut c, condition(4, "poisoned", json!(2)));
    apply(&mut c, concentration(3, json!("Web")));
    apply(&mut c, concentration(4, json!("Bless")));
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":-4}),
    );
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"previous","campaign":1,"encounter":2}),
    );
    use wayfarer_rules::combat::Condition::*;
    let e = |c: &Campaigns| c.campaigns[0].encounters[0].clone();
    assert_eq!(
        e(&c).participants[0].conditions,
        vec![(Prone, 0), (Stunned, 1), (Poisoned, 3)]
    );
    let encoded = serde_json::to_string(&c).unwrap();
    c = serde_json::from_str(&encoded).unwrap();
    c.validate().unwrap();
    apply(&mut c, count(3));
    assert_eq!(
        e(&c).participants[0].conditions,
        vec![(Prone, 0), (Poisoned, 2)]
    );
    assert_eq!(e(&c).participants[1].conditions, vec![(Poisoned, 2)]);
    apply(
        &mut c,
        json!({"operation":"undo_combat_edit","campaign":1,"encounter":2}),
    );
    assert_eq!(e(&c).participants[0].hp, 8);
    assert_eq!(
        e(&c).participants[0].conditions,
        vec![(Prone, 0), (Poisoned, 2)]
    );
    assert_eq!(e(&c).participants[0].concentration.as_deref(), Some("Web"));
    for (field, value) in [
        ("conditions", json!([["prone", 0], ["prone", 1]])),
        ("conditions", json!([["prone", 100]])),
        ("conditions", json!(vec![json!(["prone", 0]); 15])),
        ("concentration", json!("")),
    ] {
        let mut bad = serde_json::to_value(&c).unwrap();
        bad["campaigns"][0]["encounters"][0]["participants"][0][field] = value;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    apply(&mut c, condition(3, "prone", Value::Null));
    apply(&mut c, concentration(3, json!("Hold Person")));
    assert_eq!(
        e(&c).participants[0].concentration.as_deref(),
        Some("Hold Person")
    );
    apply(&mut c, concentration(3, Value::Null));
    assert!(e(&c).participants[0].concentration.is_none());
    apply(&mut c, count(3));
    assert_eq!(e(&c).participants[0].conditions, vec![(Poisoned, 1)]);
    apply(&mut c, count(3));
    assert!(e(&c).participants[0].conditions.is_empty());
    apply(&mut c, condition(3, "prone", json!(0)));
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    );
    let template = &c.campaigns[0].templates[0];
    assert!(
        template
            .participants
            .iter()
            .all(|p| p.conditions.is_empty() && p.concentration.is_none())
    );
    for (field, value) in [
        ("conditions", json!([["prone", 0]])),
        ("concentration", json!("Bless")),
    ] {
        let mut bad = serde_json::to_value(&c).unwrap();
        bad["campaigns"][0]["templates"][0]["participants"][0][field] = value;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    apply(
        &mut c,
        json!({"operation":"reset_encounter","campaign":1,"encounter":2}),
    );
    assert!(
        e(&c)
            .participants
            .iter()
            .all(|p| p.conditions.is_empty() && p.concentration.is_none())
    );
}

#[test]
fn encounter_vitality_shared_rules_and_manual_monster_override() {
    let mut c = setup();
    let mut pc = participant("Adventurer", 10);
    pc["source"] = json!("Character snapshot");
    apply(&mut c, pc);
    apply(&mut c, participant("Monster", 9));
    let vitality = |id, change| json!({"operation":"vitality","campaign":1,"encounter":2,"id":id,"change":change});
    let damage = |id, amount, critical| {
        vitality(
            id,
            json!({"operation":"damage","amount":amount,"critical":critical}),
        )
    };
    let heal = |id, amount| vitality(id, json!({"operation":"heal","amount":amount}));
    let temp = |id, amount| vitality(id, json!({"operation":"temporary_hp","amount":amount}));
    let save = |id, roll| vitality(id, json!({"operation":"death_save","roll":roll}));
    let stabilize = |id| vitality(id, json!({"operation":"stabilize"}));
    let manual = |id, hp, life| {
        vitality(
            id,
            json!({"operation":"override_health","hp":hp,"life":life}),
        )
    };
    let mode = |id, enabled| {
        vitality(
            id,
            json!({"operation":"track_death_saves","enabled":enabled}),
        )
    };
    let undo = json!({"operation":"undo_combat_edit","campaign":1,"encounter":2});
    let e = |c: &Campaigns| c.campaigns[0].encounters[0].clone();
    assert!(e(&c).participants[0].tracks_death_saves());
    assert!(!e(&c).participants[1].tracks_death_saves());
    reject(&mut c, damage(999, 1, false));
    reject(&mut c, damage(3, 10001, false));
    reject(&mut c, heal(3, 10001));
    reject(&mut c, temp(3, 10001));
    reject(&mut c, save(3, 10));
    reject(&mut c, stabilize(3));
    reject(&mut c, manual(3, 11, "active"));
    reject(&mut c, manual(3, 0, "active"));
    reject(&mut c, manual(3, 1, "dead"));
    apply(&mut c, temp(3, 4));
    apply(&mut c, damage(3, 2, false));
    assert_eq!(e(&c).participants[0].hp, 8);
    assert_eq!(e(&c).participants[0].vitality.temporary_hp, 2);
    apply(&mut c, damage(3, 4, false));
    assert_eq!(e(&c).participants[0].hp, 6);
    assert_eq!(e(&c).participants[0].vitality.temporary_hp, 0);
    apply(&mut c, undo.clone());
    assert_eq!(e(&c).participants[0].hp, 8);
    assert_eq!(e(&c).participants[0].vitality.temporary_hp, 2);
    apply(&mut c, damage(3, 10, false));
    assert_eq!(e(&c).participants[0].hp, 0);
    reject(&mut c, save(3, 0));
    reject(&mut c, save(3, 21));
    apply(&mut c, save(3, 10));
    apply(&mut c, save(3, 9));
    apply(&mut c, heal(3, 0));
    assert_eq!(e(&c).participants[0].vitality.failures, 1);
    apply(&mut c, damage(3, 1, true));
    assert!(e(&c).participants[0].vitality.dead);
    reject(&mut c, heal(3, 1));
    reject(&mut c, damage(3, 1, false));
    reject(&mut c, save(3, 20));
    apply(&mut c, undo.clone());
    assert_eq!(e(&c).participants[0].vitality.successes, 1);
    assert_eq!(e(&c).participants[0].vitality.failures, 1);
    apply(&mut c, save(3, 10));
    apply(&mut c, save(3, 19));
    assert!(e(&c).participants[0].vitality.stable);
    reject(&mut c, save(3, 20));
    apply(&mut c, heal(3, 2));
    assert_eq!(e(&c).participants[0].hp, 2);
    assert!(!e(&c).participants[0].vitality.stable);
    apply(&mut c, damage(3, 12, false));
    assert!(e(&c).participants[0].vitality.dead);
    apply(&mut c, manual(3, 0, "unstable"));
    apply(&mut c, save(3, 20));
    assert_eq!(e(&c).participants[0].hp, 1);
    apply(&mut c, manual(3, 0, "stable"));
    assert!(e(&c).participants[0].vitality.stable);
    apply(&mut c, manual(3, 1, "active"));
    assert_eq!(e(&c).participants[0].hp, 1);
    apply(&mut c, damage(4, 999, false));
    assert_eq!(e(&c).participants[1].hp, 0);
    assert!(!e(&c).participants[1].vitality.dead);
    apply(&mut c, damage(4, 1, true));
    assert_eq!(e(&c).participants[1].vitality.failures, 0);
    reject(&mut c, save(4, 20));
    reject(&mut c, stabilize(4));
    apply(&mut c, mode(4, true));
    apply(&mut c, save(4, 1));
    assert_eq!(e(&c).participants[1].vitality.failures, 2);
    apply(&mut c, mode(4, false));
    assert_eq!(e(&c).participants[1].vitality.failures, 0);
    apply(&mut c, undo.clone());
    assert!(e(&c).participants[1].tracks_death_saves());
    assert_eq!(e(&c).participants[1].vitality.failures, 2);
    apply(&mut c, stabilize(4));
    assert!(e(&c).participants[1].vitality.stable);
    apply(&mut c, manual(4, 0, "dead"));
    assert!(e(&c).participants[1].vitality.dead);
    apply(&mut c, mode(4, false));
    assert!(e(&c).participants[1].vitality.dead);
    apply(&mut c, manual(4, 3, "active"));
    assert!(!e(&c).participants[1].vitality.dead);
    apply(&mut c, temp(4, 5));
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":4,"delta":-1}),
    );
    assert_eq!(e(&c).participants[1].hp, 2);
    assert_eq!(e(&c).participants[1].vitality.temporary_hp, 5);
    apply(&mut c, manual(3, 0, "dead"));
    let serialized = serde_json::to_string(&c).unwrap();
    c = serde_json::from_str(&serialized).unwrap();
    c.validate().unwrap();
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    );
    for p in &c.campaigns[0].templates[0].participants {
        assert_eq!(p.vitality, Default::default());
        assert_eq!(p.hp, p.max_hp);
    }
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["templates"][0]["participants"][0]["vitality"] = json!({"temporary_hp":1});
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["encounters"][0]["participants"][1]["vitality"] =
        json!({"dead":true,"failures":3});
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    for vital in [
        json!({"successes":3}),
        json!({"failures":4}),
        json!({"stable":true,"successes":1}),
        json!({"dead":true,"failures":3,"successes":1}),
    ] {
        let mut bad = serde_json::to_value(&c).unwrap();
        bad["campaigns"][0]["encounters"][0]["participants"][0]["vitality"] = vital;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["encounters"][0]["undo_edit"]["vitality"] = json!({"temporary_hp":10001});
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(
        &mut c,
        json!({"operation":"reset_encounter","campaign":1,"encounter":2}),
    );
    assert!(
        e(&c)
            .participants
            .iter()
            .all(|p| p.vitality == Default::default() && p.hp == p.max_hp)
    );
}

#[test]
fn encounter_history_redo_and_completion_are_durable_and_bounded() {
    let mut c = setup();
    let timestamp = 1798609200000;
    let timed = |c: &mut Campaigns, value: Value, timestamp| {
        c.apply_at(
            serde_json::from_value::<Change>(value).unwrap(),
            Some(timestamp),
        )
        .unwrap()
    };
    let e = |c: &Campaigns| c.campaigns[0].encounters[0].clone();
    assert!(e(&c).history.is_empty());
    assert!(e(&c).completion.is_none());
    let change = |operation: &str| json!({"operation":operation,"campaign":1,"encounter":2});
    let mut invalid = participant("A", 10);
    let before = c.clone();
    assert!(
        c.apply_at(
            serde_json::from_value(invalid.clone()).unwrap(),
            Some(253402300800000)
        )
        .is_err()
    );
    assert_eq!(c, before);
    timed(&mut c, invalid.clone(), timestamp);
    assert_eq!(e(&c).history[0].timestamp_ms, Some(timestamp));
    assert!(e(&c).history[0].text.contains("A"));
    invalid["name"] = json!("B");
    apply(&mut c, invalid);
    assert_eq!(e(&c).history[1].timestamp_ms, None);
    timed(&mut c, change("start"), timestamp + 1);
    timed(&mut c, change("next"), timestamp + 2);
    assert!(e(&c).history.last().unwrap().text.contains("B"));
    let hp = |delta| json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":delta});
    timed(&mut c, hp(-3), timestamp + 3);
    let damaged = e(&c);
    assert_eq!(damaged.participants[0].hp, 5);
    apply(&mut c, hp(0));
    assert_eq!(e(&c), damaged);
    apply(&mut c, change("undo_combat_edit"));
    assert_eq!(e(&c).participants[0].hp, 8);
    assert!(e(&c).redo_edit.is_some());
    reject(&mut c, change("undo_combat_edit"));
    timed(&mut c, change("redo_combat_edit"), timestamp + 4);
    assert_eq!(e(&c).participants[0].hp, 5);
    reject(&mut c, change("redo_combat_edit"));
    apply(&mut c, change("undo_combat_edit"));
    apply(&mut c, hp(-2));
    assert!(e(&c).redo_edit.is_none());
    reject(&mut c, change("redo_combat_edit"));
    for action in [
        json!({"operation":"set_xp","campaign":1,"encounter":2,"id":3,"xp":100}),
        json!({"operation":"set_resource","campaign":1,"encounter":2,"id":3,"name":"Charge","remaining":1}),
        json!({"operation":"set_condition","campaign":1,"encounter":2,"id":3,"condition":"prone","rounds":2}),
        json!({"operation":"tick_conditions","campaign":1,"encounter":2,"id":3}),
        json!({"operation":"set_concentration","campaign":1,"encounter":2,"id":3,"concentration":"Web"}),
        json!({"operation":"initiative","campaign":1,"encounter":2,"id":3,"initiative":12}),
        json!({"operation":"vitality","campaign":1,"encounter":2,"id":3,"change":{"operation":"temporary_hp","amount":2}}),
        json!({"operation":"previous","campaign":1,"encounter":2}),
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":4}),
    ] {
        let len = e(&c).history.len();
        apply(&mut c, action);
        assert_eq!(e(&c).history.len(), len + 1);
    }
    reject(&mut c, change("reopen_encounter"));
    let finish = json!({"operation":"finish_encounter","campaign":1,"encounter":2,"notes":"Won after negotiation"});
    let mut bad = finish.clone();
    bad["notes"] = json!("");
    reject(&mut c, bad);
    timed(&mut c, finish.clone(), timestamp + 50);
    let finished = e(&c);
    assert_eq!(
        finished.completion.as_ref().unwrap().notes,
        "Won after negotiation"
    );
    assert_eq!(
        finished.completion.as_ref().unwrap().timestamp_ms,
        Some(timestamp + 50)
    );
    assert_eq!(
        finished.history.last().unwrap().text,
        "Finished: Won after negotiation"
    );
    reject(&mut c, finish);
    reject(&mut c, hp(-1));
    reject(&mut c, change("next"));
    c = serde_json::from_str(&serde_json::to_string(&c).unwrap()).unwrap();
    c.validate().unwrap();
    assert_eq!(e(&c), finished);
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Template"}),
    );
    let t = &c.campaigns[0].templates[0];
    assert!(t.history.is_empty() && t.completion.is_none() && t.redo_edit.is_none());
    for (field, value) in [
        ("history", json!([{"round":0,"text":"Invalid"}])),
        ("history", json!([{"round":1,"text":""}])),
        (
            "history",
            json!([{"round":1,"text":"Invalid","timestamp_ms":253402300800000u64}]),
        ),
        (
            "history",
            json!(vec![json!({"round":1,"text":"Event"}); 257]),
        ),
        ("completion", json!({"notes":""})),
        (
            "completion",
            json!({"notes":"Done","timestamp_ms":253402300800000u64}),
        ),
        ("redo_edit", json!({"id":999,"hp":1,"initiative":0})),
    ] {
        let mut bad = serde_json::to_value(&c).unwrap();
        bad["campaigns"][0]["encounters"][0][field] = value;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    for (field, value) in [
        ("history", json!([{"round":1,"text":"Event"}])),
        ("completion", json!({"notes":"Done"})),
        (
            "redo_edit",
            json!({"id":t.participants[0].id,"hp":1,"initiative":0}),
        ),
    ] {
        let mut bad = serde_json::to_value(&c).unwrap();
        bad["campaigns"][0]["templates"][0][field] = value;
        assert!(
            serde_json::from_value::<Campaigns>(bad)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    let pid = finished.participants[0].id;
    let mut bad = serde_json::to_value(&c).unwrap();
    let slot = json!({"id":pid,"hp":1,"initiative":0});
    bad["campaigns"][0]["encounters"][0]["undo_edit"] = slot.clone();
    bad["campaigns"][0]["encounters"][0]["redo_edit"] = slot;
    assert!(
        serde_json::from_value::<Campaigns>(bad)
            .unwrap()
            .validate()
            .is_err()
    );
    apply(&mut c, change("reopen_encounter"));
    assert!(e(&c).completion.is_none());
    apply(&mut c, change("start"));
    for _ in 0..260 {
        apply(&mut c, change("next"));
    }
    assert_eq!(e(&c).history.len(), 256);
    assert!(e(&c).history.first().unwrap().round > 1);
    apply(&mut c, change("reset_encounter"));
    assert_eq!(e(&c).round, 1);
    assert!(e(&c).completion.is_none());
    assert_eq!(e(&c).history.len(), 256);
    assert_eq!(e(&c).history.last().unwrap().text, "Reset encounter");
}

#[test]
fn tactical_maps_validate_atomic_moves_and_local_tiles() {
    let mut c = setup();
    let add = |name: &str, width, height, feet, layout: &str| json!({"operation":"add_map","campaign":1,"name":name,"width":width,"height":height,"feet":feet,"layout":layout});
    for v in [
        add("", 4, 4, 5, ""),
        add("Map", 3, 4, 5, ""),
        add("Map", 4, 41, 5, ""),
        add("Map", 4, 4, 0, ""),
        add("Map", 4, 4, 5, "...."),
        add("Map", 4, 4, 5, "...\n....\n....\n...."),
        add("Map", 4, 4, 5, "X...\n....\n....\n...."),
    ] {
        reject(&mut c, v);
    }
    reject(&mut c, add("Huge", 4, 4, 5, &".".repeat(1681)));
    apply(&mut c, add("Crossing", 4, 4, 5, ".##.\n.~~.\n.::.\n...."));
    apply(&mut c, add("Empty", 4, 4, 10, ""));
    assert_eq!(
        c.campaigns[0].maps[0].terrain,
        [0, 1, 1, 0, 0, 2, 2, 0, 0, 3, 3, 0, 0, 0, 0, 0]
    );
    let token = |map, name, x, y, size| json!({"operation":"add_map_token","campaign":1,"map":map,"name":name,"x":x,"y":y,"size":size,"color":"ally"});
    reject(&mut c, token(999, "No map", 0, 0, 1));
    reject(&mut c, token(3, "", 0, 0, 1));
    reject(&mut c, token(3, "Too large", 0, 0, 5));
    reject(&mut c, token(3, "Outside", 3, 0, 2));
    reject(&mut c, token(3, "Outside", 0, 3, 2));
    apply(&mut c, token(3, "Large", 0, 0, 2));
    reject(&mut c, token(3, "Overlapping", 1, 1, 1));
    apply(&mut c, token(3, "Scout", 3, 3, 1));
    let movement = |map, id, x, y| json!({"operation":"move_map_token","campaign":1,"map":map,"id":id,"x":x,"y":y});
    reject(&mut c, movement(3, 999, 0, 0));
    reject(&mut c, movement(3, 6, 1, 1));
    reject(&mut c, movement(3, 6, 255, 255));
    apply(&mut c, movement(3, 6, 2, 2));
    assert_eq!(
        (
            c.campaigns[0].maps[0].tokens[1].x,
            c.campaigns[0].maps[0].tokens[1].y
        ),
        (2, 2)
    );
    let paint =
        |x, y, tile| json!({"operation":"paint_map","campaign":1,"map":3,"x":x,"y":y,"tile":tile});
    reject(&mut c, paint(4, 0, 3));
    reject(&mut c, paint(0, 4, 3));
    reject(&mut c, paint(2, 2, 4));
    apply(&mut c, paint(1, 2, 1));
    assert_eq!(c.campaigns[0].maps[0].terrain[9], 1);
    apply(&mut c, paint(1, 2, 0));
    assert_eq!(c.campaigns[0].maps[0].terrain[9], 0);
    let remove = |id| json!({"operation":"remove_map_token","campaign":1,"map":3,"id":id});
    reject(&mut c, remove(999));
    apply(&mut c, remove(5));
    reject(
        &mut c,
        json!({"operation":"delete_map","campaign":1,"id":999}),
    );
    apply(
        &mut c,
        json!({"operation":"delete_map","campaign":1,"id":4}),
    );
    assert_eq!(c.campaigns[0].maps.len(), 1);
    assert_eq!(c.campaigns[0].maps[0].tokens[0].id, 6);
    assert_eq!(c.campaigns[0].encounters[0].name, "Bridge");
    assert_eq!(
        serde_json::from_value::<Campaigns>(serde_json::to_value(&c).unwrap()).unwrap(),
        c
    );
    let mut short = c.clone();
    short.campaigns[0].maps[0].terrain.clear();
    reject(&mut short, paint(0, 0, 1));
    let mut malformed = c.clone();
    malformed.campaigns[0].maps[0].terrain.pop();
    assert!(malformed.validate().is_err());
    let mut malformed = c.clone();
    malformed.campaigns[0].maps[0].terrain[0] = 9;
    assert!(malformed.validate().is_err());
    let mut malformed = c.clone();
    malformed.campaigns[0].maps[0].tokens[0].id = 3;
    assert!(malformed.validate().is_err());
    let mut malformed = c.clone();
    malformed.campaigns[0].maps[0].id = 1;
    assert!(malformed.validate().is_err());
    let mut malformed = c.clone();
    let m = malformed.campaigns[0].maps[0].clone();
    malformed.campaigns[0].maps = vec![m; 5];
    assert!(malformed.validate().is_err());
    let mut malformed = c.clone();
    let t = malformed.campaigns[0].maps[0].tokens[0].clone();
    malformed.campaigns[0].maps[0].tokens = vec![t; 31];
    assert!(malformed.validate().is_err());
    let mut invalid = c.clone();
    invalid.campaigns[0].maps[0].width = 0;
    assert!(invalid.validate().is_err());
    let bundle = Collection {
        campaigns: c.clone(),
        ..Collection::default()
    };
    let base = Collection {
        campaigns: c.clone(),
        ..Collection::default()
    };
    let copied = base
        .apply(CollectionChange::ImportCampaign {
            bundle: Box::new(bundle),
        })
        .unwrap()
        .collection;
    let original = &copied.campaigns.campaigns[0].maps[0];
    let copy = &copied.campaigns.campaigns[1].maps[0];
    assert_ne!(original.id, copy.id);
    assert_ne!(original.tokens[0].id, copy.tokens[0].id);
    assert_eq!(original.terrain, copy.terrain);
    assert_eq!(original.tokens[0].x, copy.tokens[0].x);
}

#[test]
fn dm_map_links_fog_and_player_projection_are_explicit_and_safe() {
    let mut c = setup();
    apply(&mut c, participant("PRIVATE-foe", 20));
    apply(&mut c, participant("Hero", 10));
    apply(
        &mut c,
        json!({"operation":"add_map","campaign":1,"name":"PRIVATE-map","width":4,"height":4,"feet":5,"layout":".##.\n.~~.\n.::.\n...."}),
    );
    let token = |name, x, y, size| json!({"operation":"add_map_token","campaign":1,"map":5,"name":name,"x":x,"y":y,"size":size,"color":"ally"});
    apply(&mut c, token("Hero", 0, 0, 2));
    apply(&mut c, token("PRIVATE-hidden", 3, 3, 1));
    let map_link = |encounter: Option<u32>| json!({"operation":"link_map_encounter","campaign":1,"map":5,"encounter":encounter});
    let token_link = |id, participant: Option<u32>| json!({"operation":"link_map_token","campaign":1,"map":5,"id":id,"participant":participant});
    let share = |id, shared| json!({"operation":"share_map_token","campaign":1,"map":5,"id":id,"shared":shared});
    let fog = |cell: Option<[u8; 2]>, hidden| json!({"operation":"set_map_fog","campaign":1,"map":5,"cell":cell,"hidden":hidden});
    let project = |c: &Campaigns, campaign, map| {
        let collection = Collection {
            campaigns: c.clone(),
            ..Collection::default()
        };
        let response:Value=serde_json::from_slice(&wayfarer_rules::execute_json(&serde_json::to_vec(&json!({"action":"player_map","collection":collection,"campaign":campaign,"map":map})).unwrap())).unwrap();
        response
    };
    reject(&mut c, token_link(6, Some(4)));
    reject(&mut c, map_link(Some(999)));
    apply(&mut c, map_link(Some(2)));
    reject(&mut c, token_link(6, Some(999)));
    apply(&mut c, token_link(6, Some(4)));
    reject(&mut c, token_link(7, Some(4)));
    apply(&mut c, token_link(7, Some(3)));
    apply(&mut c, map_link(Some(2)));
    assert_eq!(c.campaigns[0].maps[0].tokens[0].participant, Some(4));
    let response = project(&c, 1, 5);
    assert_eq!(response["kind"], "player_map");
    assert_eq!(response["map"]["tokens"], json!([]));
    assert!(!response.to_string().contains("PRIVATE"));
    assert_eq!(project(&c, 999, 5)["kind"], "error");
    assert_eq!(project(&c, 1, 999)["kind"], "error");
    apply(
        &mut c,
        json!({"operation":"add_map","campaign":1,"name":"Unlinked","width":4,"height":4,"feet":5,"layout":""}),
    );
    let before = c.clone();
    apply(&mut c, share(6, true));
    let response = project(&c, 1, 5);
    assert_eq!(
        response["map"],
        json!({"format":"wayfarer-player-map","version":1,"width":4,"height":4,"feet":5,"terrain":[0,1,1,0,0,2,2,0,0,3,3,0,0,0,0,0],"tokens":[{"name":"Hero","x":0,"y":0,"size":2,"color":"ally"}]})
    );
    assert_eq!(c.campaigns[0].encounters, before.campaigns[0].encounters);
    reject(&mut c, fog(Some([4, 0]), true));
    reject(&mut c, fog(Some([0, 4]), true));
    apply(&mut c, fog(Some([1, 1]), true));
    let response = project(&c, 1, 5);
    assert_eq!(response["map"]["terrain"][5], 4);
    assert_eq!(response["map"]["tokens"], json!([]));
    apply(&mut c, fog(Some([1, 1]), false));
    assert_eq!(
        project(&c, 1, 5)["map"]["tokens"].as_array().unwrap().len(),
        1
    );
    apply(&mut c, fog(None, true));
    assert_eq!(project(&c, 1, 5)["map"]["terrain"], json!(vec![4; 16]));
    assert_eq!(project(&c, 1, 5)["map"]["tokens"], json!([]));
    apply(&mut c, fog(None, false));
    assert!(c.campaigns[0].maps[0].fog.is_empty());
    apply(&mut c, fog(Some([2, 0]), false));
    assert_eq!(project(&c, 1, 5)["map"]["terrain"][2], 1);
    apply(&mut c, share(6, false));
    assert_eq!(project(&c, 1, 5)["map"]["tokens"], json!([]));
    let mut invalid = c.clone();
    invalid.campaigns[0].maps[0].fog = vec![true];
    assert!(invalid.validate().is_err());
    let bundle = Collection {
        campaigns: c.clone(),
        ..Collection::default()
    };
    let copy = bundle
        .clone()
        .apply(CollectionChange::ImportCampaign {
            bundle: Box::new(bundle),
        })
        .unwrap()
        .collection;
    let copy = &copy.campaigns.campaigns[1];
    assert_ne!(copy.maps[0].encounter, Some(2));
    assert_eq!(copy.maps[0].encounter, Some(copy.encounters[0].id));
    assert!(
        copy.encounters[0]
            .participants
            .iter()
            .any(|p| Some(p.id) == copy.maps[0].tokens[0].participant)
    );
    apply(
        &mut c,
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":3}),
    );
    assert_eq!(c.campaigns[0].maps[0].tokens[1].participant, None);
    assert_eq!(c.campaigns[0].maps[0].tokens[0].participant, Some(4));
    apply(&mut c, map_link(None));
    assert_eq!(c.campaigns[0].maps[0].tokens[0].participant, None);
    apply(&mut c, map_link(Some(2)));
    apply(&mut c, token_link(6, Some(4)));
    apply(
        &mut c,
        json!({"operation":"delete_encounter","campaign":1,"id":2}),
    );
    assert_eq!(c.campaigns[0].maps[0].encounter, None);
    assert_eq!(c.campaigns[0].maps[0].tokens[0].participant, None);
    assert_eq!(c.campaigns[0].maps[0].tokens.len(), 2);
}

#[test]
fn encounter_action_economy_is_explicit_bounded_reversible_and_isolated() {
    let mut c = setup();
    apply(&mut c, participant("Mira", 20));
    apply(&mut c, participant("Rowan", 10));
    let change = |id, economy| json!({"operation":"set_action_economy","campaign":1,"encounter":2,"id":id,"economy":economy});
    let state = |c: &Campaigns| {
        serde_json::to_value(&c.campaigns[0].encounters[0].participants[0]).unwrap()
    };
    let used =
        json!({"action":true,"bonus":false,"reaction":true,"movement_limit":35,"movement_used":20});
    assert!(state(&c).get("economy").is_none());
    apply(&mut c, change(3, used.clone()));
    assert_eq!(state(&c)["economy"], used);
    assert!(
        c.campaigns[0].encounters[0].participants[1]
            .economy
            .is_none()
    );
    let mut bad = used.clone();
    bad["movement_used"] = json!(36);
    reject(&mut c, change(3, bad));
    let mut bad = used.clone();
    bad["movement_limit"] = json!(1001);
    reject(&mut c, change(3, bad));
    reject(&mut c, change(99, used.clone()));
    apply(
        &mut c,
        json!({"operation":"undo_combat_edit","campaign":1,"encounter":2}),
    );
    assert!(state(&c).get("economy").is_none());
    apply(
        &mut c,
        json!({"operation":"redo_combat_edit","campaign":1,"encounter":2}),
    );
    assert_eq!(state(&c)["economy"], used);
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"previous","campaign":1,"encounter":2}),
    );
    assert_eq!(state(&c)["economy"], used);
    let reset = json!({"action":false,"bonus":false,"reaction":false,"movement_limit":35,"movement_used":0});
    apply(&mut c, change(3, reset.clone()));
    assert_eq!(state(&c)["economy"], reset);
    let mut corrupt = serde_json::to_value(&c).unwrap();
    corrupt["campaigns"][0]["encounters"][0]["undo_edit"]["economy"]["movement_used"] = json!(99);
    let corrupt: Campaigns = serde_json::from_value(corrupt).unwrap();
    assert!(corrupt.validate().is_err());
    apply(&mut c, change(3, Value::Null));
    assert!(state(&c).get("economy").is_none());
    apply(&mut c, change(3, used.clone()));
    let saved = serde_json::to_vec(&c).unwrap();
    assert_eq!(serde_json::from_slice::<Campaigns>(&saved).unwrap(), c);
    let mut corrupt = serde_json::to_value(&c).unwrap();
    corrupt["campaigns"][0]["encounters"][0]["participants"][0]["economy"]["movement_used"] =
        json!(99);
    let corrupt: Campaigns = serde_json::from_value(corrupt).unwrap();
    assert!(corrupt.validate().is_err());
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    );
    assert!(
        c.campaigns[0].templates[0].participants[0]
            .economy
            .is_none()
    );
    assert_eq!(state(&c)["economy"], used);
    let mut corrupt = serde_json::to_value(&c).unwrap();
    corrupt["campaigns"][0]["templates"][0]["participants"][0]["economy"] = used.clone();
    let corrupt: Campaigns = serde_json::from_value(corrupt).unwrap();
    assert!(corrupt.validate().is_err());
    apply(
        &mut c,
        json!({"operation":"reset_encounter","campaign":1,"encounter":2}),
    );
    assert!(state(&c).get("economy").is_none());
}

#[test]
fn spell_effects_track_source_targets_concentration_and_explicit_expiry() {
    let mut c = setup();
    apply(&mut c, participant("Caster", 20));
    apply(&mut c, participant("Target", 10));
    apply(&mut c, participant("Second target", 5));
    let profile = json!({"name":"Lantern ward","source":3,"targets":[4,5],"rounds":2,"concentration":true,"active":true});
    let set = |id, profile| json!({"operation":"set_spell_effect","campaign":1,"encounter":2,"id":id,"profile":profile});
    let tick = json!({"operation":"tick_spell_effects","campaign":1,"encounter":2});
    apply(&mut c, set(Value::Null, profile.clone()));
    let id = c.campaigns[0].encounters[0].spell_effects[0].id;
    reject(&mut c, set(Value::Null, profile.clone()));
    for (key, value) in [
        ("source", json!(99)),
        ("source", Value::Null),
        ("targets", json!([])),
        ("targets", json!([4, 4])),
        ("targets", json!([99])),
        ("rounds", json!(1000)),
        ("name", json!("")),
    ] {
        let mut bad = profile.clone();
        bad[key] = value;
        reject(&mut c, set(json!(id), bad));
    }
    reject(&mut c, set(json!(999), profile.clone()));
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    assert_eq!(
        c.campaigns[0].encounters[0].spell_effects[0].profile.rounds,
        2
    );
    apply(&mut c, tick.clone());
    assert_eq!(
        c.campaigns[0].encounters[0].spell_effects[0].profile.rounds,
        1
    );
    apply(&mut c, tick.clone());
    assert!(!c.campaigns[0].encounters[0].spell_effects[0].profile.active);
    let mut indefinite = profile.clone();
    indefinite["rounds"] = json!(0);
    apply(&mut c, set(Value::Null, indefinite.clone()));
    apply(&mut c, tick.clone());
    assert!(c.campaigns[0].encounters[0].spell_effects[1].profile.active);
    let second = c.campaigns[0].encounters[0].spell_effects[1].id;
    // Manual ending allows a new concentration tracker.
    indefinite["active"] = json!(false);
    apply(&mut c, set(json!(second), indefinite));
    apply(&mut c, set(json!(id), profile.clone()));
    let bytes = serde_json::to_vec(&c).unwrap();
    assert_eq!(serde_json::from_slice::<Campaigns>(&bytes).unwrap(), c);
    apply(
        &mut c,
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":3}),
    );
    let p = &c.campaigns[0].encounters[0].spell_effects[0].profile;
    assert!(!p.active);
    assert!(!p.concentration);
    assert!(p.source.is_none());
    apply(
        &mut c,
        json!({"operation":"remove_participant","campaign":1,"encounter":2,"id":4}),
    );
    assert_eq!(
        c.campaigns[0].encounters[0].spell_effects[0]
            .profile
            .targets,
        [5]
    );
    reject(
        &mut c,
        json!({"operation":"delete_spell_effect","campaign":1,"encounter":2,"id":999}),
    );
    apply(
        &mut c,
        json!({"operation":"delete_spell_effect","campaign":1,"encounter":2,"id":second}),
    );
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    );
    assert!(c.campaigns[0].templates[0].spell_effects.is_empty());
    apply(
        &mut c,
        json!({"operation":"reset_encounter","campaign":1,"encounter":2}),
    );
    assert!(c.campaigns[0].encounters[0].spell_effects.is_empty());
}

#[test]
fn spell_effect_capacity_and_saved_identity_are_validated() {
    let mut c = setup();
    apply(&mut c, participant("A", 10));
    let effect = |name: &str| json!({"operation":"set_spell_effect","campaign":1,"encounter":2,"id":null,"profile":{"name":name,"source":null,"targets":[3],"rounds":0,"concentration":false,"active":true}});
    for i in 0..16 {
        apply(&mut c, effect(&format!("Effect {i}")));
    }
    reject(&mut c, effect("Too many"));
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["encounters"][0]["spell_effects"][0]["id"] = json!(0);
    let bad: Campaigns = serde_json::from_value(bad).unwrap();
    assert!(bad.validate().is_err());
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Template"}),
    );
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["templates"][0]["spell_effects"] =
        bad["campaigns"][0]["encounters"][0]["spell_effects"].clone();
    let bad: Campaigns = serde_json::from_value(bad).unwrap();
    assert!(bad.validate().is_err());
}

#[test]
fn companions_are_owned_reusable_and_detach_from_independent_snapshots() {
    let mut c = setup();
    apply(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Mira","character_id":null}),
    );
    let profile = json!({"name":"Lantern fox","owner":3,"summoned":true,"ac":13,"max_hp":9,"initiative":15,"creature":null,"notes":"Original companion"});
    let set =
        |id, profile| json!({"operation":"set_companion","campaign":1,"id":id,"profile":profile});
    let use_it = |id| json!({"operation":"add_companion_participant","campaign":1,"encounter":2,"companion":id});
    apply(&mut c, set(Value::Null, profile.clone()));
    let id = c.campaigns[0].companions[0].id;
    for (key, value) in [
        ("owner", json!(999)),
        ("name", json!("")),
        ("ac", json!(0)),
        ("max_hp", json!(10001)),
        ("initiative", json!(101)),
        ("creature", json!("Missing creature")),
    ] {
        let mut bad = profile.clone();
        bad[key] = value;
        reject(&mut c, set(json!(id), bad));
    }
    reject(&mut c, set(json!(999), profile.clone()));
    reject(&mut c, use_it(999));
    apply(&mut c, use_it(id));
    reject(&mut c, use_it(id));
    let p = &c.campaigns[0].encounters[0].participants[0];
    let pid = p.id;
    assert_eq!(p.companion, Some(id));
    assert_eq!((p.hp, p.max_hp, p.ac, p.initiative), (9, 9, 13, 15));
    assert_eq!(p.source, "Summon snapshot");
    assert_eq!(p.xp, None);
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":pid,"delta":-4}),
    );
    let mut edited = profile.clone();
    edited["max_hp"] = json!(12);
    edited["ac"] = json!(15);
    apply(&mut c, set(json!(id), edited));
    let p = &c.campaigns[0].encounters[0].participants[0];
    assert_eq!((p.hp, p.max_hp, p.ac), (5, 9, 13));
    apply(
        &mut c,
        json!({"operation":"remove_party_member","campaign":1,"id":3}),
    );
    assert!(c.campaigns[0].companions[0].profile.owner.is_none());
    apply(
        &mut c,
        json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":true,"name":"Fresh"}),
    );
    assert_eq!(
        c.campaigns[0].templates[0].participants[0].companion,
        Some(id)
    );
    let bytes = serde_json::to_vec(&c).unwrap();
    assert_eq!(serde_json::from_slice::<Campaigns>(&bytes).unwrap(), c);
    reject(
        &mut c,
        json!({"operation":"delete_companion","campaign":1,"id":999}),
    );
    apply(
        &mut c,
        json!({"operation":"delete_companion","campaign":1,"id":id}),
    );
    assert!(c.campaigns[0].companions.is_empty());
    assert!(
        c.campaigns[0].templates[0].participants[0]
            .companion
            .is_none()
    );
    let p = &c.campaigns[0].encounters[0].participants[0];
    assert!(p.companion.is_none());
    assert_eq!(p.hp, 5);
    assert_eq!(p.name, "Lantern fox");
}

#[test]
fn companion_capacity_and_saved_links_are_checked() {
    let mut c = setup();
    let p = json!({"name":"Wolf","owner":null,"summoned":false,"ac":12,"max_hp":11,"initiative":2,"creature":"Wolf","notes":""});
    let cmd =
        |id, profile| json!({"operation":"set_companion","campaign":1,"id":id,"profile":profile});
    for i in 0..20 {
        let mut profile = p.clone();
        profile["name"] = json!(format!("Wolf {i}"));
        apply(&mut c, cmd(Value::Null, profile));
    }
    reject(&mut c, cmd(Value::Null, p.clone()));
    let id = c.campaigns[0].companions[0].id;
    let mut bad = p.clone();
    bad["notes"] = json!("x".repeat(1025));
    reject(&mut c, cmd(json!(id), bad));
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["companions"][0]["id"] = json!(0);
    let bad: Campaigns = serde_json::from_value(bad).unwrap();
    assert!(bad.validate().is_err());
    apply(
        &mut c,
        json!({"operation":"add_companion_participant","campaign":1,"encounter":2,"companion":id}),
    );
    assert_eq!(
        c.campaigns[0].encounters[0].participants[0].source,
        "Companion snapshot"
    );
    let mut bad = serde_json::to_value(&c).unwrap();
    bad["campaigns"][0]["encounters"][0]["participants"][0]["companion"] = json!(999);
    let bad: Campaigns = serde_json::from_value(bad).unwrap();
    assert!(bad.validate().is_err());
    apply(&mut c, participant("Independent", 0));
    apply(
        &mut c,
        json!({"operation":"add_party_member","campaign":1,"name":"Unrelated","character_id":null}),
    );
    let owner = c.campaigns[0].party[0].id;
    apply(
        &mut c,
        json!({"operation":"remove_party_member","campaign":1,"id":owner}),
    );
    apply(
        &mut c,
        json!({"operation":"delete_companion","campaign":1,"id":id}),
    );
    assert_eq!(c.campaigns[0].encounters[0].participants.len(), 2);
}

#[test]
fn homebrew_encounter_stat_snapshot_is_validated_and_retained_by_fresh_copies() {
    let mut c = setup();
    let stats = json!({
        "name":"Clockwork Hound",
        "description":"Private GM notes: the gate opens after three turns.",
        "details":{"size":"Medium","creature_type":"Construct","speed":35,
            "abilities":[16,14,12,3,10,6],
            "actions":[{"name":"Bite","effect":"The target is marked.","attack_bonus":5,
                "save":null,"damage":{"sides":6,"count":2,"bonus":3}},
                {"name":"Rattle","effect":"A nearby creature attempts a save.","attack_bonus":null,
                "save":{"ability":4,"dc":13},"damage":null}]}
    });
    let mut p = participant("Gate hound", 9);
    p["source"] = json!("Homebrew snapshot");
    p["homebrew_snapshot"] = stats.clone();
    apply(&mut c, p.clone());
    let original = serde_json::to_value(&c.campaigns[0].encounters[0].participants[0]).unwrap();
    assert_eq!(original["homebrew_snapshot"], stats);
    assert_eq!(original["hp"], 8);
    assert_eq!(original["name"], "Gate hound");
    let copy = |source, to_template, from_template, name| json!({"operation":"copy_encounter","campaign":1,"source":source,"from_template":from_template,"to_template":to_template,"name":name});
    apply(&mut c, copy(2, true, false, "Hound template"));
    let template_id = c.campaigns[0].templates[0].id;
    let template = serde_json::to_value(&c.campaigns[0].templates[0].participants[0]).unwrap();
    assert_eq!(template["homebrew_snapshot"], stats);
    assert_eq!(template["hp"], 10);
    assert_ne!(template["id"], original["id"]);
    apply(&mut c, copy(template_id, false, true, "Hound rematch"));
    let copy = serde_json::to_value(&c.campaigns[0].encounters[1].participants[0]).unwrap();
    assert_eq!(copy["homebrew_snapshot"], stats);
    assert_eq!(copy["hp"], 10);
    assert_ne!(copy["id"], template["id"]);
    assert_eq!(
        serde_json::to_value(&c.campaigns[0].encounters[0].participants[0]).unwrap(),
        original
    );
    let imported: Campaigns = serde_json::from_value(serde_json::to_value(&c).unwrap()).unwrap();
    assert!(imported.validate().is_ok());
    assert_eq!(imported, c);
    // Missing metadata on old documents is still accepted.
    let mut old = p.clone();
    old.as_object_mut().unwrap().remove("homebrew_snapshot");
    apply(&mut c, old);
    let mut no_structured = p.clone();
    no_structured["homebrew_snapshot"]["details"] = Value::Null;
    apply(&mut c, no_structured);
    for (field, value) in [("source", json!("Manual")), ("creature", json!("Zombie"))] {
        let mut invalid = p.clone();
        invalid[field] = value;
        reject(&mut c, invalid);
    }
    for (key, value) in [
        ("name", json!("")),
        ("description", json!("   ")),
        ("description", json!("x".repeat(2001))),
        ("description", json!("bad\u{0001}text")),
        (
            "details",
            json!({"size":"Medium","creature_type":"Construct","speed":999,
            "abilities":[10,10,10,10,10,10],"actions":[]}),
        ),
    ] {
        let mut invalid = p.clone();
        invalid["homebrew_snapshot"][key] = value;
        reject(&mut c, invalid);
    }
}

#[test]
fn homebrew_monster_resource_bounds_follow_immutable_typed_metadata() {
    let mut c = setup();
    let action = |name, kind, recharge, daily| json!({"name":name,"kind":kind,"effect":"GM confirms.", "attack_bonus":null,"save":null,"damage":null,"recharge_min":recharge,"uses_per_day":daily});
    let mut p = participant("Guardian", 9);
    p["source"] = json!("Homebrew snapshot");
    p["homebrew_snapshot"] = json!({"name":"Guardian","description":"Original","details":{
        "size":"Medium","creature_type":"Construct","speed":30,"abilities":[14,14,14,14,14,14],"legendary_uses":3,"lair_legendary_uses":4,
        "actions":[action("Daily","trait",None,Some(99)),action("Breath","action",Some(5),None),action("Unlimited","legendary_action",None,None)]}});
    apply(&mut c, p.clone());
    let set = |id, name, remaining| json!({"operation":"set_resource","campaign":1,"encounter":2,"id":id,"name":name,"remaining":remaining});
    apply(&mut c, set(3, "Homebrew action: Daily", 99));
    reject(&mut c, set(3, "Homebrew action: Daily", 100));
    apply(&mut c, set(3, "Homebrew action: Breath", 1));
    reject(&mut c, set(3, "Homebrew action: Breath", 2));
    apply(&mut c, set(3, "Homebrew legendary uses", 4));
    reject(&mut c, set(3, "Homebrew legendary uses", 5));
    apply(&mut c, set(3, "Homebrew action: Unlimited", 20));
    reject(&mut c, set(3, "Homebrew action: Unlimited", 21));
    reject(&mut c, set(3, "Homebrew action: Missing", 21));
    reject(&mut c, set(3, "Manual", 21));
    apply(&mut c, set(3, "Manual", 20));
    let mut no_pool = p.clone();
    no_pool["homebrew_snapshot"]["details"]["actions"][2]["kind"] = json!("action");
    no_pool["homebrew_snapshot"]["details"]["legendary_uses"] = Value::Null;
    no_pool["homebrew_snapshot"]["details"]["lair_legendary_uses"] = Value::Null;
    apply(&mut c, no_pool);
    reject(&mut c, set(4, "Homebrew legendary uses", 21));
    let mut no_details = p.clone();
    no_details["homebrew_snapshot"]["details"] = Value::Null;
    apply(&mut c, no_details);
    reject(&mut c, set(5, "Homebrew action: Daily", 21));
    apply(&mut c, participant("Manual", 9));
    reject(&mut c, set(6, "Homebrew action: Daily", 21));
    let mut base_only = p;
    base_only["homebrew_snapshot"]["details"]["lair_legendary_uses"] = Value::Null;
    apply(&mut c, base_only);
    apply(&mut c, set(7, "Homebrew legendary uses", 3));
    reject(&mut c, set(7, "Homebrew legendary uses", 4));
    assert!(c.validate().is_ok());
    let copy = json!({"operation":"copy_encounter","campaign":1,"source":2,"from_template":false,"to_template":false,"name":"Reset copy"});
    apply(&mut c, copy);
    assert!(
        c.campaigns[0].encounters[1]
            .participants
            .iter()
            .all(|p| p.resources.is_empty())
    );
}

#[test]
fn mob_creation_and_group_initiative_are_atomic_and_preserve_individual_turns() {
    let mut c = setup();
    let mut swarm = participant("Wolf", 5);
    swarm["quantity"] = json!(3);
    swarm["source"] = json!("SRD creature");
    swarm["creature"] = json!("Wolf");
    swarm["xp"] = json!(50);
    for qty in [0, 31] {
        let mut invalid = swarm.clone();
        invalid["quantity"] = json!(qty);
        reject(&mut c, invalid);
    }
    let mut invalid = swarm.clone();
    invalid["source"] = json!("Character snapshot");
    invalid["creature"] = Value::Null;
    reject(&mut c, invalid);
    let mut invalid = swarm.clone();
    invalid["name"] = json!("x".repeat(100));
    reject(&mut c, invalid);
    let mut full = setup();
    let mut exact = swarm.clone();
    exact["quantity"] = json!(30);
    apply(&mut full, exact);
    assert_eq!(full.campaigns[0].encounters[0].participants.len(), 30);
    reject(&mut full, participant("One more", 0));
    let mut exhausted = c.clone();
    exhausted.next_id = u32::MAX - 1;
    reject(&mut exhausted, swarm.clone());
    let mut missing = swarm.clone();
    missing["encounter"] = json!(99);
    reject(&mut c, missing);
    apply(&mut c, swarm.clone());
    let e = &c.campaigns[0].encounters[0];
    assert_eq!(
        e.participants
            .iter()
            .map(|p| p.name.as_str())
            .collect::<Vec<_>>(),
        vec!["Wolf #1", "Wolf #2", "Wolf #3"]
    );
    assert_eq!(
        e.participants.iter().map(|p| p.id).collect::<Vec<_>>(),
        vec![3, 4, 5]
    );
    assert!(e.participants.iter().all(|p| p.xp == Some(50)
        && p.creature.as_deref() == Some("Wolf")
        && p.hp == 8
        && p.initiative == 5));
    assert!(e.history.last().unwrap().text.contains("3"));
    let mut too_many = swarm.clone();
    too_many["quantity"] = json!(28);
    reject(&mut c, too_many);
    apply(&mut c, participant("Other", 15));
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    assert_eq!(c.campaigns[0].encounters[0].turn, Some(6));
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":4,"delta":-3}),
    );
    let before = c.campaigns[0].encounters[0].clone();
    let group = |ids: Vec<u32>, initiative| json!({"operation":"group_initiative","campaign":1,"encounter":2,"ids":ids,"initiative":initiative});
    for ids in [vec![], vec![3], vec![3, 3], vec![3, 99], vec![3, 1]] {
        reject(&mut c, group(ids, 12));
    }
    let mut missing_group = group(vec![3, 4], 12);
    missing_group["encounter"] = json!(99);
    reject(&mut c, missing_group);
    reject(&mut c, group(vec![3, 4], 101));
    reject(&mut c, group(vec![3, 4], -101));
    apply(&mut c, group(vec![3, 4, 5], 5));
    assert_eq!(c.campaigns[0].encounters[0].undo_edit, before.undo_edit);
    apply(&mut c, group(vec![5, 3, 4], 20));
    let e = &c.campaigns[0].encounters[0];
    assert_eq!(e.turn, Some(6));
    assert_eq!(e.round, 1);
    assert!(e.undo_edit.is_none());
    assert!(e.redo_edit.is_none());
    assert_eq!(
        e.participants
            .iter()
            .map(|p| (p.id, p.initiative, p.hp))
            .collect::<Vec<_>>(),
        vec![(3, 20, 8), (4, 20, 5), (5, 20, 8), (6, 15, 8)]
    );
    assert!(e.history.last().unwrap().text.contains("Group initiative"));
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    assert_eq!(c.campaigns[0].encounters[0].turn, Some(3));
    apply(
        &mut c,
        json!({"operation":"next","campaign":1,"encounter":2}),
    );
    assert_eq!(c.campaigns[0].encounters[0].turn, Some(4));
    let mut homebrew = participant("Original", 7);
    homebrew["quantity"] = json!(2);
    homebrew["source"] = json!("Homebrew snapshot");
    homebrew["homebrew_snapshot"] =
        json!({"name":"Original","description":"Independent stat reference"});
    apply(&mut c, homebrew);
    assert_eq!(
        c.campaigns[0].encounters[0]
            .participants
            .iter()
            .filter(|p| p.homebrew_snapshot.is_some())
            .count(),
        2
    );
    let snapshot = c.campaigns[0].encounters[0].clone();
    assert!(
        snapshot
            .participants
            .iter()
            .filter(|p| p.name.starts_with("Original #"))
            .all(|p| p.homebrew_snapshot.as_ref().unwrap().description
                == "Independent stat reference")
    );
    let encoded = serde_json::to_string(&c).unwrap();
    assert_eq!(serde_json::from_str::<Campaigns>(&encoded).unwrap(), c);
}

#[test]
fn dynamic_map_layers_undo_and_visible_projection_remain_independent() {
    let mut c = setup();
    apply(
        &mut c,
        json!({"operation":"add_map","campaign":1,"name":"Layered","width":4,"height":4,"feet":5,"layout":""}),
    );
    let map_id = c.campaigns[0].maps[0].id;
    let overlay = |x, y, obstacle, elevation| json!({"operation":"set_map_overlay","campaign":1,"map":map_id,"x":x,"y":y,"obstacle":obstacle,"elevation":elevation});
    let paint = |x, y, tile| json!({"operation":"paint_map","campaign":1,"map":map_id,"x":x,"y":y,"tile":tile});
    let undo = json!({"operation":"undo_map_cell","campaign":1,"map":map_id});
    let data = |c: &Campaigns| serde_json::to_value(&c.campaigns[0].maps[0]).unwrap();
    let project = |c: &Campaigns| {
        let collection = Collection {
            campaigns: c.clone(),
            ..Collection::default()
        };
        let cmd = json!({"action":"player_map","collection":collection,"campaign":1,"map":map_id});
        let r: Value = serde_json::from_slice(&wayfarer_rules::execute_json(
            &serde_json::to_vec(&cmd).unwrap(),
        ))
        .unwrap();
        assert_eq!(r["kind"], "player_map");
        r["map"].clone()
    };
    assert!(data(&c).get("overlays").is_none());
    assert!(data(&c).get("undo_cell").is_none());
    reject(&mut c, undo.clone());
    for (x, y, z) in [(4, 0, 0), (0, 4, 0), (0, 0, 1001), (0, 0, -1001)] {
        reject(&mut c, overlay(x, y, true, z))
    }
    apply(&mut c, overlay(1, 2, true, -15));
    assert_eq!(
        data(&c)["overlays"],
        json!([{"cell":9,"obstacle":true,"elevation":-15}])
    );
    apply(&mut c, overlay(0, 0, false, 20));
    assert_eq!(
        data(&c)["overlays"],
        json!([{"cell":0,"obstacle":false,"elevation":20},{"cell":9,"obstacle":true,"elevation":-15}])
    );
    let before = data(&c)["undo_cell"].clone();
    apply(&mut c, overlay(0, 0, false, 20));
    assert_eq!(data(&c)["undo_cell"], before);
    apply(&mut c, undo.clone());
    assert_eq!(data(&c)["overlays"].as_array().unwrap().len(), 1);
    reject(&mut c, undo.clone());
    apply(&mut c, paint(1, 2, 2));
    assert_eq!(data(&c)["terrain"][9], 2);
    assert_eq!(data(&c)["overlays"][0]["elevation"], -15);
    let before = data(&c)["undo_cell"].clone();
    apply(&mut c, paint(1, 2, 2));
    assert_eq!(data(&c)["undo_cell"], before);
    apply(&mut c, undo.clone());
    assert_eq!(data(&c)["terrain"][9], 0);
    assert_eq!(data(&c)["overlays"][0]["obstacle"], true);
    apply(&mut c, overlay(1, 2, false, 0));
    assert!(data(&c).get("overlays").is_none());
    apply(&mut c, undo.clone());
    assert_eq!(data(&c)["overlays"][0]["elevation"], -15);
    apply(&mut c, overlay(0, 0, false, 1000));
    assert_eq!(project(&c)["overlays"].as_array().unwrap().len(), 2);
    apply(
        &mut c,
        json!({"operation":"set_map_fog","campaign":1,"map":map_id,"cell":[1,2],"hidden":true}),
    );
    let p = project(&c);
    assert_eq!(
        p["overlays"],
        json!([{"cell":0,"obstacle":false,"elevation":1000}])
    );
    assert_eq!(p["terrain"][9], 4);
    assert!(p.get("undo_cell").is_none());
    let before = data(&c);
    apply(&mut c, undo.clone());
    assert_eq!(data(&c)["fog"], before["fog"]);
    assert!(project(&c).get("overlays").is_none());
    // Invalid stored layers/undo cannot enter the private collection.
    let original = serde_json::to_value(&c).unwrap();
    let mut oversized = original.clone();
    oversized["campaigns"][0]["maps"][0]["overlays"] =
        json!(vec![json!({"cell":0,"obstacle":true,"elevation":0}); 17]);
    assert!(
        serde_json::from_value::<Campaigns>(oversized)
            .unwrap()
            .validate()
            .is_err()
    );
    for bad in [
        json!([{"cell":9,"obstacle":true,"elevation":0},{"cell":9,"obstacle":true,"elevation":0}]),
        json!([{"cell":9,"obstacle":true,"elevation":0},{"cell":2,"obstacle":true,"elevation":0}]),
        json!([{"cell":16,"obstacle":true,"elevation":0}]),
        json!([{"cell":9,"obstacle":false,"elevation":0}]),
        json!([{"cell":9,"obstacle":true,"elevation":1001}]),
    ] {
        let mut invalid = original.clone();
        invalid["campaigns"][0]["maps"][0]["overlays"] = bad;
        assert!(
            serde_json::from_value::<Campaigns>(invalid)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    for bad in [
        json!({"terrain":4,"layer":{"cell":9,"obstacle":false,"elevation":0}}),
        json!({"terrain":1,"layer":{"cell":16,"obstacle":false,"elevation":0}}),
        json!({"terrain":1,"layer":{"cell":9,"obstacle":true,"elevation":-1001}}),
    ] {
        let mut invalid = original.clone();
        invalid["campaigns"][0]["maps"][0]["undo_cell"] = bad;
        assert!(
            serde_json::from_value::<Campaigns>(invalid)
                .unwrap()
                .validate()
                .is_err()
        );
    }
    let mut broken = c.clone();
    broken.campaigns[0].maps[0].terrain.clear();
    reject(&mut broken, overlay(0, 0, true, 0));
    let mut invalid = original.clone();
    invalid["campaigns"][0]["maps"][0]["undo_cell"] =
        json!({"terrain":1,"layer":{"cell":16,"obstacle":false,"elevation":0}});
    let mut invalid: Campaigns = serde_json::from_value(invalid).unwrap();
    reject(&mut invalid, undo.clone());
    let c2: Campaigns = serde_json::from_value(original).unwrap();
    assert_eq!(c2, c);
    let bundle = Collection {
        campaigns: c2,
        ..Collection::default()
    };
    let imported = Collection::default()
        .apply(CollectionChange::ImportCampaign {
            bundle: Box::new(bundle),
        })
        .unwrap()
        .collection;
    assert_eq!(
        serde_json::to_value(&imported.campaigns.campaigns[0].maps[0]).unwrap()["overlays"],
        data(&c)["overlays"]
    );
}

#[test]
fn linked_map_movement_updates_exact_tracker_atomically_and_can_reverse() {
    let mut c = setup();
    apply(&mut c, participant("Hero", 20));
    apply(&mut c, participant("Other", 10));
    apply(
        &mut c,
        json!({"operation":"add_map","campaign":1,"name":"Crossing","width":6,"height":6,"feet":5,"layout":""}),
    );
    apply(
        &mut c,
        json!({"operation":"add_map_token","campaign":1,"map":5,"name":"Hero","x":0,"y":0,"size":2,"color":"ally"}),
    );
    apply(
        &mut c,
        json!({"operation":"add_map_token","campaign":1,"map":5,"name":"Other","x":4,"y":4,"size":1,"color":"enemy"}),
    );
    let initial =
        json!({"action":true,"bonus":false,"reaction":true,"movement_limit":30,"movement_used":5});
    let after =
        json!({"action":true,"bonus":false,"reaction":true,"movement_limit":30,"movement_used":20});
    let move_cmd = |from: [u8; 2], to: [u8; 2], expected: Value, used: u16| json!({"operation":"set_tracked_map_position","campaign":1,"map":5,"id":6,"encounter":2,"participant":3,"from":from,"to":to,"expected":expected,"movement_used":used,"round":1,"turn":3});
    let movement = move_cmd([0, 0], [2, 2], initial.clone(), 20);
    reject(&mut c, movement.clone()); // no linked encounter
    apply(
        &mut c,
        json!({"operation":"link_map_encounter","campaign":1,"map":5,"encounter":2}),
    );
    reject(&mut c, movement.clone()); // no participant link
    apply(
        &mut c,
        json!({"operation":"link_map_token","campaign":1,"map":5,"id":6,"participant":3}),
    );
    reject(&mut c, movement.clone()); // no tracked economy
    apply(
        &mut c,
        json!({"operation":"set_action_economy","campaign":1,"encounter":2,"id":3,"economy":initial.clone()}),
    );
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    assert!(c.campaigns[0].encounters[0].undo_edit.is_some());
    let mut wrong_participant = movement.clone();
    wrong_participant["participant"] = json!(4);
    reject(&mut c, wrong_participant);
    let mut wrong_encounter = movement.clone();
    wrong_encounter["encounter"] = json!(99);
    reject(&mut c, wrong_encounter);
    let mut missing = movement.clone();
    missing["id"] = json!(999);
    reject(&mut c, missing);
    let mut missing_map = movement.clone();
    missing_map["map"] = json!(999);
    reject(&mut c, missing_map);
    let mut stale_round = movement.clone();
    stale_round["round"] = json!(2);
    reject(&mut c, stale_round);
    let mut stale_turn = movement.clone();
    stale_turn["turn"] = json!(4);
    reject(&mut c, stale_turn);
    reject(&mut c, move_cmd([1, 0], [2, 2], initial.clone(), 20)); // stale origin
    reject(&mut c, move_cmd([0, 0], [2, 2], after.clone(), 20)); // stale bookkeeping
    reject(&mut c, move_cmd([0, 0], [2, 2], initial.clone(), 31)); // cost too high
    reject(&mut c, move_cmd([0, 0], [4, 4], initial.clone(), 20)); // overlap
    reject(&mut c, move_cmd([0, 0], [5, 5], initial.clone(), 20)); // footprint outside
    reject(&mut c, move_cmd([0, 0], [0, 0], initial.clone(), 5)); // nothing changed
    let old = c.clone();
    apply(&mut c, movement.clone());
    let encounter = &c.campaigns[0].encounters[0];
    assert_eq!(
        encounter.participants[0].economy,
        Some(serde_json::from_value(after.clone()).unwrap())
    );
    assert_eq!(
        encounter.participants[0].hp,
        old.campaigns[0].encounters[0].participants[0].hp
    );
    assert_eq!(
        encounter.participants[1],
        old.campaigns[0].encounters[0].participants[1]
    );
    assert_eq!(encounter.turn, old.campaigns[0].encounters[0].turn);
    assert_eq!(encounter.round, old.campaigns[0].encounters[0].round);
    assert!(encounter.undo_edit.is_none() && encounter.redo_edit.is_none());
    assert!(encounter.history.last().unwrap().text.contains("5 → 20"));
    assert_eq!(
        (
            c.campaigns[0].maps[0].tokens[0].x,
            c.campaigns[0].maps[0].tokens[0].y
        ),
        (2, 2)
    );
    assert_eq!(
        c.campaigns[0].maps[0].tokens[1],
        old.campaigns[0].maps[0].tokens[1]
    );
    reject(&mut c, movement); // already applied
    let reverse = move_cmd([2, 2], [0, 0], after.clone(), 5);
    apply(&mut c, reverse);
    assert_eq!(c.campaigns[0].maps, old.campaigns[0].maps);
    assert_eq!(
        c.campaigns[0].encounters[0].participants,
        old.campaigns[0].encounters[0].participants
    );
    // Ordinary combat redo state is also cleared even if a later pair only moves a token.
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":-1}),
    );
    apply(
        &mut c,
        json!({"operation":"undo_combat_edit","campaign":1,"encounter":2}),
    );
    assert!(c.campaigns[0].encounters[0].redo_edit.is_some());
    // Explicit zero-cost teleport and an explicit same-square movement adjustment are supported.
    apply(&mut c, move_cmd([0, 0], [2, 2], initial.clone(), 5));
    assert!(c.campaigns[0].encounters[0].redo_edit.is_none());
    apply(&mut c, move_cmd([2, 2], [2, 2], initial.clone(), 20));
    apply(
        &mut c,
        json!({"operation":"finish_encounter","campaign":1,"encounter":2,"notes":"Done"}),
    );
    reject(&mut c, move_cmd([2, 2], [0, 0], after, 5));
}

#[test]
fn group_conditions_are_explicit_atomic_and_keep_individual_state() {
    let mut c = setup();
    apply(&mut c, participant("Guard", 20));
    apply(&mut c, participant("Guard", 10));
    apply(&mut c, participant("Other", 5));
    let one = |id, condition, rounds: Value| json!({"operation":"set_condition","campaign":1,"encounter":2,"id":id,"condition":condition,"rounds":rounds});
    let group = |ids: Vec<u32>, condition, rounds: Value| json!({"operation":"set_group_condition","campaign":1,"encounter":2,"ids":ids,"condition":condition,"rounds":rounds});
    apply(&mut c, one(3, "prone", json!(0)));
    apply(&mut c, one(3, "poisoned", json!(2)));
    apply(&mut c, one(5, "restrained", json!(1)));
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    let before = c.clone();
    for ids in [vec![], vec![3, 3], vec![3, 999], (1..=31).collect()] {
        reject(&mut c, group(ids, "poisoned", json!(3)));
    }
    reject(&mut c, group(vec![3, 4], "poisoned", json!(100)));
    apply(&mut c, group(vec![4, 3], "poisoned", json!(3)));
    let e = &c.campaigns[0].encounters[0];
    assert_eq!(
        serde_json::to_value(&e.participants[0].conditions).unwrap(),
        json!([["prone", 0], ["poisoned", 3]])
    );
    assert_eq!(
        serde_json::to_value(&e.participants[1].conditions).unwrap(),
        json!([["poisoned", 3]])
    );
    assert_eq!(
        e.participants[2],
        before.campaigns[0].encounters[0].participants[2]
    );
    assert_eq!(e.turn, before.campaigns[0].encounters[0].turn);
    assert_eq!(e.round, before.campaigns[0].encounters[0].round);
    for (new, old) in e
        .participants
        .iter()
        .zip(&before.campaigns[0].encounters[0].participants)
    {
        let mut new = new.clone();
        new.conditions = old.conditions.clone();
        assert_eq!(&new, old);
    }
    assert!(e.history.last().unwrap().text.contains("2 participants"));
    apply(&mut c, group(vec![3, 4], "poisoned", Value::Null));
    assert_eq!(
        serde_json::to_value(&c.campaigns[0].encounters[0].participants[0].conditions).unwrap(),
        json!([["prone", 0]])
    );
    assert!(
        c.campaigns[0].encounters[0].participants[1]
            .conditions
            .is_empty()
    );
    let absent = c.clone();
    apply(&mut c, group(vec![3, 4], "poisoned", Value::Null));
    assert_eq!(c, absent);
    apply(&mut c, group(vec![4], "blinded", json!(0)));
    assert_eq!(
        serde_json::to_value(&c.campaigns[0].encounters[0].participants[1].conditions).unwrap(),
        json!([["blinded", 0]])
    );
    apply(
        &mut c,
        json!({"operation":"finish_encounter","campaign":1,"encounter":2,"notes":"Done"}),
    );
    reject(&mut c, group(vec![3, 4], "poisoned", json!(1)));
    let mut mob = setup();
    let mut many = participant("Mote", 10);
    many["quantity"] = json!(30);
    apply(&mut mob, many);
    let all = mob.campaigns[0].encounters[0]
        .participants
        .iter()
        .map(|p| p.id)
        .collect();
    apply(&mut mob, group(all, "prone", json!(99)));
    assert!(
        mob.campaigns[0].encounters[0]
            .participants
            .iter()
            .all(|p| serde_json::to_value(&p.conditions).unwrap() == json!([["prone", 99]]))
    );
}

#[test]
fn group_damage_is_atomic_and_checks_exact_health_review() {
    use wayfarer_rules::campaign::CombatUndo;
    let mut c = setup();
    apply(&mut c, participant("Guard", 20));
    apply(&mut c, participant("Guard", 10));
    apply(&mut c, participant("Other", 5));
    let vitality = |id, change| json!({"operation":"vitality","campaign":1,"encounter":2,"id":id,"change":change});
    apply(
        &mut c,
        vitality(3, json!({"operation":"temporary_hp","amount":3})),
    );
    apply(
        &mut c,
        vitality(4, json!({"operation":"track_death_saves","enabled":true})),
    );
    apply(
        &mut c,
        vitality(
            4,
            json!({"operation":"override_health","hp":0,"life":"unstable"}),
        ),
    );
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    let snapshots = |c: &Campaigns| {
        c.campaigns[0].encounters[0]
            .participants
            .iter()
            .map(CombatUndo::from)
            .collect::<Vec<_>>()
    };
    let before = c.clone();
    let old = snapshots(&c);
    let item = |expected: CombatUndo, amount, critical| json!({"expected":expected,"amount":amount,"critical":critical});
    let first = item(old[0], 5, false);
    let second = item(old[1], 1, true);
    let command = |targets: Vec<Value>| json!({"operation":"apply_group_damage","campaign":1,"encounter":2,"round":1,"turn":3,"targets":targets});
    apply(&mut c, command(vec![item(old[0], 0, false)]));
    assert_eq!(c, before);
    reject(
        &mut c,
        command(vec![item(old[0], 0, false), item(old[0], 0, false)]),
    );
    let mut dead = c.clone();
    apply(
        &mut dead,
        vitality(
            5,
            json!({"operation":"override_health","hp":0,"life":"dead"}),
        ),
    );
    let dead_snapshot = snapshots(&dead)[2];
    reject(
        &mut dead,
        command(vec![first.clone(), item(dead_snapshot, 1, false)]),
    );
    reject(&mut c, command(vec![]));
    reject(&mut c, command(vec![first.clone(), first.clone()]));
    let mut unknown = second.clone();
    unknown["expected"]["id"] = json!(999);
    reject(&mut c, command(vec![first.clone(), unknown]));
    let mut stale = second.clone();
    stale["expected"]["hp"] = json!(1);
    reject(&mut c, command(vec![first.clone(), stale]));
    let mut too_big = second.clone();
    too_big["amount"] = json!(10001);
    reject(&mut c, command(vec![first.clone(), too_big]));
    let mut round = command(vec![first.clone(), second.clone()]);
    round["round"] = json!(2);
    reject(&mut c, round);
    let mut turn = command(vec![first.clone(), second.clone()]);
    turn["turn"] = json!(4);
    reject(&mut c, turn);
    apply(&mut c, command(vec![first, second]));
    let e = &c.campaigns[0].encounters[0];
    assert_eq!(e.participants[0].hp, 6);
    assert_eq!(e.participants[0].vitality.temporary_hp, 0);
    assert_eq!(e.participants[1].vitality.failures, 2);
    assert_eq!(
        e.participants[2],
        before.campaigns[0].encounters[0].participants[2]
    );
    assert_eq!(e.turn, Some(3));
    assert_eq!(e.round, 1);
    assert!(e.undo_edit.is_none() && e.redo_edit.is_none());
    let mut mob = setup();
    let mut spec = participant("Mote", 10);
    spec["quantity"] = json!(11);
    apply(&mut mob, spec);
    apply(
        &mut mob,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    let items = snapshots(&mob)
        .into_iter()
        .map(|p| item(p, 0, false))
        .collect::<Vec<_>>();
    reject(&mut mob, command(items.clone()));
    let same = mob.clone();
    apply(&mut mob, command(items[..10].to_vec()));
    assert_eq!(mob, same);
    let mut finished = before.clone();
    apply(
        &mut finished,
        json!({"operation":"finish_encounter","campaign":1,"encounter":2,"notes":"Done"}),
    );
    reject(&mut finished, command(vec![item(old[0], 1, false)]));
    let mut redo = before.clone();
    apply(
        &mut redo,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":-1}),
    );
    apply(
        &mut redo,
        json!({"operation":"undo_combat_edit","campaign":1,"encounter":2}),
    );
    assert!(redo.campaigns[0].encounters[0].redo_edit.is_some());
    apply(&mut redo, command(vec![item(old[0], 1, false)]));
    assert!(redo.campaigns[0].encounters[0].redo_edit.is_none());
}

#[test]
fn group_damage_exact_paired_reversal_restores_only_health_and_rejects_stale_or_mixed() {
    use wayfarer_rules::campaign::CombatUndo;
    let mut c = setup();
    apply(&mut c, participant("Guard", 20));
    apply(&mut c, participant("Guard", 10));
    apply(&mut c, participant("Other", 5));
    let vitality = |id, change| json!({"operation":"vitality","campaign":1,"encounter":2,"id":id,"change":change});
    apply(
        &mut c,
        vitality(3, json!({"operation":"temporary_hp","amount":3})),
    );
    apply(
        &mut c,
        vitality(4, json!({"operation":"track_death_saves","enabled":true})),
    );
    apply(
        &mut c,
        vitality(
            4,
            json!({"operation":"override_health","hp":0,"life":"unstable"}),
        ),
    );
    apply(
        &mut c,
        json!({"operation":"start","campaign":1,"encounter":2}),
    );
    let snapshots = |c: &Campaigns| {
        c.campaigns[0].encounters[0]
            .participants
            .iter()
            .map(CombatUndo::from)
            .collect::<Vec<_>>()
    };
    let before = c.clone();
    let old = snapshots(&c);
    let damage = |expected: CombatUndo, amount, critical| json!({"expected":expected,"amount":amount,"critical":critical});
    let review = |targets: Vec<Value>| json!({"operation":"apply_group_damage","campaign":1,"encounter":2,"round":1,"turn":3,"targets":targets});
    apply(
        &mut c,
        review(vec![damage(old[0], 5, false), damage(old[1], 1, true)]),
    );
    let after = snapshots(&c);
    assert_eq!(after[0].hp, 6);
    assert_eq!(after[1].vitality.failures, 2);
    let restore = |expected: CombatUndo, prior: CombatUndo| json!({"expected":expected,"amount":0,"critical":false,"restore":{"hp":prior.hp,"vitality":prior.vitality}});
    let r1 = restore(after[0], old[0]);
    let r2 = restore(after[1], old[1]);
    reject(&mut c, review(vec![r1.clone(), damage(after[1], 1, false)]));
    reject(&mut c, review(vec![damage(after[0], 1, false), r2.clone()]));
    let mut stale = r2.clone();
    stale["expected"]["vitality"]["failures"] = json!(1);
    reject(&mut c, review(vec![r1.clone(), stale]));
    let mut invalid = r2.clone();
    invalid["restore"]["hp"] = json!(99);
    reject(&mut c, review(vec![r1.clone(), invalid]));
    let mut invalid = r2.clone();
    invalid["restore"]["vitality"]["successes"] = json!(3);
    reject(&mut c, review(vec![r1.clone(), invalid]));
    let mut positive = r2.clone();
    positive["amount"] = json!(1);
    reject(&mut c, review(vec![r1.clone(), positive]));
    let mut critical = r2.clone();
    critical["critical"] = json!(true);
    reject(&mut c, review(vec![r1.clone(), critical]));
    let mut turn = review(vec![r1.clone(), r2.clone()]);
    turn["turn"] = json!(4);
    reject(&mut c, turn);
    apply(&mut c, review(vec![r1.clone(), r2.clone()]));
    assert_eq!(snapshots(&c), old);
    assert_eq!(
        c.campaigns[0].encounters[0].participants,
        before.campaigns[0].encounters[0].participants
    );
    assert!(
        c.campaigns[0].encounters[0]
            .history
            .last()
            .unwrap()
            .text
            .contains("health reversal")
    );
    reject(&mut c, review(vec![r1, r2])); // cannot replay a stale reversal
    // A no-op reviewed reversal does not destroy an ordinary undo record.
    apply(
        &mut c,
        json!({"operation":"health","campaign":1,"encounter":2,"id":3,"delta":-1}),
    );
    let current = snapshots(&c)[0];
    let same = c.clone();
    apply(&mut c, review(vec![restore(current, current)]));
    assert_eq!(c, same);
}
