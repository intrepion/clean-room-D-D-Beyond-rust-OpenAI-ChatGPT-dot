#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
target="${CARGO_TARGET_DIR:-$PWD/target}"
CARGO_TARGET_DIR="$target" cargo build --locked --release -p wayfarer-mobile
mkdir -p "$target/wayfarer-ios-host"
swiftc -swift-version 6 -I "$PWD/ios/Bridge" ios/Ledger.swift ios/Tests/BridgeSmoke.swift "$target/release/libwayfarer_mobile.a" -o "$target/wayfarer-ios-host/bridge-smoke"
"$target/wayfarer-ios-host/bridge-smoke"
