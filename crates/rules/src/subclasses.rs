//! SRD 5.2.1 subclass reference and persistent choices. Features are
//! descriptive at this milestone; selection does not modify combat statistics.
use crate::{Character, Class, Error};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[repr(u8)]
pub enum Subclass {
    Berserker,
    Lore,
    Life,
    Land,
    Champion,
    OpenHand,
    Devotion,
    Hunter,
    Thief,
    Draconic,
    Fiend,
    Evoker,
}
#[derive(Debug, Serialize)]
pub struct Feature {
    pub level: u8,
    pub name: &'static str,
    pub summary: &'static str,
    pub page: u8,
}
#[derive(Debug, Serialize)]
pub struct Definition {
    pub id: Subclass,
    pub class: Class,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub name: &'static str,
    #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
    pub features: &'static [Feature],
}
#[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
macro_rules! feature {
    ($level:literal,$name:literal,$summary:literal,$page:literal) => {
        Feature {
            level: $level,
            name: $name,
            summary: $summary,
            page: $page,
        }
    };
}
macro_rules! subclass {
    ($id:ident,$class:ident,$name:literal,$($feature:expr),+ $(,)?) => {
        Definition {
            id:Subclass::$id, class:Class::$class,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            name:$name,
            #[cfg(not(all(target_arch = "wasm32", feature = "web-catalog-assets")))]
            features:&[$($feature),+],
        }
    };
}
/// Original condensed descriptions of the licensed SRD; page numbers are
/// printed SRD 5.2.1 pages. Choices and effects still require GM adjudication.
pub const CATALOG: &[Definition] = &[
    subclass!(
        Berserker,
        Barbarian,
        "Path of the Berserker",
        feature!(
            3,
            "Frenzy",
            "Raging Reckless Attack adds damage to your first Strength-based hit on your turn.",
            30
        ),
        feature!(
            6,
            "Mindless Rage",
            "Rage prevents and ends the Charmed and Frightened conditions.",
            30
        ),
        feature!(
            10,
            "Retaliation",
            "React with a melee attack when damaged by a nearby creature.",
            30
        ),
        feature!(
            14,
            "Intimidating Presence",
            "Frighten selected nearby creatures with a bonus action and a Wisdom save; Rage can restore the use.",
            30
        )
    ),
    subclass!(
        Lore,
        Bard,
        "College of Lore",
        feature!(
            3,
            "Bonus Proficiencies",
            "Choose three additional skill proficiencies.",
            35
        ),
        feature!(
            3,
            "Cutting Words",
            "React by spending Bardic Inspiration to reduce a nearby creature’s damage, successful check or attack roll.",
            35
        ),
        feature!(
            6,
            "Magical Discoveries",
            "Choose two always-prepared spells from Cleric, Druid or Wizard lists within your available spell levels.",
            35
        ),
        feature!(
            14,
            "Peerless Skill",
            "Use Bardic Inspiration to improve a failed ability check or attack; keep the use if it still fails.",
            35
        )
    ),
    subclass!(
        Life,
        Cleric,
        "Life Domain",
        feature!(
            3,
            "Disciple of Life",
            "Slot-based healing spells restore additional HP equal to the spell slot level plus two on the casting turn.",
            40
        ),
        feature!(
            3,
            "Life Domain Spells",
            "Gain always-prepared domain spells at Cleric levels 3, 5, 7 and 9.",
            40
        ),
        feature!(
            3,
            "Preserve Life",
            "Spend Channel Divinity to share healing among nearby Bloodied creatures, up to half their maximum HP.",
            40
        ),
        feature!(
            6,
            "Blessed Healer",
            "Slot-based healing of other creatures also restores your HP.",
            40
        ),
        feature!(
            17,
            "Supreme Healing",
            "Use maximum healing die values for spells and Channel Divinity.",
            40
        )
    ),
    subclass!(
        Land,
        Druid,
        "Circle of the Land",
        feature!(
            3,
            "Circle of the Land Spells",
            "Choose arid, polar, temperate or tropical land after a long rest for its prepared spells.",
            46
        ),
        feature!(
            3,
            "Land’s Aid",
            "Spend Wild Shape to deal area necrotic damage and heal one creature; scales at levels 10 and 14.",
            46
        ),
        feature!(
            6,
            "Natural Recovery",
            "Cast a prepared Circle spell without a slot once per long rest and recover limited spell slots after a short rest.",
            46
        ),
        feature!(
            10,
            "Nature’s Ward",
            "Poisoned immunity and damage resistance tied to the chosen land type.",
            46
        ),
        feature!(
            14,
            "Nature’s Sanctuary",
            "Spend Wild Shape to create a movable protective area granting cover and resistance.",
            46
        )
    ),
    subclass!(
        Champion,
        Fighter,
        "Champion",
        feature!(
            3,
            "Improved Critical",
            "Weapon and Unarmed Strike attacks can score a critical hit on 19 or 20.",
            49
        ),
        feature!(
            3,
            "Remarkable Athlete",
            "Advantage on initiative and Athletics; movement after a critical can avoid opportunity attacks.",
            49
        ),
        feature!(
            7,
            "Additional Fighting Style",
            "Choose another Fighting Style feat.",
            49
        ),
        feature!(
            10,
            "Heroic Warrior",
            "Gain Heroic Inspiration when starting a combat turn without it.",
            49
        ),
        feature!(
            15,
            "Superior Critical",
            "Weapon and Unarmed Strike attacks can score a critical hit on 18–20.",
            49
        ),
        feature!(
            18,
            "Survivor",
            "Improved death saves and turn-start healing when Bloodied with at least 1 HP.",
            49
        )
    ),
    subclass!(
        OpenHand,
        Monk,
        "Warrior of the Open Hand",
        feature!(
            3,
            "Open Hand Technique",
            "Flurry of Blows hits can prevent opportunity attacks, push or knock targets prone.",
            52
        ),
        feature!(
            6,
            "Wholeness of Body",
            "Limited bonus-action self-healing using a Martial Arts die and Wisdom.",
            52
        ),
        feature!(
            11,
            "Fleet Step",
            "Use Step of the Wind after another bonus action.",
            52
        ),
        feature!(
            17,
            "Quivering Palm",
            "Spend Focus on an unarmed hit to set up vibrations, then end them to force a Constitution save against Force damage.",
            52
        )
    ),
    subclass!(
        Devotion,
        Paladin,
        "Oath of Devotion",
        feature!(
            3,
            "Oath of Devotion Spells",
            "Gain always-prepared oath spells at Paladin levels 3, 5, 9, 13 and 17.",
            56
        ),
        feature!(
            3,
            "Sacred Weapon",
            "Channel Divinity empowers a held melee weapon with Charisma-based attack bonus and an optional radiant damage type.",
            56
        ),
        feature!(
            7,
            "Aura of Devotion",
            "Protect yourself and allies in Aura of Protection from the Charmed condition.",
            56
        ),
        feature!(
            15,
            "Smite of Protection",
            "Casting Divine Smite briefly grants Half Cover within your Aura of Protection.",
            57
        ),
        feature!(
            20,
            "Holy Nimbus",
            "Imbue the aura with sunlight, radiant damage and advantage on saves forced by Fiends or Undead for ten minutes.",
            57
        )
    ),
    subclass!(
        Hunter,
        Ranger,
        "Hunter",
        feature!(
            3,
            "Hunter’s Lore",
            "Learn immunities, resistances and vulnerabilities of a creature marked by Hunter’s Mark.",
            61
        ),
        feature!(
            3,
            "Hunter’s Prey",
            "Choose Colossus Slayer or Horde Breaker; change the option after a short or long rest.",
            61
        ),
        feature!(
            7,
            "Defensive Tactics",
            "Choose Escape the Horde or Multiattack Defense; change the option after a rest.",
            61
        ),
        feature!(
            11,
            "Superior Hunter’s Prey",
            "Share Hunter’s Mark extra damage with a nearby second creature once per turn.",
            61
        ),
        feature!(
            15,
            "Superior Hunter’s Defense",
            "React to damage to gain resistance to that damage type until the current turn ends.",
            61
        )
    ),
    subclass!(
        Thief,
        Rogue,
        "Thief",
        feature!(
            3,
            "Fast Hands",
            "Bonus-action options for Sleight of Hand, tools, object use and eligible magic items.",
            64
        ),
        feature!(
            3,
            "Second-Story Work",
            "Climbing speed equals your speed; Dexterity can determine jump distance.",
            64
        ),
        feature!(
            9,
            "Supreme Sneak",
            "A Cunning Strike option can preserve hiding after an attack from cover.",
            64
        ),
        feature!(
            13,
            "Use Magic Device",
            "Additional attunement capacity, chance to preserve item charges and spell-scroll use.",
            64
        ),
        feature!(
            17,
            "Thief’s Reflexes",
            "Take an additional turn during the first round of combat.",
            64
        )
    ),
    subclass!(
        Draconic,
        Sorcerer,
        "Draconic Sorcery",
        feature!(
            3,
            "Draconic Resilience",
            "Increased HP maximum and a Dexterity-plus-Charisma unarmored AC calculation.",
            69
        ),
        feature!(
            3,
            "Draconic Spells",
            "Gain always-prepared spells at Sorcerer levels 3, 5, 7 and 9.",
            70
        ),
        feature!(
            6,
            "Elemental Affinity",
            "Choose a damage type, gain resistance and add Charisma to one corresponding spell damage roll.",
            70
        ),
        feature!(
            14,
            "Dragon Wings",
            "Summon wings for flight for one hour, with an optional Sorcery Point recharge.",
            70
        ),
        feature!(
            18,
            "Dragon Companion",
            "Modify Summon Dragon to omit its material component and optionally concentration, with a limited free casting.",
            70
        )
    ),
    subclass!(
        Fiend,
        Warlock,
        "Fiend Patron",
        feature!(
            3,
            "Dark One’s Blessing",
            "Gain temporary HP when a nearby enemy falls to zero HP or you defeat one.",
            76
        ),
        feature!(
            3,
            "Fiend Spells",
            "Gain always-prepared patron spells at Warlock levels 3, 5, 7 and 9.",
            76
        ),
        feature!(
            6,
            "Dark One’s Own Luck",
            "Limited d10 bonus to an ability check or saving throw after seeing the roll.",
            76
        ),
        feature!(
            10,
            "Fiendish Resilience",
            "Choose a non-Force damage resistance after a short or long rest.",
            76
        ),
        feature!(
            14,
            "Hurl Through Hell",
            "On a hit, force a Charisma save against temporary removal and psychic damage for non-Fiends; limited uses.",
            76
        )
    ),
    subclass!(
        Evoker,
        Wizard,
        "Evoker",
        feature!(
            3,
            "Evocation Savant",
            "Add eligible Evocation spells to your spellbook for free at level 3 and later spell-slot-level gains.",
            82
        ),
        feature!(
            3,
            "Potent Cantrip",
            "Damaging cantrips can deal half damage on a miss or successful save.",
            82
        ),
        feature!(
            6,
            "Sculpt Spells",
            "Protect selected creatures from your Evocation spells.",
            82
        ),
        feature!(
            10,
            "Empowered Evocation",
            "Add Intelligence modifier to one Wizard Evocation spell damage roll.",
            82
        ),
        feature!(
            14,
            "Overchannel",
            "Maximize damage on a level 1–5 damaging Wizard spell; repeated uses before a long rest inflict increasing necrotic damage.",
            82
        )
    ),
];
impl Subclass {
    pub fn definition(self) -> &'static Definition {
        &CATALOG[self as usize]
    }
}
fn unavailable(c: &Character, class: Class, prior: &[Subclass]) -> bool {
    c.class_level(class) < 3 || prior.iter().any(|old| old.definition().class == class)
}
pub(crate) fn available(c: &Character) -> Vec<Subclass> {
    CATALOG
        .iter()
        .filter(|d| !unavailable(c, d.class, &c.subclasses))
        .map(|d| d.id)
        .collect()
}
pub(crate) fn validate(c: &Character) -> Result<(), Error> {
    for (i, choice) in c.subclasses.iter().enumerate() {
        let class = choice.definition().class;
        if unavailable(c, class, &c.subclasses[..i]) {
            return Err(invalid!(
                "Choose at most one subclass per class with at least three class levels",
            ));
        }
    }
    Ok(())
}
#[derive(Debug, Deserialize)]
#[cfg_attr(
    not(all(target_arch = "wasm32", feature = "web-catalog-assets")),
    serde(tag = "operation")
)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    Choose { subclass: Subclass },
    Remove { subclass: Subclass },
}
pub fn apply(c: &mut Character, change: Change) -> Result<(), Error> {
    c.validate()?;
    let mut next = c.clone();
    match change {
        Change::Choose { subclass } => next.subclasses.push(subclass),
        Change::Remove { subclass } => {
            let index = next
                .subclasses
                .iter()
                .position(|&s| s == subclass)
                .ok_or(invalid!("Subclass not selected"))?;
            next.subclasses.remove(index);
        }
    }
    next.validate()?;
    *c = next;
    Ok(())
}
