#!/usr/bin/env bash
# Build the tinyasr speech recognition library (Rust, C API) for iOS and Android.
#
# Output (committed, like CTranslate2's):
#   ios/TinyAsr/frameworks/libtinyasr.xcframework   (ios-arm64, ios-arm64-simulator)
#   ios/TinyAsr/include/tinyasr.h
#   android/app/src/main/cpp/tinyasr/<abi>/libtinyasr.a   (arm64-v8a, armeabi-v7a, x86, x86_64)
#   android/app/src/main/cpp/tinyasr/include/tinyasr.h
#
# Source: kessenma/tinyasr at a pinned commit (upstream dkaraush/tinyasr c2e03f2 plus the beam
# fallback of dkaraush/tinyasr#92, see docs/features/voice-tinyasr-plan.md D2). Change
# TINYASR_COMMIT only together with the model pins in packages/shared/src/media/speechModels.ts
# (the library reads model files of its own version).
#
# Prerequisites: Xcode, rustup/cargo (https://rustup.rs), Android NDK.
# Usage: bash apps/mobile/scripts/build-tinyasr.sh [--ios-only|--android-only]
#   ANDROID_NDK_HOME  NDK to link with (default: newest under ~/Library/Android/sdk/ndk)

set -euo pipefail

TINYASR_REPO="https://github.com/kessenma/tinyasr.git"
TINYASR_COMMIT="8cdeb47043355b4f6531887317f77de45cca6c10"
IOS_DEPLOYMENT_TARGET="15.1"
ANDROID_API="24"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
MOBILE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BUILD_ROOT="$MOBILE_DIR/.tinyasr-build"
SRC="$BUILD_ROOT/tinyasr"
IOS_OUT="$MOBILE_DIR/ios/TinyAsr"
ANDROID_OUT="$MOBILE_DIR/android/app/src/main/cpp/tinyasr"

DO_IOS=1
DO_ANDROID=1
case "${1:-}" in
  --ios-only) DO_ANDROID=0 ;;
  --android-only) DO_IOS=0 ;;
  "") ;;
  *) echo "unknown option: $1" >&2; exit 2 ;;
esac

export PATH="$HOME/.cargo/bin:$PATH"
command -v cargo >/dev/null || { echo "cargo not found: install rustup (https://rustup.rs)" >&2; exit 1; }

# Release profile without debug info: the unstripped archive is ~23 MB per slice, mostly DWARF.
export CARGO_PROFILE_RELEASE_DEBUG=0
export CARGO_PROFILE_RELEASE_STRIP=none

########################################
# Source at the pinned commit
########################################
mkdir -p "$BUILD_ROOT"
if [ ! -d "$SRC/.git" ]; then
  git init -q "$SRC"
  git -C "$SRC" remote add origin "$TINYASR_REPO"
fi
if [ "$(git -C "$SRC" rev-parse HEAD 2>/dev/null || true)" != "$TINYASR_COMMIT" ]; then
  git -C "$SRC" fetch -q --depth 1 origin "$TINYASR_COMMIT"
  git -C "$SRC" checkout -q --detach "$TINYASR_COMMIT"
fi
echo "tinyasr at $(git -C "$SRC" rev-parse HEAD)"

build_target() {
  local target="$1"
  rustup target add "$target" >/dev/null
  (cd "$SRC" && cargo build --release --features c-api --target "$target" --quiet)
}

size_of() { stat -f %z "$1" 2>/dev/null || stat -c %s "$1"; }

########################################
# iOS: device + simulator xcframework
########################################
if [ "$DO_IOS" = 1 ]; then
  export IPHONEOS_DEPLOYMENT_TARGET="$IOS_DEPLOYMENT_TARGET"
  STAGE="$BUILD_ROOT/ios-stage"
  rm -rf "$STAGE"
  mkdir -p "$STAGE/headers"
  cp "$SRC/include/tinyasr.h" "$STAGE/headers/"
  for target in aarch64-apple-ios aarch64-apple-ios-sim; do
    echo "== $target"
    build_target "$target"
    mkdir -p "$STAGE/$target"
    cp "$SRC/target/$target/release/libtinyasr.a" "$STAGE/$target/libtinyasr.a"
    xcrun strip -S -x "$STAGE/$target/libtinyasr.a" 2>/dev/null || xcrun strip -S "$STAGE/$target/libtinyasr.a"
  done
  rm -rf "$IOS_OUT/frameworks" "$IOS_OUT/include"
  mkdir -p "$IOS_OUT/frameworks" "$IOS_OUT/include"
  xcodebuild -create-xcframework \
    -library "$STAGE/aarch64-apple-ios/libtinyasr.a" \
    -library "$STAGE/aarch64-apple-ios-sim/libtinyasr.a" \
    -output "$IOS_OUT/frameworks/libtinyasr.xcframework" >/dev/null
  cp "$SRC/include/tinyasr.h" "$IOS_OUT/include/"
  cp "$SRC/LICENSE" "$IOS_OUT/LICENSE-tinyasr"
