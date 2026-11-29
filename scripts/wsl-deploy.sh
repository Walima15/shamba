#!/bin/bash
set -euo pipefail

export PATH="$HOME/.local/share/solana/install/active_release/bin:$HOME/.cargo/bin:$HOME/.avm/bin:$PATH"
source "$HOME/.cargo/env" 2>/dev/null || true

# Resolve the repo root from this script so it works in any clone.
# On WSL, building into the Windows filesystem is slow, so artifacts go here.
PROJECT="$(cd "$(dirname "$0")/.." && pwd)"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HOME/shamba-target}"
cd "$PROJECT"

avm use 1.1.2
mkdir -p target/deploy "$CARGO_TARGET_DIR/deploy"
cp -f keys/shamba-program.json target/deploy/shamba-keypair.json
cp -f keys/shamba-program.json "$CARGO_TARGET_DIR/deploy/shamba-keypair.json"

anchor build
cp -f "$CARGO_TARGET_DIR/deploy/shamba.so" target/deploy/shamba.so

solana balance
anchor program deploy --provider.cluster devnet

solana program show 4wqcqpkmNrj8RSNB8HdvNGx1uC8LbAMozigurQWnsVrj