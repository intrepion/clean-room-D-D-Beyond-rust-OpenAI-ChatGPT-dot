use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use rusqlite::Connection;
use serde_json::{Value, json};
use tower::ServiceExt;
use wayfarer_rules::collection::Collection;
use wayfarer_server::{Ledger, router};

const TOKEN: &str = "test_token_only_01234567890123456789";
async fn rpc(app: &Router, method: &str, token: Option<&str>, body: Value) -> (StatusCode, Value) {
    let mut req = Request::post(format!("/wayfarer.v1.LedgerService/{method}"))
        .header("content-type", "application/json")
        .header("connect-protocol-version", "1");
    if let Some(token) = token {
        req = req.header("authorization", format!("Bearer {token}"))
    }
    let r = app
        .clone()
        .oneshot(req.body(Body::from(body.to_string())).unwrap())
        .await
        .unwrap();
    let status = r.status();
    let body = r.into_body().collect().await.unwrap().to_bytes();
    (status, serde_json::from_slice(&body).unwrap())
}
#[tokio::test]
async fn authenticated_snapshot_with_compare_and_swap() {
    let app = router(Ledger::new(Connection::open_in_memory().unwrap(), TOKEN).unwrap());
    for token in [None, Some("incorrect")] {
        assert_eq!(
            rpc(&app, "ReadLedger", token, json!({})).await.0,
            StatusCode::UNAUTHORIZED
        );
    }
    let (status, body) = rpc(&app, "ReadLedger", Some(TOKEN), json!({})).await;
    assert_eq!(status, StatusCode::OK);
    let original: Collection =
        serde_json::from_str(body["collectionJson"].as_str().unwrap()).unwrap();
    assert_eq!(original, Collection::default());
    let mut c = original.clone();
    c.campaigns
        .apply(wayfarer_rules::campaign::Change::AddCampaign {
            name: "Lantern Road".into(),
        })
        .unwrap();
    let data = serde_json::to_string(&c).unwrap();
    let body = json!({"expectedRevision":"0","collectionJson":data});
    assert_eq!(
        rpc(&app, "WriteLedger", None, body.clone()).await.0,
        StatusCode::UNAUTHORIZED
    );
    let (status, saved) = rpc(&app, "WriteLedger", Some(TOKEN), body.clone()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(saved["revision"], "1");
    assert_eq!(
        rpc(&app, "WriteLedger", Some(TOKEN), body).await.1["code"],
        "aborted"
    );
    for payload in [
        "{",
        r#"{"version":99,"next_id":1,"characters":[],"active":null}"#,
    ] {
        assert_eq!(
            rpc(
                &app,
                "WriteLedger",
                Some(TOKEN),
                json!({"expectedRevision":"1","collectionJson":payload})
            )
            .await
            .0,
            StatusCode::BAD_REQUEST
        );
    }
    assert_eq!(
        rpc(
            &app,
            "WriteLedger",
            Some(TOKEN),
            json!({"expectedRevision":"18446744073709551615","collectionJson":data})
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(rpc(&app,"WriteLedger",Some(TOKEN),json!({"expectedRevision":"1","collectionJson":"x".repeat(wayfarer_rules::MAX_DOCUMENT+1)})).await.0,StatusCode::BAD_REQUEST);
    let (_, saved_again) = rpc(&app, "ReadLedger", Some(TOKEN), json!({})).await;
    assert_eq!(saved_again, saved);
    let health = app
        .oneshot(Request::get("/health").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(health.status(), StatusCode::OK);
}
#[test]
fn token_validation_and_database_error() {
    assert!(Ledger::new(Connection::open_in_memory().unwrap(), &"a-".repeat(16)).is_ok());
    for token in ["short", &"x".repeat(129), &" ".repeat(32)] {
        assert!(Ledger::new(Connection::open_in_memory().unwrap(), token).is_err());
    }
    let conn = Connection::open_in_memory().unwrap();
    conn.execute("CREATE TABLE ledger (invalid INTEGER)", [])
        .unwrap();
    assert!(Ledger::new(conn, TOKEN).is_err());
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn concurrent_writers_and_restart_keep_exactly_one_revision() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("ledger.sqlite3");
    let make = || router(Ledger::new(Connection::open(&path).unwrap(), TOKEN).unwrap());
    let a = make();
    let b = make();
    let mut c = Collection::default();
    c.campaigns
        .apply(wayfarer_rules::campaign::Change::AddCampaign {
            name: "First".into(),
        })
        .unwrap();
    let first = serde_json::to_string(&c).unwrap();
    c.campaigns
        .apply(wayfarer_rules::campaign::Change::AddCampaign {
            name: "Second".into(),
        })
        .unwrap();
    let second = serde_json::to_string(&c).unwrap();
    let aa = a.clone();
    let bb = b.clone();
    let left = tokio::spawn(async move {
        rpc(
            &aa,
            "WriteLedger",
            Some(TOKEN),
            json!({"expectedRevision":"0","collectionJson":first}),
        )
        .await
    });
    let right = tokio::spawn(async move {
        rpc(
            &bb,
            "WriteLedger",
            Some(TOKEN),
            json!({"expectedRevision":"0","collectionJson":second}),
        )
        .await
    });
    let (r1, r2) = (left.await.unwrap(), right.await.unwrap());
    let winner = if r1.0 == StatusCode::OK {
        assert_eq!(r2.1["code"], "aborted");
        r1.1
    } else {
        assert_eq!(r2.0, StatusCode::OK);
        assert_eq!(r1.1["code"], "aborted");
        r2.1
    };
    drop(a);
    drop(b);
    assert_eq!(
        rpc(&make(), "ReadLedger", Some(TOKEN), json!({})).await.1,
        winner
    );
}
