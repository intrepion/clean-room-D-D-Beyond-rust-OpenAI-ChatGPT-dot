//! Loopback-only authenticated DM snapshot store and opt-in scoped player views. No cloud sync.
use axum::{Router, routing::get};
use connectrpc::{ConnectError, RequestContext, Response, ServiceRequest, ServiceResult};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};
use std::sync::{Arc, Mutex, MutexGuard};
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
    sessions: Mutex<Sessions>,
}
// Credentials remain process-local, never inside the SQLite payload.
struct PlayerGrant {
    id: u32,
    authorization: Vec<u8>,
    campaign: u32,
    character: u32,
    map: Option<u32>,
}
const SESSION_LIMIT: usize = 10;
const HISTORY_LIMIT: i64 = 8;
struct PendingInvite {
    code: String,
    grant: PlayerGrant,
    token: String,
}
struct Sessions {
    next_id: u32,
    static_allowed: bool,
    pending: Vec<PendingInvite>,
    grants: Vec<PlayerGrant>,
}
impl Default for Sessions {
    fn default() -> Self {
        Self {
            next_id: 1,
            static_allowed: true,
            pending: vec![],
            grants: vec![],
        }
    }
}
fn random_secret() -> Result<String, ConnectError> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|_| ConnectError::internal("Randomness unavailable"))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}
fn valid_scope(collection: &Collection, grant: &PlayerGrant) -> bool {
    collection
        .player_snapshot(grant.campaign, grant.character)
        .is_ok()
        && grant
            .map
            .is_none_or(|map| collection.player_map(grant.campaign, map).is_ok())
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
fn check_document_size(payload: &str) -> Result<(), ConnectError> {
    if payload.len() > MAX_DOCUMENT {
        return Err(ConnectError::invalid_argument("Ledger too large"));
    }
    Ok(())
}
fn database_error(_: rusqlite::Error) -> ConnectError {
    ConnectError::internal("Database operation failed")
}
impl Ledger {
    pub fn new(db: Connection, token: &str) -> Result<Self, ConnectError> {
        let authorization = authorization(token)?;
        db.execute_batch("CREATE TABLE IF NOT EXISTS ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>=0), payload TEXT NOT NULL); CREATE TABLE IF NOT EXISTS ledger_history (revision INTEGER PRIMARY KEY CHECK(revision>=0),payload TEXT NOT NULL);").map_err(database_error)?;
        let empty = serde_json::to_string(&Collection::default())
            .map_err(|_| ConnectError::internal("Cannot encode ledger"))?;
        db.execute("INSERT OR IGNORE INTO ledger VALUES(1,0,?1)", [empty])
            .map_err(database_error)?;
        Ok(Self {
            db: Mutex::new(db),
            authorization,
            player: None,
            sessions: Mutex::new(Sessions::default()),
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
            id: 0,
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
        Self::project_collection(&collection, grant)
    }
    fn project_collection(
        collection: &Collection,
        grant: &PlayerGrant,
    ) -> Result<PlayerView, ConnectError> {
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
    fn sessions(&self) -> Result<MutexGuard<'_, Sessions>, ConnectError> {
        self.sessions
            .lock()
            .map_err(|_| ConnectError::internal("Player sessions unavailable"))
    }
    fn authenticate_player<'a>(
        &'a self,
        ctx: &RequestContext,
        sessions: &'a Sessions,
    ) -> Result<&'a PlayerGrant, ConnectError> {
        let unauthorized = || ConnectError::unauthenticated("Player bearer token required");
        let token = ctx.header("authorization").ok_or_else(unauthorized)?;
        self.player
            .iter()
            .filter(|_| sessions.static_allowed)
            .chain(&sessions.grants)
            .find(|grant| bool::from(token.as_bytes().ct_eq(&grant.authorization)))
            .ok_or_else(unauthorized)
    }
    fn create_invite(
        &self,
        sessions: &mut Sessions,
        campaign: u32,
        character: u32,
        map: Option<u32>,
    ) -> Result<PlayerInvite, ConnectError> {
        self.create_invite_with_secrets(
            sessions,
            campaign,
            character,
            map,
            (random_secret()?, random_secret()?),
        )
    }
    fn create_invite_with_secrets(
        &self,
        sessions: &mut Sessions,
        campaign: u32,
        character: u32,
        map: Option<u32>,
        secrets: (String, String),
    ) -> Result<PlayerInvite, ConnectError> {
        if sessions.pending.len() + sessions.grants.len() >= SESSION_LIMIT {
            return Err(ConnectError::resource_exhausted(
                "Player session capacity reached",
            ));
        }
        let id = sessions.next_id;
        let next = id.checked_add(1).ok_or(ConnectError::resource_exhausted(
            "Player ID space exhausted",
        ))?;
        let (code, token) = secrets;
        let auth = authorization(&token)?;
        let code_auth = authorization(&code)?;
        // Check every known credential even after a match, so collision
        // detection does not short-circuit on the owning role or slot.
        let taken = |candidate: &[u8]| {
            let mut found = candidate.ct_eq(&self.authorization);
            for grant in self.player.iter().chain(&sessions.grants) {
                found |= candidate.ct_eq(&grant.authorization);
            }
            for invite in &sessions.pending {
                found |= candidate.ct_eq(&invite.grant.authorization)
                    | candidate[7..].ct_eq(invite.code.as_bytes());
            }
            found
        };
        let collision = auth.ct_eq(&code_auth) | taken(&auth) | taken(&code_auth);
        (!bool::from(collision))
            .then_some(())
            .ok_or_else(|| ConnectError::internal("Could not create distinct credentials"))?;
        let grant = PlayerGrant {
            id,
            authorization: auth,
            campaign,
            character,
            map,
        };
        self.project_player(&grant)?;
        sessions.next_id = next;
        sessions.pending.push(PendingInvite {
            code: code.clone(),
            grant,
            token,
        });
        Ok(PlayerInvite {
            grant_id: id,
            code,
            ..Default::default()
        })
    }
    fn join_player(
        &self,
        sessions: &mut Sessions,
        code: &str,
    ) -> Result<PlayerSession, ConnectError> {
        let index = sessions
            .pending
            .iter()
            .position(|inv| bool::from(inv.code.as_bytes().ct_eq(code.as_bytes())))
            .ok_or_else(|| ConnectError::unauthenticated("Invitation unavailable"))?;
        let inv = sessions.pending.remove(index);
        self.project_player(&inv.grant)?;
        let id = inv.grant.id;
        sessions.grants.push(inv.grant);
        Ok(PlayerSession {
            grant_id: id,
            token: inv.token,
            ..Default::default()
        })
    }
    fn revoke_player(sessions: &mut Sessions, id: u32) -> Result<(), ConnectError> {
        let before = sessions.pending.len() + sessions.grants.len();
        sessions.pending.retain(|inv| inv.grant.id != id);
        sessions.grants.retain(|grant| grant.id != id);
        if before == sessions.pending.len() + sessions.grants.len() {
            return Err(ConnectError::not_found("Unknown player grant"));
        }
        Ok(())
    }
    fn adjust_player(
        &self,
        grant: &PlayerGrant,
        expected_hp: i32,
        delta: i32,
    ) -> Result<PlayerView, ConnectError> {
        if grant.id == 0 {
            return Err(ConnectError::permission_denied(
                "Static player grants are read-only",
            ));
        }
        if !matches!(delta, -1 | 1) {
            return Err(ConnectError::invalid_argument("Adjust HP by one point"));
        }
        let snapshot = self.read()?;
        let mut collection: Collection = serde_json::from_str(&snapshot.collection_json)
            .map_err(|_| ConnectError::internal("Cannot read saved ledger"))?;
        Self::project_collection(&collection, grant)?;
        let character = &mut collection
            .characters
            .iter_mut()
            .find(|e| e.id == grant.character)
            .ok_or_else(|| ConnectError::permission_denied("Player access is no longer available"))?
            .character;
        if i32::from(character.hp) != expected_hp {
            return Err(ConnectError::aborted(
                "Character HP changed; refresh before editing",
            ));
        }
        if character.hp == 0 {
            return Err(ConnectError::invalid_argument(
                "Ask the DM to adjudicate zero HP",
            ));
        }
        let before = character.hp;
        character.change_hp(delta as i16);
        if character.hp == before {
            return Err(ConnectError::invalid_argument("HP is already at its limit"));
        }
        let view = Self::project_collection(&collection, grant)?;
        let payload = serde_json::to_string(&collection)
            .map_err(|_| ConnectError::internal("Cannot encode ledger"))?;
        self.write(snapshot.revision, &payload)?;
        Ok(view)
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
    fn list_revisions(&self) -> Result<RevisionList, ConnectError> {
        let db = self
            .db
            .lock()
            .map_err(|_| ConnectError::internal("Database unavailable"))?;
        let mut stmt=db.prepare("SELECT revision FROM ledger UNION ALL SELECT revision FROM ledger_history ORDER BY revision DESC").map_err(database_error)?;
        let revisions = stmt
            .query_map([], |r| Ok(r.get::<_, i64>(0)? as u64))
            .map_err(database_error)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(database_error)?;
        Ok(RevisionList {
            revisions,
            ..Default::default()
        })
    }
    fn read_revision(&self, revision: u64) -> Result<LedgerSnapshot, ConnectError> {
        let revision = i64::try_from(revision)
            .map_err(|_| ConnectError::invalid_argument("Revision outside supported range"))?;
        let db = self
            .db
            .lock()
            .map_err(|_| ConnectError::internal("Database unavailable"))?;
        db.query_row("SELECT revision,payload FROM ledger WHERE revision=?1 UNION ALL SELECT revision,payload FROM ledger_history WHERE revision=?1",[revision],|r|Ok(LedgerSnapshot{revision:r.get::<_,i64>(0)? as u64,collection_json:r.get(1)?,..Default::default()})).optional().map_err(database_error)?.ok_or_else(||ConnectError::not_found("Revision unavailable"))
    }
    fn restore_revision(
        &self,
        expected: u64,
        revision: u64,
    ) -> Result<LedgerSnapshot, ConnectError> {
        if revision >= expected {
            return Err(ConnectError::invalid_argument(
                "Choose an earlier revision to restore",
            ));
        }
        let selected = self.read_revision(revision)?;
        self.write(expected, &selected.collection_json)
    }
    fn write(&self, expected: u64, payload: &str) -> Result<LedgerSnapshot, ConnectError> {
        check_document_size(payload)?;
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
        check_document_size(&payload)?;
        let mut db = self
            .db
            .lock()
            .map_err(|_| ConnectError::internal("Database unavailable"))?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database_error)?;
        // Insert only the predecessor of a successful CAS. A stale update
        // or any error rolls the entire transaction back.
        tx.execute(
            "INSERT INTO ledger_history SELECT revision,payload FROM ledger WHERE id=1",
            [],
        )
        .map_err(database_error)?;
        let count = tx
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
        tx.execute("DELETE FROM ledger_history WHERE revision NOT IN (SELECT revision FROM ledger_history ORDER BY revision DESC LIMIT ?1)",[HISTORY_LIMIT]).map_err(database_error)?;
        tx.commit().map_err(database_error)?;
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
    async fn list_revisions(
        &self,
        ctx: RequestContext,
        _: ServiceRequest<'_, ListRevisionsRequest>,
    ) -> ServiceResult<RevisionList> {
        self.authenticate(&ctx)?;
        Response::ok(self.list_revisions()?)
    }
    async fn read_revision(
        &self,
        ctx: RequestContext,
        req: ServiceRequest<'_, ReadRevisionRequest>,
    ) -> ServiceResult<LedgerSnapshot> {
        self.authenticate(&ctx)?;
        Response::ok(self.read_revision(req.revision)?)
    }
    async fn restore_revision(
        &self,
        ctx: RequestContext,
        req: ServiceRequest<'_, RestoreRevisionRequest>,
    ) -> ServiceResult<LedgerSnapshot> {
        self.authenticate(&ctx)?;
        let mut sessions = self.sessions()?;
        let expected = req
            .expected_revision
            .ok_or_else(|| ConnectError::invalid_argument("Expected current revision required"))?;
        let revision = req
            .revision
            .ok_or_else(|| ConnectError::invalid_argument("Selected revision required"))?;
        let result = self.restore_revision(expected, revision)?;
        sessions.pending.clear();
        sessions.grants.clear();
        sessions.static_allowed = false;
        Response::ok(result)
    }
    async fn read_player(
        &self,
        ctx: RequestContext,
        _: ServiceRequest<'_, ReadPlayerRequest>,
    ) -> ServiceResult<PlayerView> {
        let sessions = self.sessions()?;
        let grant = self.authenticate_player(&ctx, &sessions)?;
        Response::ok(self.project_player(grant)?)
    }
    async fn create_invite(
        &self,
        ctx: RequestContext,
        request: ServiceRequest<'_, CreateInviteRequest>,
    ) -> ServiceResult<PlayerInvite> {
        self.authenticate(&ctx)?;
        let mut sessions = self.sessions()?;
        Response::ok(self.create_invite(
            &mut sessions,
            request.campaign,
            request.character,
            request.map,
        )?)
    }
    async fn join_player(
        &self,
        _: RequestContext,
        request: ServiceRequest<'_, JoinPlayerRequest>,
    ) -> ServiceResult<PlayerSession> {
        let mut sessions = self.sessions()?;
        Response::ok(self.join_player(&mut sessions, request.code)?)
    }
    async fn revoke_player(
        &self,
        ctx: RequestContext,
        request: ServiceRequest<'_, RevokePlayerRequest>,
    ) -> ServiceResult<RevokePlayerResult> {
        self.authenticate(&ctx)?;
        let mut sessions = self.sessions()?;
        Self::revoke_player(&mut sessions, request.grant_id)?;
        Response::ok(RevokePlayerResult::default())
    }
    async fn adjust_player_hp(
        &self,
        ctx: RequestContext,
        request: ServiceRequest<'_, AdjustPlayerHpRequest>,
    ) -> ServiceResult<PlayerView> {
        let sessions = self.sessions()?;
        let grant = self.authenticate_player(&ctx, &sessions)?;
        Response::ok(self.adjust_player(grant, request.expected_hp, request.delta)?)
    }
    async fn write_ledger(
        &self,
        ctx: RequestContext,
        request: ServiceRequest<'_, WriteLedgerRequest>,
    ) -> ServiceResult<LedgerSnapshot> {
        self.authenticate(&ctx)?;
        let mut sessions = self.sessions()?;
        let snapshot = self.write(request.expected_revision, request.collection_json)?;
        let collection: Collection = serde_json::from_str(&snapshot.collection_json)
            .map_err(|_| ConnectError::internal("Cannot read saved ledger"))?;
        sessions
            .pending
            .retain(|inv| valid_scope(&collection, &inv.grant));
        sessions
            .grants
            .retain(|grant| valid_scope(&collection, grant));
        Response::ok(snapshot)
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
        .with_route_limits("wayfarer.v1.LedgerService/ListRevisions", player_limits)
        .with_route_limits("wayfarer.v1.LedgerService/ReadRevision", limits)
        .with_route_limits("wayfarer.v1.LedgerService/RestoreRevision", limits)
        .with_route_limits("wayfarer.v1.LedgerService/ReadPlayer", player_limits)
        .with_route_limits("wayfarer.v1.LedgerService/CreateInvite", player_limits)
        .with_route_limits("wayfarer.v1.LedgerService/JoinPlayer", player_limits)
        .with_route_limits("wayfarer.v1.LedgerService/RevokePlayer", player_limits)
        .with_route_limits("wayfarer.v1.LedgerService/AdjustPlayerHp", player_limits);
    Router::new()
        .route("/health", get(|| async { "OK" }))
        .fallback_service(service.into_axum_service())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn fixture_ledger() -> Ledger {
        let ledger = Ledger::new(
            Connection::open_in_memory().unwrap(),
            "test_token_only_01234567890123456789",
        )
        .unwrap();
        let mut collection = Collection::default();
        let character = wayfarer_rules::Character::new(
            "Hero".into(),
            wayfarer_rules::Class::Fighter,
            "Human".into(),
            "Sage".into(),
            [10; 6],
        )
        .unwrap();
        collection = collection
            .apply(wayfarer_rules::collection::Change::Add { character })
            .unwrap()
            .collection;
        for c in [
            serde_json::json!({"operation":"add_campaign","name":"Road"}),
            serde_json::json!({"operation":"add_party_member","campaign":1,"name":"Hero","character_id":1}),
            serde_json::json!({"operation":"add_map","campaign":1,"name":"Map","width":4,"height":4,"feet":5,"layout":""}),
        ] {
            collection
                .campaigns
                .apply(serde_json::from_value(c).unwrap())
                .unwrap();
        }
        ledger
            .write(0, &serde_json::to_string(&collection).unwrap())
            .unwrap();
        ledger
    }
    #[test]
    fn credentials_are_distinct_and_capacity_and_scope_fail_closed() {
        let ledger = fixture_ledger()
            .with_player("static_player_test_0123456789abcdef", 1, 1, None)
            .unwrap();
        let mut sessions = Sessions::default();
        let issue = |s: &mut Sessions, code: &str, token: &str| {
            ledger.create_invite_with_secrets(s, 1, 1, None, (code.into(), token.into()))
        };
        let a = "a".repeat(64);
        let b = "b".repeat(64);
        let c = "c".repeat(64);
        let d = "d".repeat(64);
        assert!(issue(&mut sessions, &a, &a).is_err());
        assert!(issue(&mut sessions, &a, "test_token_only_01234567890123456789").is_err());
        assert!(issue(&mut sessions, "static_player_test_0123456789abcdef", &b).is_err());
        issue(&mut sessions, &a, &b).unwrap();
        assert!(issue(&mut sessions, &c, &b).is_err());
        assert!(issue(&mut sessions, &a, &c).is_err());
        ledger.join_player(&mut sessions, &a).unwrap();
        assert!(issue(&mut sessions, &c, &b).is_err());
        sessions.next_id = u32::MAX;
        assert!(issue(&mut sessions, &c, &d).is_err());
        assert_eq!(sessions.grants.len(), 1);
        let snapshot = ledger.read().unwrap();
        let mut collection: Collection = serde_json::from_str(&snapshot.collection_json).unwrap();
        collection.characters[0].character.change_hp(-10);
        ledger
            .write(
                snapshot.revision,
                &serde_json::to_string(&collection).unwrap(),
            )
            .unwrap();
        assert!(ledger.adjust_player(&sessions.grants[0], 0, 1).is_err());
        let inaccessible = PlayerGrant {
            id: 2,
            authorization: vec![],
            campaign: 1,
            character: 1,
            map: Some(999),
        };
        assert!(!valid_scope(&collection, &inaccessible));
    }
    #[test]
    fn unavailable_sessions_and_corrupt_adjustments_fail_closed() {
        let ledger = fixture_ledger();
        let mut sessions = Sessions::default();
        let inv = ledger.create_invite(&mut sessions, 1, 1, None).unwrap();
        ledger.join_player(&mut sessions, &inv.code).unwrap();
        ledger
            .db
            .lock()
            .unwrap()
            .execute(
                "UPDATE ledger SET payload=?1 WHERE id=1",
                ["PRIVATE-INVALID"],
            )
            .unwrap();
        assert!(ledger.adjust_player(&sessions.grants[0], 10, -1).is_err());
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let _guard = ledger.sessions.lock().unwrap();
            panic!("test poison");
        }));
        assert!(ledger.sessions().is_err());
    }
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
        assert!(ledger.list_revisions().is_err());
        assert!(ledger.read_revision(0).is_err());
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
            id: 0,
            authorization: vec![],
            campaign: 1,
            character: 1,
            map: None,
        };
        assert!(ledger.project_player(&grant).is_err());
    }
    #[test]
    fn history_prune_failure_rolls_back_predecessor_and_head() {
        let ledger = fixture_ledger();
        let snapshot = ledger.read().unwrap();
        for revision in 1..8 {
            ledger.write(revision, &snapshot.collection_json).unwrap();
        }
        let before = ledger.read().unwrap();
        let versions = ledger.list_revisions().unwrap();
        ledger.db.lock().unwrap().execute_batch("CREATE TRIGGER reject_prune BEFORE DELETE ON ledger_history BEGIN SELECT RAISE(ABORT,'test'); END;").unwrap();
        assert!(ledger.write(8, &snapshot.collection_json).is_err());
        assert_eq!(ledger.read().unwrap(), before);
        assert_eq!(ledger.list_revisions().unwrap(), versions);
        ledger
            .db
            .lock()
            .unwrap()
            .execute("DROP TABLE ledger_history", [])
            .unwrap();
        assert!(ledger.list_revisions().is_err());
        assert!(ledger.read_revision(7).is_err());
        assert!(ledger.write(8, &snapshot.collection_json).is_err());
        assert_eq!(ledger.read().unwrap(), before);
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
