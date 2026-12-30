use std::error::Error;
fn optional_setting(name: &str) -> Result<Option<String>, Box<dyn Error>> {
    match std::env::var(name) {
        Ok(value) => Ok(Some(value)),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(_) => Err("Player configuration must be valid UTF-8".into()),
    }
}
#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let auth = std::env::var("WAYFARER_TOKEN")?;
    let path = std::env::var("WAYFARER_DB").unwrap_or_else(|_| "wayfarer.sqlite3".into());
    let address = std::net::SocketAddr::from((
        [127, 0, 0, 1],
        std::env::var("WAYFARER_PORT")
            .unwrap_or_else(|_| "8765".into())
            .parse::<u16>()?,
    ));
    let player_token = optional_setting("WAYFARER_PLAYER_TOKEN")?;
    let player_campaign = optional_setting("WAYFARER_PLAYER_CAMPAIGN")?;
    let player_character = optional_setting("WAYFARER_PLAYER_CHARACTER")?;
    let player_map = optional_setting("WAYFARER_PLAYER_MAP")?;
    let ledger = wayfarer_server::Ledger::new(rusqlite::Connection::open(path)?, &auth)?
        .configure_player(
            player_token.as_deref(),
            player_campaign.as_deref(),
            player_character.as_deref(),
            player_map.as_deref(),
        )?;
    let listener = tokio::net::TcpListener::bind(address).await?;
    println!(
        "Wayfarer local snapshot service: http://{}",
        listener.local_addr()?
    );
    axum::serve(listener, wayfarer_server::router(ledger)).await?;
    Ok(())
}
