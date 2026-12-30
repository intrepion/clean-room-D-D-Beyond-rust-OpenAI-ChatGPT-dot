//! Native display model, no graphics or platform dependencies.
use wayfarer_rules::{Error, MAX_DOCUMENT, collection::Collection};
pub struct LedgerView {
    pub collection: Collection,
}
impl LedgerView {
    pub fn load(bytes: &[u8]) -> Result<Self, Error> {
        if bytes.len() > MAX_DOCUMENT {
            return Err(Error::Invalid("Ledger too large"));
        }
        let collection: Collection =
            serde_json::from_slice(bytes).map_err(|_| Error::Invalid("Invalid collection JSON"))?;
        collection.validate()?;
        Ok(Self { collection })
    }
    pub fn lines(&self) -> Vec<String> {
        let mut lines = vec![
            "WAYFARER LEDGER".into(),
            "Native character reader".into(),
            String::new(),
        ];
        if let Some(entry) = self
            .collection
            .characters
            .iter()
            .find(|e| Some(e.id) == self.collection.active)
        {
            let c = &entry.character;
            let d = c.derived();
            lines.extend([
                c.name.clone(),
                format!(
                    "{:?} · level {} · {}",
                    c.class, c.progression.level, c.ancestry
                ),
                format!(
                    "HP {} / {}    AC {}    Initiative {:+}",
                    c.hp, d.max_hp, d.ac, d.initiative
                ),
                format!(
                    "Proficiency {:+}    Passive perception {}",
                    d.proficiency, d.passive_perception
                ),
                String::new(),
            ]);
            for (index, label) in ["STR", "DEX", "CON", "INT", "WIS", "CHA"]
                .iter()
                .enumerate()
            {
                lines.push(format!(
                    "{label}  {}  ({:+})   Save {:+}",
                    c.scores[index], d.modifiers[index], d.saves[index]
                ));
            }
        } else {
            lines.push("No characters in this collection.".into())
        }
        lines.extend([
            String::new(),
            format!(
                "{} characters · {} campaigns",
                self.collection.characters.len(),
                self.collection.campaigns.campaigns.len()
            ),
            "Left / Right: change character    R: roll d20".into(),
            "Esc: close".into(),
            "SRD 5.2.1 · CC BY 4.0 · dndbeyond.com/srd".into(),
        ]);
        lines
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
}
