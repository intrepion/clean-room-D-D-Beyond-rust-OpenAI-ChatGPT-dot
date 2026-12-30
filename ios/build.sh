#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk=iphonesimulator
case "$(uname -m)" in arm64) arch=arm64; target=aarch64-apple-ios-sim;; x86_64) arch=x86_64; target=x86_64-apple-ios;; *) exit 2;; esac
export SDKROOT="$(xcrun --sdk "$sdk" --show-sdk-path)"
export IPHONEOS_DEPLOYMENT_TARGET=17.0
cargo build --locked --release -p wayfarer-mobile --target "$target"
out="$PWD/target/Wayfarer.app"
mkdir -p "$out"
xcrun --sdk "$sdk" swiftc -swift-version 6 -parse-as-library -target "$arch-apple-ios17.0-simulator" -sdk "$SDKROOT" -I "$PWD/ios/Bridge" ios/Ledger.swift ios/WayfarerApp.swift "target/$target/release/libwayfarer_mobile.a" -o "$out/Wayfarer"
cp ios/Info.plist LICENSE NOTICE.md "$out/"
echo "$out (unsigned simulator candidate)"
