use std::error::Error;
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
    let ledger = wayfarer_server::Ledger::new(rusqlite::Connection::open(path)?, &auth)?;
    let listener = tokio::net::TcpListener::bind(address).await?;
    println!(
        "Wayfarer local snapshot service: http://{}",
        listener.local_addr()?
    );
    axum::serve(listener, wayfarer_server::router(ledger)).await?;
    Ok(())
}
