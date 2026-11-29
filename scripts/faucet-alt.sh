#!/bin/bash
set -euo pipefail

export PATH="$HOME/.local/share/solana/install/active_release/bin:$PATH"
ADDR="${1:-$(solana address)}"

echo "Funding $ADDR on devnet (no GitHub required)..."

# 1) Solana Foundation web faucet (JSON API used by the site)
curl -fsS -m 60 -X POST "https://faucet.solana.com/" \
  -H "Content-Type: application/json" \
  -d "{\"account\":\"$ADDR\",\"amount\":2,\"network\":\"devnet\"}" \
  && echo "foundation: ok" || echo "foundation: failed"

# 2) Ferric devnet faucet (separate rate limit)
curl -fsS -m 60 -X POST "https://api.devnetfaucet.org/faucet" \
  -H "Content-Type: application/json" \
  -d "{\"address\":\"$ADDR\",\"amount\":1}" \
  && echo "devnetfaucet.org: ok" || echo "devnetfaucet.org: failed"

# 3) QuickNode public endpoint (sometimes still serves airdrops)
curl -fsS -m 60 -X POST "https://faucet.quicknode.com/solana/devnet" \
  -H "Content-Type: application/json" \
  -d "{\"wallet\":\"$ADDR\"}" \
  && echo "quicknode: ok" || echo "quicknode: failed"

sleep 8
solana balance "$ADDR" --url https://api.devnet.solana.com