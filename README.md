# Shamba

Shamba is a Solana program and dashboard for solar sensor kits around Lusaka, Zambia. Each kit signs batches of rainfall, soil moisture, and temperature readings. The program stores a hash and summary of each batch, not the raw samples. Nearby kits can flag a reading that disagrees with their own. Hosts earn uptime and accuracy points; a flagged batch drops that batch's accuracy points.

This repository is the local project as it stood before being published. The on-chain program is **not yet deployed on devnet**.

## Architecture

### On-chain program (`programs/shamba`)

Anchor program `shamba` (version 0.1.0). It keeps three kinds of account:

- **Network** — one per deployment. Authority, device and reading counters, and the disagreement thresholds a flag must beat.
- **Device** — one per sensor public key. Owner, rounded GPS (about 111 m), sensor type, and reward points.
- **ReadingLog** — one fixed-size ring per sensor, with the last 16 batch summaries. Registration pays the rent deposit once; later submissions pay only the transaction fee.

Instructions:

- `initialize` — create the network account. Run once per deployment.
- `register_device` — the owner wallet registers a sensor key and location.
- `submit_reading` — the sensor signs the transaction (a separate payer may cover the fee). The program checks timestamps and physical ranges, then writes a hash plus sums into the ring.
- `flag_reading` — a nearby device flags a stored batch that disagrees beyond the rainfall, moisture, or temperature threshold (5.0 mm, 15.0%, or 3.0 °C by default) and is within 10 km and 15 minutes. The program does not decide which kit is the outlier; that comparison is left to the cross-check service.

### SDK, dashboard, simulator, and cross-check

- `sdk/` — TypeScript helpers for instruction encoding, account decoding, PDAs, and devnet RPC calls.
- `web/` — Next.js dashboard (Phantom wallet, map, leaderboard, rainfall chart, flagged readings, and a public readings API).
- `simulator/` — registers a fleet of ten kits around Lusaka (one reports faulty rainfall) and submits readings.
- `services/cross-check/` — compares each device with the median of neighbours inside 10 km and, if it is an outlier, submits `flag_reading`.

## Devnet program ID

The intended program ID, also set in `Anchor.toml`, `declare_id!`, and `sdk/src/constants.ts`, is:

```
4wqcqpkmNrj8RSNB8HdvNGx1uC8LbAMozigurQWnsVrj
```

`Anchor.toml` targets **devnet**. The matching program keypair lives at `keys/shamba-program.json` on the machine that built it and is **not** in this repository. A compiled `.so` alone is not enough to deploy at this address.

## Current status

- Program, LiteSVM tests, TypeScript SDK, dashboard, simulator, and cross-check service are written.
- Rewards are on-chain points only; there is no token.
- The program has been built locally, but it is not deployed on devnet yet. The dashboard shows a notice until the program account exists, and `scripts/wsl-build.sh` runs tests without deploying.

## Prerequisites

- Rust 1.89 (pinned in `rust-toolchain.toml`)
- Anchor 1.1.2 (`avm use 1.1.2`) and the Solana CLI
- Node.js (the app was developed with a current Node 20+ toolchain)
- For the WSL helper scripts: Ubuntu/WSL with `avm`, `anchor`, `solana`, and `cargo` on `PATH`

The Solana CLI wallet path used by Anchor is `~/.config/solana/id.json`. Fund that address with devnet SOL before deploying or running the simulator (the simulator requires at least 0.05 SOL). Official faucet: <https://faucet.solana.com>.

## Build and test

Install the TypeScript dependencies at the repo root:

```bash
npm install
```

Run the SDK codec tests:

```bash
npm test
```

Build and test the on-chain program from WSL, in this repository:

```bash
bash scripts/wsl-build.sh
```

That script selects Anchor 1.1.2, runs `anchor build`, then:

```bash
cargo test -p shamba -- --nocapture
```

The LiteSVM tests load `target/deploy/shamba.so` (or the copy under `$CARGO_TARGET_DIR/deploy`). They expect a local `keys/shamba-program.json`, which the script copies to `target/deploy/shamba-keypair.json` before the build. You can also run `anchor test`; that is what the test module itself documents.

## Deploy (devnet)

After the program keypair is in place and the wallet has devnet SOL:

```bash
bash scripts/wsl-deploy.sh
```

This runs `anchor build`, then `anchor program deploy --provider.cluster devnet`, then `solana program show` for the program ID above.

Helper scripts `scripts/faucet.sh` and `scripts/faucet-alt.sh` request devnet SOL for the CLI wallet (or for an address you pass as the first argument).

## Run the dashboard, simulator, and cross-check

Install the dashboard dependencies once:

```bash
npm install --prefix web
```

Start the Next.js app (from the repo root):

```bash
npm run dev
```

Or build it from `web/`:

```bash
npm run build --prefix web
```

The dashboard uses the public devnet RPC at `https://api.devnet.solana.com`. Connect Phantom on **devnet**. Until the program is deployed, the UI reports that it is not on devnet yet.

The public readings endpoint is:

```
/api/readings?lat=-15.4167&lon=28.2833&radiusKm=30
```

After the program is deployed and the payer has devnet SOL, simulate a fleet (creates gitignored keypairs under `keys/`):

```bash
npm run sim -- --once    # one round, then exit
npm run sim              # one round, then every 5 minutes
```

To flag outliers against the neighbour median:

```bash
npm run cross-check
```

## Repository layout

```
programs/shamba/   Anchor program and LiteSVM tests
sdk/               TypeScript SDK
web/               Next.js dashboard
simulator/         Devnet sensor fleet
services/          Cross-check service
scripts/           WSL build, deploy, and faucet helpers
keys/              Public program ID (`.pub`); signing keypairs are gitignored
```

## License

MIT © 2026 Mwila Alfred Walima
