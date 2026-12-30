//! Loopback-only authenticated DM snapshot store and opt-in scoped player views. No cloud sync.
use axum::{Router, routing::get};
use connectrpc::{ConnectError, RequestContext, Response, ServiceRequest, ServiceResult};
use rusqlite::{Connection, params};
use std::sync::{Arc, Mutex};
use subtle::ConstantTimeEq;
use wayfarer_rules::{MAX_DOCUMENT, collection::Collection};
pub mod proto {
    connectrpc::include_generated!();
}
use proto::wayfarer::v1::*;

pub struct Ledger {
    db: Mutex<Connection>,
    authorization: Vec<u8>,
    player: Option<PlayerGrant>,
}
// Credentials remain process-local, never inside the SQLite payload.
struct PlayerGrant {
    authorization: Vec<u8>,
    campaign: u32,
    character: u32,
    map: Option<u32>,
}
fn authorization(token: &str) -> Result<Vec<u8>, ConnectError> {
    if token.len() < 32
        || token.len() > 128
        || !token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Err(ConnectError::invalid_argument(
            "Token must be 32–128 URL-safe ASCII characters",
        ));
    }
    Ok(format!("Bearer {token}").into_bytes())
}
fn player_scope_error(_: wayfarer_rules::Error) -> ConnectError {
    ConnectError::permission_denied("Player access is no longer available")
}
fn database_error(_: rusqlite::Error) -> ConnectError {
    ConnectError::internal("Database operation failed")
}
impl Ledger {
    pub fn new(db: Connection, token: &str) -> Result<Self, ConnectError> {
        let authorization = authorization(token)?;
        db.execute_batch("CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>=0), payload TEXT NOT NULL);").map_err(database_error)?;
        let empty = serde_json::to_string(&Collection::default())
            .map_err(|_| ConnectError::internal("Cannot encode ledger"))?;
        db.execute("INSERT OR IGNORE INTO ledger VALUES(1,0,?1)", [empty])
            .map_err(database_error)?;
        Ok(Self {
            db: Mutex::new(db),
            authorization,
            player: None,
        })
    }
    /// Startup configuration is all-or-none. A map is optional; the player
    /// token alone never activates a grant.
    pub fn configure_player(
        self,
        token: Option<&str>,
        campaign: Option<&str>,
        character: Option<&str>,
        map: Option<&str>,
    ) -> Result<Self, ConnectError> {
        match (token, campaign, character, map) {
            (None, None, None, None) => Ok(self),
            (Some(token), Some(campaign), Some(character), map) => {
                let positive = |value: &str| {
                    value
                        .parse::<u32>()
                        .map_err(|_| ConnectError::invalid_argument("Invalid player scope ID"))
                };
                self.with_player(
                    token,
                    positive(campaign)?,
                    positive(character)?,
                    map.map(positive).transpose()?,
                )
            }
            _ => Err(ConnectError::invalid_argument(
                "Player token, campaign and character must be configured together",
            )),
        }
    }
    /// Explicit read-only grant, configured by the local operator using a
    /// distinct random token and currently valid campaign membership.
    pub fn with_player(
        mut self,
        token: &str,
        campaign: u32,
        character: u32,
        map: Option<u32>,
    ) -> Result<Self, ConnectError> {
        let auth = authorization(token)?;
        if bool::from(auth.ct_eq(&self.authorization)) {
            return Err(ConnectError::invalid_argument(
                "DM and player tokens must be distinct",
            ));
        }
        if campaign == 0 || character == 0 || map == Some(0) {
            return Err(ConnectError::invalid_argument(
                "Player grant IDs must be positive",
            ));
        }
        let grant = PlayerGrant {
            authorization: auth,
            campaign,
            character,
            map,
        };
        self.project_player(&grant)?;
        self.player = Some(grant);
        Ok(self)
    }
    fn project_player(&self, grant: &PlayerGrant) -> Result<PlayerView, ConnectError> {
        // Read a single atomic database snapshot for both projections.
        let snapshot = self.read()?;
        let collection: Collection = serde_json::from_str(&snapshot.collection_json)
            .map_err(|_| ConnectError::internal("Cannot read saved ledger"))?;
        let player = collection
            .player_snapshot(grant.campaign, grant.character)
            .map_err(player_scope_error)?;
        let map = grant
            .map
            .map(|map| collection.player_map(grant.campaign, map))
            .transpose()
            .map_err(player_scope_error)?;
        let player_json = serde_json::to_string(&player)
            .map_err(|_| ConnectError::internal("Cannot encode player view"))?;
        let map_json = map
            .map(|m| serde_json::to_string(&m))
            .transpose()
            .map_err(|_| ConnectError::internal("Cannot encode map view"))?
            .unwrap_or_default();
        Ok(PlayerView {
            player_json,
            map_json,
            ..Default::default()
        })
    }
    fn authenticate_player(&self, ctx: &RequestContext) -> Result<&PlayerGrant, ConnectError> {
        let unauthorized = || ConnectError::unauthenticated("Player bearer token required");
        let grant = self.player.as_ref().ok_or_else(unauthorized)?;
        let token = ctx.header("authorization").ok_or_else(unauthorized)?;
        if !bool::from(token.as_bytes().ct_eq(&grant.authorization)) {
            return Err(unauthorized());
        }
        Ok(grant)
    }
    fn authenticate(&self, ctx: &RequestContext) -> Result<(), ConnectError> {
        let token = ctx
            .header("authorization")
            .ok_or_else(|| ConnectError::unauthenticated("Bearer token required"))?;
        if !bool::from(token.as_bytes().ct_eq(&self.authorization)) {
            return Err(ConnectError::unauthenticated("Invalid bearer token"));
        }
        Ok(())
    }
    fn read(&self) -> Result<LedgerSnapshot, ConnectError> {
        let db = self
            .db
            .lock()
            .map_err(|_| ConnectError::internal("Database unavailable"))?;
        db.query_row("SELECT revision,payload FROM ledger WHERE id=1", [], |r| {
            Ok(LedgerSnapshot {
                revision: r.get::<_, i64>(0)? as u64,
                collection_json: r.get(1)?,
                ..Default::default()
            })
        })
        .map_err(database_error)
    }
    fn write(&self, expected: u64, payload: &str) -> Result<LedgerSnapshot, ConnectError> {
        if payload.len() > MAX_DOCUMENT {
            return Err(ConnectError::invalid_argument("Ledger too large"));
        }
        let collection: Collection = serde_json::from_str(payload)
            .map_err(|_| ConnectError::invalid_argument("Malformed ledger JSON"))?;
        collection
            .validate()
            .map_err(|e| ConnectError::invalid_argument(e.to_string()))?;
        let next = expected
            .checked_add(1)
            .filter(|n| *n <= i64::MAX as u64)
            .ok_or_else(|| ConnectError::invalid_argument("Revision outside supported range"))?;
        let payload = serde_json::to_string(&collection)
            .map_err(|_| ConnectError::internal("Cannot encode ledger"))?;
        let db = self
            .db
            .lock()
            .map_err(|_| ConnectError::internal("Database unavailable"))?;
        let count = db
            .execute(
                "UPDATE ledger SET revision=?1,payload=?2 WHERE id=1 AND revision=?3",
                params![next as i64, payload, expected as i64],
            )
            .map_err(database_error)?;
        if count != 1 {
            return Err(ConnectError::aborted(
                "Ledger revision changed; read and reconcile before retrying",
            ));
        }
        Ok(LedgerSnapshot {
            revision: next,
            collection_json: payload,
            ..Default::default()
        })
    }
}
#[allow(refining_impl_trait)]
impl LedgerService for Ledger {
    async fn read_ledger(
        &self,
        ctx: RequestContext,
        _: ServiceRequest<'_, ReadLedgerRequest>,
    ) -> ServiceResult<LedgerSnapshot> {
        self.authenticate(&ctx)?;
        Response::ok(self.read()?)
    }
    async fn read_player(
        &self,
        ctx: RequestContext,
        _: ServiceRequest<'_, ReadPlayerRequest>,
    ) -> ServiceResult<PlayerView> {
        let grant = self.authenticate_player(&ctx)?;
        Response::ok(self.project_player(grant)?)
    }
    async fn write_ledger(
        &self,
        ctx: RequestContext,
        request: ServiceRequest<'_, WriteLedgerRequest>,
    ) -> ServiceResult<LedgerSnapshot> {
        self.authenticate(&ctx)?;
        Response::ok(self.write(request.expected_revision, request.collection_json)?)
    }
}
pub fn router(ledger: Ledger) -> Router {
    let limits = connectrpc::Limits::default()
        .with_max_message_size(2 * MAX_DOCUMENT)
        .with_max_request_body_size(2 * MAX_DOCUMENT);
    let player_limits = connectrpc::Limits::default()
        .with_max_message_size(64 * 1024)
        .with_max_request_body_size(64 * 1024);
    let service = connectrpc::Router::new()
        .add_service(Arc::new(ledger))
        .with_route_limits("wayfarer.v1.LedgerService/WriteLedger", limits)
        .with_route_limits("wayfarer.v1.LedgerService/ReadLedger", limits)
        .with_route_limits("wayfarer.v1.LedgerService/ReadPlayer", player_limits);
    Router::new()
        .route("/health", get(|| async { "OK" }))
        .fallback_service(service.into_axum_service())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn poisoned_lock_is_reported_without_exposing_data() {
        let ledger = Ledger::new(
            Connection::open_in_memory().unwrap(),
            "test_token_only_01234567890123456789",
        )
        .unwrap();
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _guard = ledger.db.lock().unwrap();
            panic!("test poison");
        }));
        assert!(ledger.read().is_err());
        assert!(
            ledger
                .write(0, &serde_json::to_string(&Collection::default()).unwrap())
                .is_err()
        );
    }
    #[test]
    fn corrupt_player_snapshot_is_not_returned() {
        let ledger = Ledger::new(
            Connection::open_in_memory().unwrap(),
            "test_token_only_01234567890123456789",
        )
        .unwrap();
        ledger
            .db
            .lock()
            .unwrap()
            .execute(
                "UPDATE ledger SET payload=?1 WHERE id=1",
                ["PRIVATE-INVALID"],
            )
            .unwrap();
        let grant = PlayerGrant {
            authorization: vec![],
            campaign: 1,
            character: 1,
            map: None,
        };
        assert!(ledger.project_player(&grant).is_err());
    }
    #[test]
    fn oversized_payload_and_database_read_error() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("PRAGMA query_only=ON").unwrap();
        assert!(Ledger::new(db, "test_token_only_01234567890123456789").is_err());
        let ledger = Ledger::new(
            Connection::open_in_memory().unwrap(),
            "test_token_only_01234567890123456789",
        )
        .unwrap();
        assert!(ledger.write(0, &"x".repeat(MAX_DOCUMENT + 1)).is_err());
        ledger
            .db
            .lock()
            .unwrap()
            .execute("DROP TABLE ledger", [])
            .unwrap();
        assert!(ledger.read().is_err());
        assert!(
            ledger
                .write(0, &serde_json::to_string(&Collection::default()).unwrap())
                .is_err()
        );
    }
}
