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
