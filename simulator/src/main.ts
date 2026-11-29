/**
 * Devnet sensor simulator.
 *
 *   npm run sim              submit once, then every 5 minutes
 *   npm run sim -- --once    submit one round and exit
 *
 * Keypairs are created under keys/ and are gitignored.
 * The payer address needs devnet SOL from https://faucet.solana.com
 */
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import {
  connection,
  fetchDevices,
  initializeNetwork,
  networkAccount,
  programIsDeployed,
  registerDevice,
  submitReading,
} from "../../sdk/src/chain.ts";
import { keyPath, loadOrCreateKeypair } from "../../sdk/src/keys.ts";
import { toE4 } from "../../sdk/src/geo.ts";
import { loadFleet, readingFor, type PlannedDevice } from "./fleet.ts";

const INTERVAL_MS = Number(process.env.SHAMBA_INTERVAL_MS ?? 5 * 60 * 1000);
const once = process.argv.includes("--once");

async function main() {
  const rpc = connection();
  const payer = loadOrCreateKeypair(keyPath("payer.json"));
  const fleet = loadFleet();

  console.log("Payer:", payer.publicKey.toBase58());
  console.log("Fund that address with devnet SOL: https://faucet.solana.com");
  for (const device of fleet) {
    console.log(
      `${device.name}${device.faulty ? " (faulty)" : ""}: ${device.keypair.publicKey.toBase58()}`,
    );
  }

  if (!(await programIsDeployed(rpc))) {
    console.error("The Shamba program is not on this cluster yet.");
    console.error("From Ubuntu, in this folder, run: anchor test && anchor program deploy --provider.cluster devnet");
    process.exit(1);
  }

  const balance = await rpc.getBalance(payer.publicKey);
  console.log(`Payer balance: ${balance / LAMPORTS_PER_SOL} SOL`);
  if (balance < 0.05 * LAMPORTS_PER_SOL) {
    console.error("The payer needs at least 0.05 devnet SOL to register the kits.");
    process.exit(1);
  }

  if (!(await networkAccount(rpc))) {
    const signature = await initializeNetwork(rpc, payer);
    console.log("Initialized network", signature);
  }

  const existing = new Set((await fetchDevices(rpc)).map((device) => device.deviceKey.toBase58()));
  for (const device of fleet) {
    if (existing.has(device.keypair.publicKey.toBase58())) continue;
    const signature = await registerDevice(
      rpc,
      payer,
      device.keypair.publicKey,
      toE4(device.lat),
      toE4(device.lon),
      0,
    );
    console.log(`Registered ${device.name}`, signature);
  }

  const submitRound = async () => {
    const devices = await fetchDevices(rpc);
    const byKey = new Map(devices.map((device) => [device.deviceKey.toBase58(), device]));
    const now = Math.floor(Date.now() / 1000);
    for (const device of fleet) {
      const chain = byKey.get(device.keypair.publicKey.toBase58());
      if (!chain) continue;
      const signature = await submitReading(rpc, payer, device.keypair, chain.readingsSubmitted, [
        readingFor(device, now),
      ]);
      console.log(`Reading ${device.name} seq ${chain.readingsSubmitted}`, signature);
    }
  };

  await submitRound();
  if (once) return;

  console.log(`Next round in ${INTERVAL_MS / 1000} seconds. Ctrl+C to stop.`);
  setInterval(() => {
    submitRound().catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
    });
  }, INTERVAL_MS);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
