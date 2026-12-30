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

const PLAYER_TOKEN: &str = "test_player_only_abcdef0123456789";
fn role_fixture() -> Collection {
    let mut collection = Collection::default();
    for name in ["Hero", "PRIVATE-other-hero"] {
        let character = wayfarer_rules::Character::new(
            name.into(),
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
    }
    for command in [
        json!({"operation":"add_campaign","name":"Road"}),
        json!({"operation":"add_party_member","campaign":1,"character_id":1,"name":"Hero"}),
        json!({"operation":"add_party_member","campaign":1,"character_id":2,"name":"PRIVATE-other-hero"}),
        json!({"operation":"set_prep","campaign":1,"agenda":"PRIVATE-road-agenda","brief":"Meet at dawn"}),
        json!({"operation":"add_map","campaign":1,"name":"PRIVATE-map","width":4,"height":4,"feet":5,"layout":""}),
        json!({"operation":"add_map_token","campaign":1,"map":4,"name":"PRIVATE-hidden","x":0,"y":0,"size":1,"color":"enemy"}),
        json!({"operation":"set_map_fog","campaign":1,"map":4,"cell":[0,0],"hidden":true}),
        json!({"operation":"add_campaign","name":"PRIVATE-campaign"}),
        json!({"operation":"add_party_member","campaign":6,"character_id":2,"name":"PRIVATE-other-hero"}),
        json!({"operation":"add_map","campaign":6,"name":"PRIVATE-other-map","width":4,"height":4,"feet":5,"layout":""}),
    ] {
        collection
            .campaigns
            .apply(serde_json::from_value(command).unwrap())
            .unwrap();
    }
    collection
}
#[tokio::test]
async fn opt_in_player_role_only_reads_its_selected_projection() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("roles.sqlite3");
    let make = || Ledger::new(Connection::open(&path).unwrap(), TOKEN).unwrap();
    let app = router(make());
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(PLAYER_TOKEN), json!({}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    let mut collection = role_fixture();
    let payload = serde_json::to_string(&collection).unwrap();
    assert_eq!(
        rpc(
            &app,
            "WriteLedger",
            Some(TOKEN),
            json!({"expectedRevision":"0","collectionJson":payload})
        )
        .await
        .0,
        StatusCode::OK
    );
    for (token, campaign, character, map) in [
        (TOKEN, 1, 1, Some(4)),
        ("short", 1, 1, None),
        (PLAYER_TOKEN, 0, 1, None),
        (PLAYER_TOKEN, 1, 0, None),
        (PLAYER_TOKEN, 1, 1, Some(0)),
        (PLAYER_TOKEN, 6, 1, None),
        (PLAYER_TOKEN, 1, 1, Some(8)),
    ] {
        assert!(make().with_player(token, campaign, character, map).is_err());
    }
    assert!(make().configure_player(None, None, None, None).is_ok());
    for (token, campaign, character, map) in [
        (Some(PLAYER_TOKEN), None, None, None),
        (None, Some("1"), Some("1"), None),
        (None, None, None, Some("4")),
        (Some(PLAYER_TOKEN), Some("bad"), Some("1"), None),
        (Some(PLAYER_TOKEN), Some("1"), Some("bad"), None),
        (Some(PLAYER_TOKEN), Some("1"), Some("1"), Some("bad")),
    ] {
        assert!(
            make()
                .configure_player(token, campaign, character, map)
                .is_err()
        );
    }
    assert!(
        make()
            .configure_player(Some(PLAYER_TOKEN), Some("1"), Some("1"), Some("4"))
            .is_ok()
    );
    let player = router(make().with_player(PLAYER_TOKEN, 1, 1, Some(4)).unwrap());
    for token in [None, Some(TOKEN), Some("wrong")] {
        assert_eq!(
            rpc(&player, "ReadPlayer", token, json!({})).await.0,
            StatusCode::UNAUTHORIZED
        );
    }
    let (status, response) = rpc(&player, "ReadPlayer", Some(PLAYER_TOKEN), json!({})).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(response.as_object().unwrap().len(), 2);
    let sheet: Value = serde_json::from_str(response["playerJson"].as_str().unwrap()).unwrap();
    let map: Value = serde_json::from_str(response["mapJson"].as_str().unwrap()).unwrap();
    assert_eq!(sheet["character"]["name"], "Hero");
    assert_eq!(sheet["campaign"], "Road");
    assert_eq!(sheet["brief"], "Meet at dawn");
    assert_eq!(map["terrain"][0], 4);
    assert_eq!(map["tokens"], json!([]));
    assert!(!response.to_string().contains("PRIVATE"));
    let (status, scoped) = rpc(
        &player,
        "ReadPlayer",
        Some(PLAYER_TOKEN),
        json!({"campaign":6,"character":2,"map":8}),
    )
    .await;
    assert!(status == StatusCode::BAD_REQUEST || (status == StatusCode::OK && scoped == response));

    assert_eq!(
        rpc(&player, "ReadLedger", Some(PLAYER_TOKEN), json!({}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(
            &player,
            "WriteLedger",
            Some(PLAYER_TOKEN),
            json!({"expectedRevision":"1","collectionJson":payload})
        )
        .await
        .0,
        StatusCode::UNAUTHORIZED
    );
    let (status, read) = rpc(&player, "ReadLedger", Some(TOKEN), json!({})).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(read["revision"], "1");
    let without_map = router(make().with_player(PLAYER_TOKEN, 1, 1, None).unwrap());
    let (status, no_map) = rpc(&without_map, "ReadPlayer", Some(PLAYER_TOKEN), json!({})).await;
    assert_eq!(status, StatusCode::OK);
    assert!(no_map.get("mapJson").is_none() || no_map["mapJson"] == "");
    collection
        .campaigns
        .apply(
            serde_json::from_value(json!({"operation":"delete_map","campaign":1,"id":4})).unwrap(),
        )
        .unwrap();
    let body = json!({"expectedRevision":"1","collectionJson":serde_json::to_string(&collection).unwrap()});
    assert_eq!(
        rpc(&player, "WriteLedger", Some(TOKEN), body.clone())
            .await
            .0,
        StatusCode::OK
    );
    assert_eq!(
        rpc(&player, "WriteLedger", Some(TOKEN), body).await.1["code"],
        "aborted"
    );
    assert_eq!(
        rpc(&player, "ReadPlayer", Some(PLAYER_TOKEN), json!({}))
            .await
            .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        rpc(&without_map, "ReadPlayer", Some(PLAYER_TOKEN), json!({}))
            .await
            .0,
        StatusCode::OK
    );
    collection
        .campaigns
        .apply(
            serde_json::from_value(json!({"operation":"remove_party_member","campaign":1,"id":2}))
                .unwrap(),
        )
        .unwrap();
    assert_eq!(rpc(&player,"WriteLedger",Some(TOKEN),json!({"expectedRevision":"2","collectionJson":serde_json::to_string(&collection).unwrap()})).await.0,StatusCode::OK);
    let (status, denied) = rpc(&without_map, "ReadPlayer", Some(PLAYER_TOKEN), json!({})).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    assert!(!denied.to_string().contains("PRIVATE"));
}
