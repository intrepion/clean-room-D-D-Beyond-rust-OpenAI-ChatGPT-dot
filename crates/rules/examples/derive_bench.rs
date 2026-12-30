use std::{hint::black_box, time::Instant};
use wayfarer_rules::{Character, Class};
fn main() {
    let c = Character::new(
        "Mira".into(),
        Class::Fighter,
        "Human".into(),
        "Wanderer".into(),
        [15, 14, 13, 12, 10, 8],
    )
    .unwrap();
    let start = Instant::now();
    let mut digest = 0i64;
    for _ in 0..1_000_000 {
        let d = black_box(&c).derived();
        digest += i64::from(black_box(d).max_hp);
    }
    assert_eq!(digest, 11_000_000);
    println!(
        "1,000,000 derived sheets: {:?}; digest {digest}",
        start.elapsed()
    );
}
