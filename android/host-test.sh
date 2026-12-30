#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
target="${CARGO_TARGET_DIR:-$PWD/target}"
java_home="${JAVA_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")}"
CARGO_TARGET_DIR="$target" cargo build --locked --release -p wayfarer-mobile
dir="$target/wayfarer-jni-host"
mkdir -p "$dir"
cc -shared -fPIC -Wall -Wextra -Werror -I"$java_home/include" -I"$java_home/include/linux" -Icrates/mobile/include android/app/src/main/cpp/wayfarer_jni.c "$target/release/libwayfarer_mobile.a" -ldl -lpthread -lm -o "$dir/libwayfarer_jni.so"
kotlinc android/app/src/main/java/com/intrepion/wayfarer/NativeBridge.kt android/tests/BridgeSmoke.kt -include-runtime -d "$dir/bridge-smoke.jar"
"$java_home/bin/java" -Djava.library.path="$dir" -jar "$dir/bridge-smoke.jar"