fi

########################################
# Android: four ABIs
########################################
if [ "$DO_ANDROID" = 1 ]; then
  NDK="${ANDROID_NDK_HOME:-}"
  if [ -z "$NDK" ]; then
    NDK="$(ls -d "$HOME"/Library/Android/sdk/ndk/* 2>/dev/null | sort -V | tail -1)"
  fi
  [ -d "$NDK" ] || { echo "Android NDK not found (set ANDROID_NDK_HOME)" >&2; exit 1; }
  TOOLCHAIN="$(ls -d "$NDK"/toolchains/llvm/prebuilt/* | head -1)/bin"
  echo "NDK: $NDK"

  # rust target | NDK clang prefix | Android ABI
  ANDROID_TARGETS=(
    "aarch64-linux-android|aarch64-linux-android|arm64-v8a"
    "armv7-linux-androideabi|armv7a-linux-androideabi|armeabi-v7a"
    "i686-linux-android|i686-linux-android|x86"
    "x86_64-linux-android|x86_64-linux-android|x86_64"
  )
  rm -rf "$ANDROID_OUT"
  mkdir -p "$ANDROID_OUT/include"
  cp "$SRC/include/tinyasr.h" "$ANDROID_OUT/include/"
  cp "$SRC/LICENSE" "$ANDROID_OUT/LICENSE-tinyasr"
  for entry in "${ANDROID_TARGETS[@]}"; do
    IFS='|' read -r target clang abi <<<"$entry"
    echo "== $target ($abi)"
    env_target="$(echo "$target" | tr 'a-z-' 'A-Z_')"
    export "CARGO_TARGET_${env_target}_LINKER=$TOOLCHAIN/${clang}${ANDROID_API}-clang"
    export "CC_${target//-/_}=$TOOLCHAIN/${clang}${ANDROID_API}-clang"
    export "AR_${target//-/_}=$TOOLCHAIN/llvm-ar"
    if [ "$abi" = "armeabi-v7a" ]; then
      # tinyasr's 32-bit ARM kernels are NEON inline assembly; Rust's armv7 Android target
      # leaves NEON off, the NDK (and every armv7 phone Android 7+ runs on) has it.
      export "CARGO_TARGET_${env_target}_RUSTFLAGS=-C target-feature=+neon"
    fi
    build_target "$target"
    mkdir -p "$ANDROID_OUT/$abi"
    cp "$SRC/target/$target/release/libtinyasr.a" "$ANDROID_OUT/$abi/libtinyasr.a"
    "$TOOLCHAIN/llvm-strip" --strip-debug "$ANDROID_OUT/$abi/libtinyasr.a"
    # Rust's std objects carry LLVM bitcode for LTO (~13 MB a slice); the app links them as
    # plain objects, so drop it.
    "$TOOLCHAIN/llvm-objcopy" --remove-section=.llvmbc --remove-section=.llvmcmd \
      "$ANDROID_OUT/$abi/libtinyasr.a"
  done
fi

########################################
# Sizes
########################################
echo ""
echo "=== Output (bytes) ==="
if [ "$DO_IOS" = 1 ]; then
  for f in "$IOS_OUT"/frameworks/libtinyasr.xcframework/*/libtinyasr.a; do
    echo "$(size_of "$f")  ${f#"$MOBILE_DIR"/}"
  done
fi
if [ "$DO_ANDROID" = 1 ]; then
  for f in "$ANDROID_OUT"/*/libtinyasr.a; do
    echo "$(size_of "$f")  ${f#"$MOBILE_DIR"/}"
  done
fi
echo "Next: cd apps/mobile/ios && pod install"
