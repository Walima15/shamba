#!/bin/bash
set -euo pipefail

export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"

ADDR="${1:-$(solana address)}"
LAMPORTS="${2:-2000000000}"

echo "Wallet: $ADDR"
echo "Requesting $(awk "BEGIN {print $LAMPORTS/1000000000}") SOL on devnet..."

if solana airdrop "$(awk "BEGIN {print $LAMPORTS/1000000000}")" "$ADDR" --url https://api.devnet.solana.com; then
  solana balance "$ADDR"
  exit 0
fi

echo "RPC airdrop failed; trying faucet.solana.com..."
RESP="$(curl -fsS -m 60 -X POST "https://faucet.solana.com/api/request-airdrop" \
  -H "Content-Type: application/json" \
  -d "{\"network\":\"devnet\",\"address\":\"$ADDR\",\"amount\":$LAMPORTS}")" || true
echo "$RESP"

sleep 5
solana balance "$ADDR" --url https://api.devnet.solana.com