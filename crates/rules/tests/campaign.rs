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
