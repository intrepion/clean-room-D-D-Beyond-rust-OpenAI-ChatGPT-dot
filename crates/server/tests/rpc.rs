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
    assert_eq!(
        rpc(&a, "ListRevisions", Some(TOKEN), json!({})).await.1["revisions"],
        json!(["1", "0"])
    );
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

#[tokio::test]
async fn collaboration_invites_join_reconnect_revoke_and_scoped_hp() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("collaboration.sqlite3");
    let make = || Ledger::new(Connection::open(&path).unwrap(), TOKEN).unwrap();
    let app = router(make());
    let fixture = role_fixture();
    let payload = serde_json::to_string(&fixture).unwrap();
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
    let invite_request = json!({"campaign":1,"character":1,"map":4});
    assert_eq!(
        rpc(&app, "CreateInvite", None, invite_request.clone())
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(
            &app,
            "CreateInvite",
            Some(TOKEN),
            json!({"campaign":6,"character":1})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    let (status, inv) = rpc(&app, "CreateInvite", Some(TOKEN), invite_request.clone()).await;
    assert_eq!(status, StatusCode::OK);
    let id = inv["grantId"].as_u64().unwrap();
    let code = inv["code"].as_str().unwrap();
    assert_eq!(code.len(), 64);
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(code), json!({})).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(&app, "JoinPlayer", None, json!({"code":"no"})).await.0,
        StatusCode::UNAUTHORIZED
    );
    let (status, joined) = rpc(&app, "JoinPlayer", None, json!({"code":code})).await;
    assert_eq!(status, StatusCode::OK);
    let token = joined["token"].as_str().unwrap();
    assert_ne!(token, code);
    assert_eq!(joined["grantId"], id);
    assert_eq!(
        rpc(&app, "JoinPlayer", None, json!({"code":code})).await.0,
        StatusCode::UNAUTHORIZED
    );
    let (status, initial) = rpc(&app, "ReadPlayer", Some(token), json!({})).await;
    assert_eq!(status, StatusCode::OK);
    let view: Value = serde_json::from_str(initial["playerJson"].as_str().unwrap()).unwrap();
    assert_eq!(view["character"]["hp"], 10);
    assert!(!initial.to_string().contains("PRIVATE"));
    assert_eq!(
        rpc(&app, "CreateInvite", Some(token), invite_request.clone())
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(&app, "RevokePlayer", Some(token), json!({"grantId":id}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(&app, "ReadLedger", Some(token), json!({})).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(
            &app,
            "AdjustPlayerHp",
            Some(TOKEN),
            json!({"expectedHp":10,"delta":-1})
        )
        .await
        .0,
        StatusCode::UNAUTHORIZED
    );
    let static_app = router(make().with_player(PLAYER_TOKEN, 1, 1, None).unwrap());
    assert_eq!(
        rpc(
            &static_app,
            "AdjustPlayerHp",
            Some(PLAYER_TOKEN),
            json!({"expectedHp":10,"delta":-1})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    for body in [
        json!({"expectedHp":10,"delta":0}),
        json!({"expectedHp":10,"delta":2}),
        json!({"expectedHp":10,"delta":1}),
    ] {
        assert_eq!(
            rpc(&app, "AdjustPlayerHp", Some(token), body).await.0,
            StatusCode::BAD_REQUEST
        );
    }
    let (status, changed) = rpc(
        &app,
        "AdjustPlayerHp",
        Some(token),
        json!({"expectedHp":10,"delta":-1}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let view: Value = serde_json::from_str(changed["playerJson"].as_str().unwrap()).unwrap();
    assert_eq!(view["character"]["hp"], 9);
    assert_eq!(
        rpc(
            &app,
            "AdjustPlayerHp",
            Some(token),
            json!({"expectedHp":10,"delta":-1})
        )
        .await
        .1["code"],
        "aborted"
    );
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(token), json!({})).await,
        (StatusCode::OK, changed.clone())
    );
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(token), json!({})).await,
        (StatusCode::OK, changed)
    );
    let (_, read) = rpc(&app, "ReadLedger", Some(TOKEN), json!({})).await;
    let actual: Collection =
        serde_json::from_str(read["collectionJson"].as_str().unwrap()).unwrap();
    let mut expected = fixture.clone();
    expected.characters[0].character.change_hp(-1);
    assert_eq!(actual, expected);
    assert_eq!(read["revision"], "2");
    assert!(!read.to_string().contains(token));
    let (_, second) = rpc(
        &app,
        "CreateInvite",
        Some(TOKEN),
        json!({"campaign":6,"character":2,"map":8}),
    )
    .await;
    let (_, second_join) = rpc(&app, "JoinPlayer", None, json!({"code":second["code"]})).await;
    let second_token = second_join["token"].as_str().unwrap();
    let (_, second_view) = rpc(&app, "ReadPlayer", Some(second_token), json!({})).await;
    assert!(
        second_view["playerJson"]
            .as_str()
            .unwrap()
            .contains("PRIVATE-other-hero")
    );
    assert!(
        !second_view["playerJson"]
            .as_str()
            .unwrap()
            .contains("Meet at dawn")
    );
    let (_, pending) = rpc(&app, "CreateInvite", Some(TOKEN), invite_request.clone()).await;
    assert_eq!(
        rpc(
            &app,
            "RevokePlayer",
            Some(TOKEN),
            json!({"grantId":pending["grantId"]})
        )
        .await
        .0,
        StatusCode::OK
    );
    assert_eq!(
        rpc(&app, "JoinPlayer", None, json!({"code":pending["code"]}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(&app, "RevokePlayer", Some(TOKEN), json!({"grantId":id}))
            .await
            .0,
        StatusCode::OK
    );
    assert_eq!(
        rpc(&app, "RevokePlayer", Some(TOKEN), json!({"grantId":id}))
            .await
            .0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(token), json!({})).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(second_token), json!({}))
            .await
            .0,
        StatusCode::OK
    );
    assert_eq!(
        rpc(&router(make()), "ReadPlayer", Some(second_token), json!({}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    for _ in 0..9 {
        assert_eq!(
            rpc(&app, "CreateInvite", Some(TOKEN), invite_request.clone())
                .await
                .0,
            StatusCode::OK
        );
    }
    assert_eq!(
        rpc(&app, "CreateInvite", Some(TOKEN), invite_request.clone())
            .await
            .0,
        StatusCode::TOO_MANY_REQUESTS
    );
    let mut zero = actual.clone();
    zero.characters[1].character.change_hp(-10);
    assert_eq!(
        rpc(
            &app,
            "WriteLedger",
            Some(TOKEN),
            json!({"expectedRevision":"2","collectionJson":serde_json::to_string(&zero).unwrap()})
        )
        .await
        .0,
        StatusCode::OK
    );
    assert_eq!(
        rpc(
            &app,
            "AdjustPlayerHp",
            Some(second_token),
            json!({"expectedHp":0,"delta":1})
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
    let mut removed = actual;
    removed
        .campaigns
        .apply(
            serde_json::from_value(json!({"operation":"remove_party_member","campaign":6,"id":7}))
                .unwrap(),
        )
        .unwrap();
    assert_eq!(rpc(&app,"WriteLedger",Some(TOKEN),json!({"expectedRevision":"3","collectionJson":serde_json::to_string(&removed).unwrap()})).await.0,StatusCode::OK);
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(second_token), json!({}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn invitation_can_only_be_consumed_once_concurrently() {
    let app = router(Ledger::new(Connection::open_in_memory().unwrap(), TOKEN).unwrap());
    let payload = serde_json::to_string(&role_fixture()).unwrap();
    rpc(
        &app,
        "WriteLedger",
        Some(TOKEN),
        json!({"expectedRevision":"0","collectionJson":payload}),
    )
    .await;
    let (_, invite) = rpc(
        &app,
        "CreateInvite",
        Some(TOKEN),
        json!({"campaign":1,"character":1}),
    )
    .await;
    let barrier = std::sync::Arc::new(tokio::sync::Barrier::new(2));
    let spawn_join = || {
        let app = app.clone();
        let barrier = barrier.clone();
        let body = json!({"code":invite["code"]});
        tokio::spawn(async move {
            barrier.wait().await;
            rpc(&app, "JoinPlayer", None, body).await
        })
    };
    let left = spawn_join();
    let right = spawn_join();
    let (a, b) = (left.await.unwrap(), right.await.unwrap());
    assert!(
        (a.0 == StatusCode::OK && b.0 == StatusCode::UNAUTHORIZED)
            || (b.0 == StatusCode::OK && a.0 == StatusCode::UNAUTHORIZED)
    );
    let token = if a.0 == StatusCode::OK {
        a.1["token"].as_str().unwrap()
    } else {
        b.1["token"].as_str().unwrap()
    }
    .to_owned();
    let spawn_adjust = || {
        let app = app.clone();
        let barrier = barrier.clone();
        let token = token.clone();
        tokio::spawn(async move {
            barrier.wait().await;
            rpc(
                &app,
                "AdjustPlayerHp",
                Some(&token),
                json!({"expectedHp":10,"delta":-1}),
            )
            .await
        })
    };
    let left = spawn_adjust();
    let right = spawn_adjust();
    let (a, b) = (left.await.unwrap(), right.await.unwrap());
    assert!(
        (a.0 == StatusCode::OK && b.1["code"] == "aborted")
            || (b.0 == StatusCode::OK && a.1["code"] == "aborted")
    );
    let (_, view) = rpc(&app, "ReadPlayer", Some(&token), json!({})).await;
    assert_eq!(
        serde_json::from_str::<Value>(view["playerJson"].as_str().unwrap()).unwrap()["character"]["hp"],
        9
    );
    let (_, state) = rpc(&app, "ReadLedger", Some(TOKEN), json!({})).await;
    assert_eq!(state["revision"], "2");
}

#[tokio::test]
async fn durable_bounded_history_migrates_old_db_and_restores_as_new_revision() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("history.sqlite3");
    let fixture = role_fixture();
    {
        let db = Connection::open(&path).unwrap();
        db.execute_batch("CREATE TABLE ledger (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL CHECK(revision>=0), payload TEXT NOT NULL);").unwrap();
        db.execute(
            "INSERT INTO ledger VALUES(1,7,?1)",
            [serde_json::to_string(&fixture).unwrap()],
        )
        .unwrap();
    }
    let make = || Ledger::new(Connection::open(&path).unwrap(), TOKEN).unwrap();
    let app = router(make().with_player(PLAYER_TOKEN, 1, 1, None).unwrap());
    let (status, initial) = rpc(&app, "ListRevisions", Some(TOKEN), json!({})).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(initial["revisions"], json!(["7"]));
    for (method, body) in [
        ("ListRevisions", json!({})),
        ("ReadRevision", json!({"revision":"7"})),
        (
            "RestoreRevision",
            json!({"revision":"7","expectedRevision":"8"}),
        ),
    ] {
        for token in [None, Some(PLAYER_TOKEN), Some("incorrect")] {
            assert_eq!(
                rpc(&app, method, token, body.clone()).await.0,
                StatusCode::UNAUTHORIZED
            );
        }
    }
    for body in [
        json!({}),
        json!({"revision":"7"}),
        json!({"expectedRevision":"8"}),
    ] {
        assert_eq!(
            rpc(&app, "RestoreRevision", Some(TOKEN), body).await.0,
            StatusCode::BAD_REQUEST
        );
    }
    let (_, original) = rpc(&app, "ReadRevision", Some(TOKEN), json!({"revision":"7"})).await;
    assert_eq!(
        serde_json::from_str::<Collection>(original["collectionJson"].as_str().unwrap()).unwrap(),
        fixture
    );
    let (_, invite) = rpc(
        &app,
        "CreateInvite",
        Some(TOKEN),
        json!({"campaign":1,"character":1,"map":4}),
    )
    .await;
    let (_, joined) = rpc(&app, "JoinPlayer", None, json!({"code":invite["code"]})).await;
    let player = joined["token"].as_str().unwrap();
    assert_eq!(
        rpc(
            &app,
            "AdjustPlayerHp",
            Some(player),
            json!({"expectedHp":10,"delta":-1})
        )
        .await
        .0,
        StatusCode::OK
    );
    let (_, after_hp) = rpc(&app, "ReadLedger", Some(TOKEN), json!({})).await;
    assert_eq!(after_hp["revision"], "8");
    assert_eq!(
        rpc(&app, "ReadRevision", Some(TOKEN), json!({"revision":"7"}))
            .await
            .1,
        original
    );
    assert_eq!(
        rpc(
            &app,
            "WriteLedger",
            Some(TOKEN),
            json!({"expectedRevision":"7","collectionJson":original["collectionJson"]})
        )
        .await
        .1["code"],
        "aborted"
    );
    assert_eq!(
        rpc(&app, "ListRevisions", Some(TOKEN), json!({})).await.1["revisions"],
        json!(["8", "7"])
    );
    assert_eq!(
        rpc(
            &app,
            "ReadRevision",
            Some(TOKEN),
            json!({"revision":"18446744073709551615"})
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        rpc(&app, "ReadRevision", Some(TOKEN), json!({"revision":"6"}))
            .await
            .0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        rpc(
            &app,
            "RestoreRevision",
            Some(TOKEN),
            json!({"revision":"8","expectedRevision":"8"})
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        rpc(
            &app,
            "RestoreRevision",
            Some(TOKEN),
            json!({"revision":"6","expectedRevision":"8"})
        )
        .await
        .0,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        rpc(
            &app,
            "RestoreRevision",
            Some(TOKEN),
            json!({"revision":"7","expectedRevision":"9"})
        )
        .await
        .1["code"],
        "aborted"
    );
    assert_eq!(
        rpc(&app, "ReadPlayer", Some(player), json!({})).await.0,
        StatusCode::OK
    );
    let (_, pending) = rpc(
        &app,
        "CreateInvite",
        Some(TOKEN),
        json!({"campaign":1,"character":1}),
    )
    .await;
    let (status, restored) = rpc(
        &app,
        "RestoreRevision",
        Some(TOKEN),
        json!({"revision":"7","expectedRevision":"8"}),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(restored["revision"], "9");
    assert_eq!(restored["collectionJson"], original["collectionJson"]);
    assert_eq!(
        rpc(&app, "ReadRevision", Some(TOKEN), json!({"revision":"8"}))
            .await
            .1,
        after_hp
    );
    for token in [player, PLAYER_TOKEN] {
        assert_eq!(
            rpc(&app, "ReadPlayer", Some(token), json!({})).await.0,
            StatusCode::UNAUTHORIZED
        );
    }
    assert_eq!(
        rpc(&app, "JoinPlayer", None, json!({"code":pending["code"]}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    let (_, fresh) = rpc(
        &app,
        "CreateInvite",
        Some(TOKEN),
        json!({"campaign":1,"character":1}),
    )
    .await;
    let (_, fresh_join) = rpc(&app, "JoinPlayer", None, json!({"code":fresh["code"]})).await;
    assert_eq!(
        rpc(&app, "ReadPlayer", fresh_join["token"].as_str(), json!({}))
            .await
            .0,
        StatusCode::OK
    );
    let mut fixture = fixture;
    for rev in 9..20 {
        fixture.campaigns.campaigns[0].notes = format!("Changed {rev}");
        assert_eq!(rpc(&app,"WriteLedger",Some(TOKEN),json!({"expectedRevision":rev.to_string(),"collectionJson":serde_json::to_string(&fixture).unwrap()})).await.0,StatusCode::OK);
    }
    let expected: Vec<String> = (12..=20).rev().map(|r| r.to_string()).collect();
    assert_eq!(
        rpc(&app, "ListRevisions", Some(TOKEN), json!({})).await.1["revisions"],
        json!(expected)
    );
    assert_eq!(
        rpc(&app, "ReadRevision", Some(TOKEN), json!({"revision":"11"}))
            .await
            .0,
        StatusCode::NOT_FOUND
    );
    drop(app);
    let restarted = router(make());
    assert_eq!(
        rpc(&restarted, "ListRevisions", Some(TOKEN), json!({}))
            .await
            .1["revisions"],
        json!(expected)
    );
    let (_, current) = rpc(
        &restarted,
        "ReadRevision",
        Some(TOKEN),
        json!({"revision":"20"}),
    )
    .await;
    assert_eq!(
        serde_json::from_str::<Collection>(current["collectionJson"].as_str().unwrap()).unwrap(),
        fixture
    );
}
