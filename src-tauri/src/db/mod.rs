pub mod backup;
mod game_kind;
pub mod migrations;
mod openings;
pub mod repository;

pub mod repertoire;

pub fn position_key(fen: &str) -> String {
    fen.split_whitespace().take(4).collect::<Vec<_>>().join(" ")
}
