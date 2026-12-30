#!/bin/sh
# Browser builds use the checked-in modules. Rebuild only after a Rust edit.
set -eu
cd "$(dirname "$0")/.."
if test "$(wasm-bindgen --version)" != "wasm-bindgen 0.2.131"; then
  echo 'Install wasm-bindgen-cli 0.2.131 to match optics/Cargo.lock.' >&2
  exit 1
fi
mkdir -p src/optics/bindings
build_module() {
  name=$1
  shift
  cargo build --manifest-path optics/Cargo.toml --locked --release --target wasm32-unknown-unknown "$@"
  wasm-bindgen --target web --out-dir src/optics/bindings --out-name "$name" \
    "${CARGO_TARGET_DIR:-optics/target}/wasm32-unknown-unknown/release/opengem_optics.wasm"
  node scripts/finalize-optics.mjs "$name"
}
build_module pleochroma
build_module psdd --no-default-features --features psdd
node scripts/optics-notices.mjs
sh scripts/notices.sh
