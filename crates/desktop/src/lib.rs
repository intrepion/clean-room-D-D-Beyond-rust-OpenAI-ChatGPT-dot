//! Native display model, no graphics or platform dependencies.
use wayfarer_rules::{Error, MAX_DOCUMENT, collection::Collection};
const PAGE_ROWS: usize = 11;
const LINE_COLUMNS: usize = 40;
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
enum Section {
    #[default]
    Sheet,
    Resources,
    Campaigns,
}
pub struct LedgerView {
    pub collection: Collection,
    section: Section,
    page: usize,
}
impl LedgerView {
    pub fn load(bytes: &[u8]) -> Result<Self, Error> {
        if bytes.len() > MAX_DOCUMENT {
            return Err(Error::Invalid("Ledger too large"));
        }
        let collection: Collection =
            serde_json::from_slice(bytes).map_err(|_| Error::Invalid("Invalid collection JSON"))?;
        collection.validate()?;
        Ok(Self {
            collection,
            section: Section::Sheet,
            page: 0,
        })
    }
    fn content(&self) -> Vec<String> {
        let Some(entry) = self
            .collection
            .characters
            .iter()
            .find(|e| Some(e.id) == self.collection.active)
        else {
            return vec!["No characters in this collection.".into()];
        };
        let c = &entry.character;
        let d = c.derived();
        let mut lines = vec![c.name.clone()];
        match self.section {
            Section::Sheet => {
                lines.extend([
                    format!(
                        "{:?} · level {} · {}",
                        c.class, c.progression.level, c.ancestry
                    ),
                    format!(
                        "HP {} / {}   AC {}   Initiative {:+}",
                        c.hp, d.max_hp, d.ac, d.initiative
                    ),
                    format!(
                        "Proficiency {:+} · Passive {}",
                        d.proficiency, d.passive_perception
                    ),
                ]);
                for (index, label) in ["STR", "DEX", "CON", "INT", "WIS", "CHA"]
                    .iter()
                    .enumerate()
                {
                    lines.push(format!(
                        "{label} {} ({:+})   Save {:+}",
                        c.scores[index], d.modifiers[index], d.saves[index]
                    ));
                }
            }
            Section::Resources => {
                lines.push(format!(
                    "HP {}/{} · Temp {}",
                    c.hp, d.max_hp, c.combat.temporary_hp
                ));
                lines.push(if c.secondary_classes.is_empty() {
                    format!(
                        "Hit Dice {}/{} d{}",
                        d.hit_dice_remaining, c.progression.level, d.hit_die
                    )
                } else {
                    "Multiclass Hit Dice: track mixed manually".into()
                });
                lines.push(format!(
                    "Heroic inspiration: {}",
                    if c.combat.heroic_inspiration {
                        "yes"
                    } else {
                        "no"
                    }
                ));
                if let Some(spells) = d.spellcasting {
                    lines.push(format!(
                        "Spell attack {:+} · Save DC {}",
                        spells.casting.attack, spells.casting.dc
                    ));
                    lines.push(
                        if spells.casting.pact {
                            "Pact Magic slots"
                        } else {
                            "Ordinary spell slots"
                        }
                        .into(),
                    );
                    for (index, total) in spells.casting.slots.iter().enumerate() {
                        if *total > 0 {
                            lines.push(format!(
                                "L{}: {}/{}",
                                index + 1,
                                spells.remaining[index],
                                total
                            ))
                        }
                    }
                } else {
                    lines.push("No calculated spell slots".into());
                }
                if let Some(plan) = d.multiclass_slots {
                    lines.push("Multiclass slot capacity".into());
                    lines.push("Secondary spells and other pool manual".into());
                    for (kind, slots) in [("Ordinary", plan.regular), ("Pact", plan.pact)] {
                        for (i, n) in slots.iter().enumerate() {
                            if *n > 0 {
                                lines.push(format!("{kind} L{} total: {n}", i + 1));
                            }
                        }
                    }
                }
                if c.combat.features.is_empty() {
                    lines.push("No tracked features".into());
                }
                for resource in &c.combat.features {
                    lines.push(format!(
                        "{}: {}/{}",
                        resource.name, resource.remaining, resource.maximum
                    ));
                }
                if d.attacks.is_empty() {
                    lines.push("No configured attacks".into());
                }
                for a in &d.attacks {
                    let damage = if a.count == 0 {
                        format!("{}{:+}", a.flat, a.damage_bonus)
                    } else {
                        format!(
                            "{}d{}{}",
                            a.count,
                            a.sides,
                            format_args!("{:+}", a.damage_bonus)
                        )
                    };
                    lines.push(format!(
                        "{} {:+} · {} {}",
                        a.name, a.attack_bonus, damage, a.damage_type
                    ));
                }
            }
            Section::Campaigns => {
                let mut linked = 0;
                for campaign in &self.collection.campaigns.campaigns {
                    if campaign
                        .party
                        .iter()
                        .any(|m| m.character_id == Some(entry.id))
                    {
                        linked += 1;
                        lines.push(campaign.name.clone());
                        let brief = campaign
                            .prep
                            .as_ref()
                            .map(|p| p.brief.as_str())
                            .unwrap_or_default();
                        if brief.is_empty() {
                            lines.push("No player brief saved.".into())
                        } else {
                            lines.extend(brief.lines().map(str::to_owned));
                        }
                    }
                }
                if linked == 0 {
                    lines.push("No linked campaigns.".into());
                }
            }
        }
        // Short Unicode character chunks fit the minimum window and preserve
        // long player briefs without including private campaign records.
        lines
            .into_iter()
            .flat_map(|line| {
                let chars: Vec<_> = line.chars().collect();
                chars
                    .chunks(LINE_COLUMNS)
                    .map(|part| part.iter().collect::<String>())
                    .collect::<Vec<_>>()
            })
            .collect()
    }
    pub fn lines(&self) -> Vec<String> {
        let content = self.content();
        let count = content.len().div_ceil(PAGE_ROWS).max(1);
        let section = match self.section {
            Section::Sheet => "Character sheet",
            Section::Resources => "At-table resources",
            Section::Campaigns => "Linked campaign briefs",
        };
        let mut lines = vec![
            "WAYFARER LEDGER".into(),
            format!("{section} · {}/{}", self.page + 1, count),
            String::new(),
        ];
        lines.extend(
            content
                .into_iter()
                .skip(self.page * PAGE_ROWS)
                .take(PAGE_ROWS),
        );
        lines.extend([
            "←/→ character · Tab view · ↑/↓ page".into(),
            "R roll d20 · Esc close · Read only".into(),
            "SRD 5.2.1 · CC BY 4.0".into(),
            "dndbeyond.com/srd".into(),
        ]);
        lines
    }
    pub fn cycle_section(&mut self) {
        self.section = match self.section {
            Section::Sheet => Section::Resources,
            Section::Resources => Section::Campaigns,
            Section::Campaigns => Section::Sheet,
        };
        self.page = 0;
    }
    pub fn navigate_page(&mut self, forward: bool) {
        let count = self.content().len().div_ceil(PAGE_ROWS).max(1);
        self.page = if forward {
            (self.page + 1) % count
        } else {
            (self.page + count - 1) % count
        };
    }
    pub fn navigate(&mut self, forward: bool) {
        if let Some(index) = self
            .collection
            .characters
            .iter()
            .position(|e| Some(e.id) == self.collection.active)
        {
            let len = self.collection.characters.len();
            let n = if forward {
                (index + 1) % len
            } else {
                (index + len - 1) % len
            };
            let id = self.collection.characters[n].id;
            self.collection.active = Some(id);
            self.page = 0;
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use wayfarer_rules::{Character, Class, collection::Change};
    #[test]
    fn read_and_navigate() {
        assert!(LedgerView::load(&vec![0; MAX_DOCUMENT + 1]).is_err());
        assert!(LedgerView::load(b"x").is_err());
        assert!(
            LedgerView::load(br#"{"version":9,"active":null,"characters":[],"next_id":1}"#)
                .is_err()
        );
        let mut c = Collection::default();
        let mut v = LedgerView::load(&serde_json::to_vec(&c).unwrap()).unwrap();
        assert!(v.lines().join(" ").contains("No characters"));
        v.navigate(true);
        for name in ["Mira", "Rowan"] {
            c = c
                .apply(Change::Add {
                    character: Character::new(
                        name.into(),
                        Class::Fighter,
                        "Human".into(),
                        "Wanderer".into(),
                        [15, 14, 13, 12, 10, 8],
                    )
                    .unwrap(),
                })
                .unwrap()
                .collection;
        }
        let mut v = LedgerView::load(&serde_json::to_vec(&c).unwrap()).unwrap();
        assert!(v.lines().join(" ").contains("Rowan"));
        v.navigate(true);
        assert!(v.lines().join(" ").contains("Mira"));
        v.navigate(false);
        assert!(v.lines().join(" ").contains("Rowan"));
    }
    #[test]
    fn multiclass_resource_view_keeps_pact_and_ordinary_capacity_distinct() {
        use wayfarer_rules::progression::{ClassLevel, Progression, allocate};
        let mut c = Character::new(
            "Caster".into(),
            Class::Warlock,
            "Human".into(),
            "Sage".into(),
            [13; 6],
        )
        .unwrap();
        allocate(
            &mut c,
            Progression {
                level: 5,
                experience: 0,
            },
            vec![ClassLevel {
                class: Class::Wizard,
                level: 2,
            }],
        )
        .unwrap();
        let collection = Collection::default()
            .apply(Change::Add { character: c })
            .unwrap()
            .collection;
        let mut view = LedgerView::load(&serde_json::to_vec(&collection).unwrap()).unwrap();
        view.cycle_section();
        let content = view.content().join(" ");
        assert!(content.contains("Pact Magic slots"));
        assert!(content.contains("Pact L2 total: 2"));
        assert!(content.contains("Ordinary L1 total: 3"));
        assert!(content.contains("Secondary spells and other pool manual"));
        assert_eq!(view.collection, collection);
    }
    #[test]
    fn resource_pages_and_linked_briefs_never_render_private_data() {
        use wayfarer_rules::{
            campaign::Change as C,
            combat::{self, FeatureResource, Recharge},
            progression::Progression,
        };
        let mut collection = Collection::default();
        let mut wizard = Character::new(
            "Mira".into(),
            Class::Wizard,
            "Human".into(),
            "Sage".into(),
            [10; 6],
        )
        .unwrap();
        wizard.combat.features = (0..12)
            .map(|i| FeatureResource {
                name: format!("Feature {i}"),
                maximum: 2,
                remaining: 1,
                recharge: Recharge::Manual,
                preset: None,
            })
            .collect();
        wizard.combat.heroic_inspiration = true;
        combat::apply(
            &mut wizard,
            combat::Change::AddAttack {
                attack: combat::Attack {
                    weapon: 0,
                    dexterity: false,
                    versatile: false,
                    training_override: None,
                    magic_bonus: 0,
                    resource: None,
                },
            },
        )
        .unwrap();
        let blowgun = combat::WEAPONS
            .iter()
            .position(|w| w.name == "Blowgun")
            .unwrap();
        combat::apply(
            &mut wizard,
            combat::Change::AddAttack {
                attack: combat::Attack {
                    weapon: blowgun,
                    dexterity: true,
                    versatile: false,
                    training_override: None,
                    magic_bonus: 0,
                    resource: None,
                },
            },
        )
        .unwrap();
        collection = collection
            .apply(Change::Add { character: wizard })
            .unwrap()
            .collection;
        let mut fighter = Character::new(
            "Rowan".into(),
            Class::Fighter,
            "Human".into(),
            "Sage".into(),
            [13; 6],
        )
        .unwrap();
        fighter.progression = Progression {
            level: 2,
            experience: 300,
        };
        fighter
            .secondary_classes
            .push(wayfarer_rules::progression::ClassLevel {
                class: Class::Rogue,
                level: 1,
            });
        collection = collection
            .apply(Change::Add { character: fighter })
            .unwrap()
            .collection;
        for change in [
            C::AddCampaign {
                name: "Lantern Road".into(),
            },
            C::AddPartyMember {
                campaign: 1,
                name: "Mira".into(),
                character_id: Some(1),
            },
            C::SetPrep {
                campaign: 1,
                agenda: "PRIVATE-agenda".into(),
                brief: "Meet at dawn. ".repeat(15),
            },
            C::AddCampaign {
                name: "Second Road".into(),
            },
            C::AddPartyMember {
                campaign: 3,
                name: "Mira".into(),
                character_id: Some(1),
            },
            C::AddCampaign {
                name: "PRIVATE-unlinked".into(),
            },
        ] {
            collection.campaigns.apply(change).unwrap();
        }
        let before = collection.clone();
        let mut view = LedgerView::load(&serde_json::to_vec(&collection).unwrap()).unwrap();
        view.cycle_section();
        assert!(view.lines().join(" ").contains("Multiclass Hit Dice"));
        assert!(view.lines().join(" ").contains("No calculated spell slots"));
        assert!(view.lines().join(" ").contains("No tracked features"));
        assert!(view.lines().join(" ").contains("No configured attacks"));
        view.cycle_section();
        assert!(view.lines().join(" ").contains("No linked campaigns"));
        view.navigate(true);
        assert!(view.lines().join(" ").contains("Lantern Road"));
        let mut content = view.lines().join(" ");
        view.navigate_page(true);
        content.push_str(&view.lines().join(" "));
        view.navigate_page(false);
        assert!(view.lines().join(" ").contains("Lantern Road"));
        assert!(content.contains("Meet at dawn"));
        assert!(content.contains("No player brief saved."));
        assert!(!content.contains("PRIVATE"));
        view.cycle_section();
        assert!(view.lines().join(" ").contains("Character sheet"));
        view.cycle_section();
        assert!(view.lines().join(" ").contains("Spell attack"));
        assert!(view.lines().join(" ").contains("Heroic inspiration: yes"));
        view.navigate_page(true);
        assert!(view.lines().join(" ").contains("Feature 11"));
        assert!(view.lines().join(" ").contains("Club"));
        assert!(view.lines().join(" ").contains("Blowgun"));
        view.navigate_page(false);
        view.navigate(false);
        assert!(view.lines().join(" ").contains("Rowan"));
        assert_eq!(view.collection, before);
        let mut empty =
            LedgerView::load(&serde_json::to_vec(&Collection::default()).unwrap()).unwrap();
        empty.cycle_section();
        empty.navigate_page(true);
        assert!(empty.lines().join(" ").contains("No characters"));
    }
}
