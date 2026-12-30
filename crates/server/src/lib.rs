//! Single-owner, loopback-only authenticated snapshot store. No cloud sync.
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
}
fn database_error(_: rusqlite::Error) -> ConnectError {
    ConnectError::internal("Database operation failed")
}
impl Ledger {
    pub fn new(db: Connection, token: &str) -> Result<Self, ConnectError> {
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
        db.execute_batch("CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>=0), payload TEXT NOT NULL);").map_err(database_error)?;
        let empty = serde_json::to_string(&Collection::default())
            .map_err(|_| ConnectError::internal("Cannot encode ledger"))?;
        db.execute("INSERT OR IGNORE INTO ledger VALUES(1,0,?1)", [empty])
            .map_err(database_error)?;
        Ok(Self {
            db: Mutex::new(db),
            authorization: format!("Bearer {token}").into_bytes(),
        })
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
    let service = connectrpc::Router::new()
        .add_service(Arc::new(ledger))
        .with_route_limits("wayfarer.v1.LedgerService/WriteLedger", limits)
        .with_route_limits("wayfarer.v1.LedgerService/ReadLedger", limits);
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
