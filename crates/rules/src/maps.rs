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

compact_record! {
pub struct Token {
    pub id: u32,
    pub name: String,
    pub x: u8,
    pub y: u8,
    pub size: u8,
    pub color: TokenColor,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub participant: Option<u32>,
    #[serde(default, skip_serializing_if = "crate::false_value")]
    pub shared: bool,
}
}

compact_record! {
pub struct TacticalMap {
    pub id: u32,
    pub name: String,
    pub width: u8,
    pub height: u8,
    pub feet: u8,
    /// Row-major: 0 floor, 1 wall, 2 water, 3 difficult terrain.
    pub terrain: Vec<u8>,
    pub tokens: Vec<Token>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub encounter: Option<u32>,
    /// Empty = all squares revealed; true = concealed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fog: Vec<bool>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub overlays: Vec<MapOverlay>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub undo_cell: Option<MapCellUndo>,
}
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct MapOverlay {
    pub cell: u16,
    pub obstacle: bool,
    pub elevation: i16,
}
impl MapOverlay {
    fn valid(self, len: usize) -> bool {
        usize::from(self.cell) < len && (-1000..=1000).contains(&self.elevation)
    }
    fn present(self) -> bool {
        self.obstacle || self.elevation != 0
    }
}
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct MapCellUndo {
    pub terrain: u8,
    pub layer: MapOverlay,
}
fn dimensions(width: u8, height: u8, feet: u8) -> Result<(), Error> {
    if !(4..=40).contains(&width) || !(4..=40).contains(&height) || !(1..=100).contains(&feet) {
        return Err(invalid!("Map dimensions or scale outside bounds"));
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
                return Err(invalid!("Map text layout exceeds 1680 bytes"));
            }
            let mut cells = Vec::new();
            let rows = layout.lines().collect::<Vec<_>>();
            if rows.len() != usize::from(height) {
                return Err(invalid!("Map layout must match grid height"));
            }
            for row in rows {
                if row.len() != usize::from(width) {
                    return Err(invalid!("Map layout must match grid width"));
                }
                for byte in row.bytes() {
                    cells.push(match byte {
                        b'.' => 0,
                        b'#' => 1,
                        b'~' => 2,
                        b':' => 3,
                        _ => return Err(invalid!("Map layout contains an unknown tile")),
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
            encounter: None,
            fog: Vec::new(),
            overlays: Vec::new(),
            undo_cell: None,
        })
    }
    pub(crate) fn validate(&self, mut valid_id: impl FnMut(u32) -> bool) -> Result<(), Error> {
        dimensions(self.width, self.height, self.feet)?;
        if !crate::text_ok(&self.name, 80)
            || self.terrain.len() != usize::from(self.width) * usize::from(self.height)
            || self.terrain.iter().any(|t| *t > 3)
            || self.tokens.len() > 30
            || (!self.fog.is_empty() && self.fog.len() != self.terrain.len())
        {
            return Err(invalid!("Invalid map or terrain"));
        }
        if self.overlays.len() > self.terrain.len()
            || self
                .overlays
                .iter()
                .any(|o| !o.valid(self.terrain.len()) || !o.present())
            || self
                .overlays
                .windows(2)
                .any(|pair| pair[0].cell >= pair[1].cell)
            || self
                .undo_cell
                .is_some_and(|u| u.terrain > 3 || !u.layer.valid(self.terrain.len()))
        {
            return Err(invalid!("Invalid map overlay or cell undo"));
        }
        let mut occupied = BTreeSet::new();
        for token in &self.tokens {
            if !valid_id(token.id)
                || !crate::text_ok(&token.name, 80)
                || !(1..=4).contains(&token.size)
                || u16::from(token.x) + u16::from(token.size) > u16::from(self.width)
                || u16::from(token.y) + u16::from(token.size) > u16::from(self.height)
            {
                return Err(invalid!("Invalid map token or footprint outside grid",));
            }
            for y in token.y..token.y + token.size {
                for x in token.x..token.x + token.size {
                    if !occupied.insert((x, y)) {
                        return Err(invalid!("Map token footprints overlap"));
                    }
                }
            }
        }
        Ok(())
    }
    pub(crate) fn validate_links(
        &self,
        encounters: &[crate::campaign::Encounter],
    ) -> Result<(), Error> {
        let linked = self
            .encounter
            .map(|id| {
                encounters
                    .iter()
                    .find(|e| e.id == id)
                    .ok_or(invalid!("Unknown linked encounter"))
            })
            .transpose()?;
        let mut seen = BTreeSet::new();
        for token in &self.tokens {
            if let Some(id) = token.participant {
                let e = linked.ok_or(invalid!("Link a map encounter first"))?;
                if !e.participants.iter().any(|p| p.id == id) || !seen.insert(id) {
                    return Err(invalid!("Invalid or duplicate linked participant"));
                }
            }
        }
        Ok(())
    }
    pub(crate) fn link_encounter(&mut self, encounter: Option<u32>) {
        if self.encounter != encounter {
            self.encounter = encounter;
            for token in &mut self.tokens {
                token.participant = None;
            }
        }
    }
    pub(crate) fn set_fog(&mut self, cell: Option<[u8; 2]>, hidden: bool) -> Result<(), Error> {
        if let Some([x, y]) = cell {
            if x >= self.width || y >= self.height {
                return Err(invalid!("Fog square outside grid"));
            }
            if self.fog.is_empty() {
                self.fog = vec![false; self.terrain.len()];
            }
            let index = usize::from(y) * usize::from(self.width) + usize::from(x);
            *self
                .fog
                .get_mut(index)
                .ok_or(invalid!("Malformed fog mask"))? = hidden;
        } else if hidden {
            self.fog = vec![true; self.terrain.len()];
        } else {
            self.fog.clear();
        }
        Ok(())
    }
    fn hidden(&self, index: usize) -> bool {
        self.fog.get(index).copied().unwrap_or(false)
    }
    pub(crate) fn player_view(&self) -> PlayerMap {
        let terrain = self
            .terrain
            .iter()
            .enumerate()
            .map(|(i, &tile)| if self.hidden(i) { 4 } else { tile })
            .collect();
        let tokens = self
            .tokens
            .iter()
            .filter(|t| {
                t.shared
                    && (t.y..t.y + t.size).all(|y| {
                        (t.x..t.x + t.size).all(|x| {
                            !self.hidden(usize::from(y) * usize::from(self.width) + usize::from(x))
                        })
                    })
            })
            .map(|t| PlayerToken {
                name: t.name.clone(),
                x: t.x,
                y: t.y,
                size: t.size,
                color: t.color,
            })
            .collect();
        PlayerMap {
            format: "wayfarer-player-map",
            version: 1,
            width: self.width,
            height: self.height,
            feet: self.feet,
            terrain,
            tokens,
            overlays: self
                .overlays
                .iter()
                .copied()
                .filter(|o| !self.hidden(usize::from(o.cell)))
                .collect(),
        }
    }
    fn cell_index(&self, x: u8, y: u8) -> u16 {
        u16::from(y) * u16::from(self.width) + u16::from(x)
    }
    fn cell_state(&self, cell: u16) -> Result<MapCellUndo, Error> {
        Ok(MapCellUndo {
            terrain: *self
                .terrain
                .get(usize::from(cell))
                .ok_or(invalid!("Malformed map terrain"))?,
            layer: self
                .overlays
                .iter()
                .find(|o| o.cell == cell)
                .copied()
                .unwrap_or(MapOverlay {
                    cell,
                    obstacle: false,
                    elevation: 0,
                }),
        })
    }
    fn write_cell(&mut self, state: MapCellUndo) {
        self.terrain[usize::from(state.layer.cell)] = state.terrain;
        match self
            .overlays
            .binary_search_by_key(&state.layer.cell, |o| o.cell)
        {
            Ok(i) if state.layer.present() => self.overlays[i] = state.layer,
            Ok(i) => {
                self.overlays.remove(i);
            }
            Err(i) if state.layer.present() => self.overlays.insert(i, state.layer),
            Err(_) => {}
        }
    }
    fn change_cell(&mut self, before: MapCellUndo, state: MapCellUndo) {
        if before != state {
            self.write_cell(state);
            self.undo_cell = Some(before);
        }
    }
    pub(crate) fn paint(&mut self, x: u8, y: u8, tile: u8) -> Result<(), Error> {
        if x >= self.width || y >= self.height || tile > 3 {
            return Err(invalid!("Invalid map tile or coordinate"));
        }
        let before = self.cell_state(self.cell_index(x, y))?;
        let mut state = before;
        state.terrain = tile;
        self.change_cell(before, state);
        Ok(())
    }
    pub(crate) fn set_overlay(
        &mut self,
        x: u8,
        y: u8,
        obstacle: bool,
        elevation: i16,
    ) -> Result<(), Error> {
        if x >= self.width || y >= self.height || !(-1000..=1000).contains(&elevation) {
            return Err(invalid!("Invalid map overlay coordinate or elevation"));
        }
        let before = self.cell_state(self.cell_index(x, y))?;
        let mut state = before;
        state.layer.obstacle = obstacle;
        state.layer.elevation = elevation;
        self.change_cell(before, state);
        Ok(())
    }
    pub(crate) fn undo_cell(&mut self) -> Result<(), Error> {
        let previous = self
            .undo_cell
            .take()
            .ok_or(invalid!("No map cell edit to undo"))?;
        self.cell_state(previous.layer.cell)?;
        self.write_cell(previous);
        Ok(())
    }
    pub(crate) fn token(&mut self, id: u32) -> Result<&mut Token, Error> {
        self.tokens
            .iter_mut()
            .find(|t| t.id == id)
            .ok_or(invalid!("Unknown map token"))
    }
}

/// View-only projection: no campaign, map or encounter IDs, private map name,
/// initiative, hidden tokens or hidden terrain are ever serialized.
#[derive(Debug, Serialize)]
pub struct PlayerMap {
    format: &'static str,
    version: u8,
    width: u8,
    height: u8,
    feet: u8,
    terrain: Vec<u8>,
    tokens: Vec<PlayerToken>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    overlays: Vec<MapOverlay>,
}
#[derive(Debug, Serialize)]
struct PlayerToken {
    name: String,
    x: u8,
    y: u8,
    size: u8,
    color: TokenColor,
}
