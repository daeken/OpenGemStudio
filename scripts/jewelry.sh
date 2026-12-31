#!/bin/sh
# Standard library only. The prebuilt module is checked in for ordinary web builds.
set -eu
cd "$(dirname "$0")/.."
rustc --edition 2024 --target wasm32-unknown-unknown --crate-type cdylib \
  -C opt-level=3 -C lto=fat -C codegen-units=1 -C panic=abort -C strip=symbols \
  --remap-path-prefix "$(pwd)"=. --remap-path-prefix "$(rustc --print sysroot)"=/rust \
  jewelry-renderer/lib.rs -o src/jewelry/jewelry_bg.wasm
chmod 644 src/jewelry/jewelry_bg.wasm
