use serde_json::{Value, json};
use wayfarer_rules::{
    Character, Class, Item,
    progression::{ClassLevel, Progression, allocate},
    subclasses::{self, Change, Subclass},
};
fn hero(class: Class) -> Character {
    Character::new("Pack".into(), class, "Human".into(), "Sage".into(), [14; 6]).unwrap()
}
fn item(name: &str, qty: u16, weight: Option<u32>, requires: bool, attuned: bool) -> Item {
    Item {
        name: name.into(),
        quantity: qty,
        weight_hundredths: weight,
        requires_attunement: requires,
        attuned,
        container_id: None,
        parent_container: None,
        stored: false,
    }
}
fn call(input: Value) -> Value {
    serde_json::from_slice(&wayfarer_rules::execute_json(
        &serde_json::to_vec(&input).unwrap(),
    ))
    .unwrap()
}
#[test]
fn inventory_known_weights_unknown_units_and_legacy() {
    let mut c = hero(Class::Fighter);
    let legacy: Item = serde_json::from_value(json!({"name":"Rope","quantity":2})).unwrap();
    assert_eq!(legacy, item("Rope", 2, None, false, false));
    assert_eq!(
        serde_json::to_value(&legacy).unwrap(),
        json!({"name":"Rope","quantity":2})
    );
    c.inventory = vec![
        legacy,
        item("Ration", 3, Some(200), false, false),
        item("Paper", 5, Some(0), false, false),
        item("Orb", 1, Some(125), true, true),
    ];
    let d = c.derived().inventory;
    assert_eq!(d.known_weight_hundredths, 725);
    assert_eq!(d.unknown_quantity, 2);
    assert_eq!(d.base_capacity_hundredths, 21000);
    assert_eq!(d.attuned_count, 1);
    assert_eq!(d.attunement_capacity, 3);
    assert!(c.validate().is_ok());
    let edited = call(
        json!({"action":"edit_item","character":c,"index":0,"item":{"name":"Rope","quantity":4,"weight_hundredths":500}}),
    );
    assert_eq!(edited["kind"], "sheet");
    assert_eq!(
        edited["sheet"]["derived"]["inventory"]["known_weight_hundredths"],
        2725
    );
    assert_eq!(
        edited["sheet"]["derived"]["inventory"]["unknown_quantity"],
        0
    );
    let bad = call(
        json!({"action":"edit_item","character":c,"index":99,"item":{"name":"Rope","quantity":1}}),
    );
    assert_eq!(bad["kind"], "error");
    let bad = call(
        json!({"action":"edit_item","character":c,"index":0,"item":{"name":"Rope","quantity":0}}),
    );
    assert_eq!(bad["kind"], "error");
    let invalid = call(
        json!({"action":"add_item","character":c,"item":{"name":"Big","quantity":1,"weight_hundredths":10000001}}),
    );
    assert_eq!(invalid["kind"], "error");
    let added =
        call(json!({"action":"add_item","character":c,"item":{"name":"Old item","quantity":1}}));
    assert_eq!(added["kind"], "sheet");
}
#[test]
fn attunement_eligibility_duplicates_and_thief_cap() {
    let mut c = hero(Class::Fighter);
    for invalid in [
        item("A", 1, None, false, true),
        item("A", 2, None, true, true),
    ] {
        c.inventory = vec![invalid];
        assert!(c.validate().is_err());
    }
    c.inventory = vec![
        item("A", 1, None, true, true),
        item("a", 1, None, true, true),
    ];
    assert!(c.validate().is_err());
    c.inventory = (0..4)
        .map(|i| item(&format!("Item {i}"), 1, None, true, true))
        .collect();
    assert!(c.validate().is_err());
    c.inventory[3].attuned = false;
    assert!(c.validate().is_ok());
    let mut r = hero(Class::Rogue);
    r.set_progression(Progression {
        level: 13,
        experience: 0,
    })
    .unwrap();
    subclasses::apply(
        &mut r,
        Change::Choose {
            subclass: Subclass::Thief,
        },
    )
    .unwrap();
    r.inventory = c.inventory.clone();
    r.inventory[3].attuned = true;
    assert!(r.validate().is_ok());
    assert_eq!(r.derived().inventory.attunement_capacity, 4);
    let old = r.clone();
    assert!(
        r.set_progression(Progression {
            level: 12,
            experience: 0
        })
        .is_err()
    );
    assert_eq!(r, old);
    assert!(
        subclasses::apply(
            &mut r,
            Change::Remove {
                subclass: Subclass::Thief
            }
        )
        .is_err()
    );
    r.inventory[3].attuned = false;
    subclasses::apply(
        &mut r,
        Change::Remove {
            subclass: Subclass::Thief,
        },
    )
    .unwrap();
    r.set_progression(Progression {
        level: 12,
        experience: 0,
    })
    .unwrap();
    let mut multi = hero(Class::Fighter);
    allocate(
        &mut multi,
        Progression {
            level: 14,
            experience: 0,
        },
        vec![ClassLevel {
            class: Class::Rogue,
            level: 13,
        }],
    )
    .unwrap();
    subclasses::apply(
        &mut multi,
        Change::Choose {
            subclass: Subclass::Thief,
        },
    )
    .unwrap();
    multi.inventory = old.inventory;
    assert!(multi.validate().is_ok());
    assert!(
        allocate(
            &mut multi,
            Progression {
                level: 14,
                experience: 0
            },
            vec![ClassLevel {
                class: Class::Rogue,
                level: 12
            }]
        )
        .is_err()
    );
}
