#!/bin/bash
set -euo pipefail

export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$HOME/.avm/bin:$PATH"
source "$HOME/.cargo/env" 2>/dev/null || true

export CARGO_HOME="$HOME/.cargo"

# Resolve the repo root from this script so it works in any clone.
# On WSL, building into the Windows filesystem is slow, so artifacts go here.
PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/shamba-target}"
cd "$PROJECT"

mkdir -p target/deploy "$CARGO_TARGET_DIR/deploy"
cp -f keys/shamba-program.json target/deploy/shamba-keypair.json
cp -f keys/shamba-program.json "$CARGO_TARGET_DIR/deploy/shamba-keypair.json"

avm use 1.1.2
anchor --version

anchor build
cp -f "$CARGO_TARGET_DIR/deploy/shamba.so" target/deploy/shamba.so 2>/dev/null || true

# LiteSVM tests only — skip devnet deploy (wallet may have no SOL yet).
cargo test -p shamba -- --nocapture