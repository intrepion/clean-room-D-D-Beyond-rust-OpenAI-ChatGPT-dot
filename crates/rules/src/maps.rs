//! Bounded local tactical maps. Terrain is descriptive; tokens are manually placed.
use crate::Error;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TokenColor {
    Ally,
    Enemy,
    Neutral,
    Object,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Token {
    pub id: u32,
    pub name: String,
    pub x: u8,
    pub y: u8,
    pub size: u8,
    pub color: TokenColor,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct TacticalMap {
    pub id: u32,
    pub name: String,
    pub width: u8,
    pub height: u8,
    pub feet: u8,
    /// Row-major: 0 floor, 1 wall, 2 water, 3 difficult terrain.
    pub terrain: Vec<u8>,
    pub tokens: Vec<Token>,
}
fn dimensions(width: u8, height: u8, feet: u8) -> Result<(), Error> {
    if !(4..=40).contains(&width) || !(4..=40).contains(&height) || !(1..=100).contains(&feet) {
        return Err(Error::Invalid("Map dimensions or scale outside bounds"));
    }
    Ok(())
}
impl TacticalMap {
    pub(crate) fn new(
        id: u32,
        name: String,
        width: u8,
        height: u8,
        feet: u8,
        layout: &str,
    ) -> Result<Self, Error> {
        dimensions(width, height, feet)?;
        let terrain = if layout.is_empty() {
            vec![0; usize::from(width) * usize::from(height)]
        } else {
            if layout.len() > 1680 {
                return Err(Error::Invalid("Map text layout exceeds 1680 bytes"));
            }
            let mut cells = Vec::new();
            let rows = layout.lines().collect::<Vec<_>>();
            if rows.len() != usize::from(height) {
                return Err(Error::Invalid("Map layout must match grid height"));
            }
            for row in rows {
                if row.len() != usize::from(width) {
                    return Err(Error::Invalid("Map layout must match grid width"));
                }
                for byte in row.bytes() {
                    cells.push(match byte {
                        b'.' => 0,
                        b'#' => 1,
                        b'~' => 2,
                        b':' => 3,
                        _ => return Err(Error::Invalid("Map layout contains an unknown tile")),
                    });
                }
            }
            cells
        };
        Ok(Self {
            id,
            name,
            width,
            height,
            feet,
            terrain,
            tokens: Vec::new(),
        })
    }
    pub(crate) fn validate(&self, mut valid_id: impl FnMut(u32) -> bool) -> Result<(), Error> {
        dimensions(self.width, self.height, self.feet)?;
        if !crate::text_ok(&self.name, 80)
            || self.terrain.len() != usize::from(self.width) * usize::from(self.height)
            || self.terrain.iter().any(|t| *t > 3)
            || self.tokens.len() > 30
        {
            return Err(Error::Invalid("Invalid map or terrain"));
        }
        let mut occupied = BTreeSet::new();
        for token in &self.tokens {
            if !valid_id(token.id)
                || !crate::text_ok(&token.name, 80)
                || !(1..=4).contains(&token.size)
                || u16::from(token.x) + u16::from(token.size) > u16::from(self.width)
                || u16::from(token.y) + u16::from(token.size) > u16::from(self.height)
            {
                return Err(Error::Invalid(
                    "Invalid map token or footprint outside grid",
                ));
            }
            for y in token.y..token.y + token.size {
                for x in token.x..token.x + token.size {
                    if !occupied.insert((x, y)) {
                        return Err(Error::Invalid("Map token footprints overlap"));
                    }
                }
            }
        }
        Ok(())
    }
    pub(crate) fn paint(&mut self, x: u8, y: u8, tile: u8) -> Result<(), Error> {
        if x >= self.width || y >= self.height || tile > 3 {
            return Err(Error::Invalid("Invalid map tile or coordinate"));
        }
        let index = usize::from(y) * usize::from(self.width) + usize::from(x);
        *self
            .terrain
            .get_mut(index)
            .ok_or(Error::Invalid("Malformed map terrain"))? = tile;
        Ok(())
    }
    pub(crate) fn token(&mut self, id: u32) -> Result<&mut Token, Error> {
        self.tokens
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or(Error::Invalid("Unknown map token"))
    }
}
