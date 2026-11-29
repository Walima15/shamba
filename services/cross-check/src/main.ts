/**
 * Compare each device with kits inside 10 km.
 * If its latest batch is far from the neighbor median, a nearby kit flags it.
 *
 *   npm run cross-check
 *
 * Uses the keypairs in keys/devices. The payer in keys/payer.json pays the fee.
 */
import { connection, fetchDevices, fetchLogs, flagReading, latestSlot, networkAccount, programIsDeployed } from "../../sdk/src/chain.ts";
import { metersBetween } from "../../sdk/src/geo.ts";
import { keyPath, loadOrCreateKeypair } from "../../sdk/src/keys.ts";
import { loadFleet } from "../../simulator/src/fleet.ts";
import type { DeviceAccount, ReadingSlot } from "../../sdk/src/codec.ts";

type Row = { device: DeviceAccount; slot: ReadingSlot };

function average(sum: number, count: number): number {
  return Math.trunc(sum / count);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

async function main() {
  const rpc = connection();
  if (!(await programIsDeployed(rpc))) {
    console.error("The Shamba program is not on devnet yet.");
    process.exit(1);
  }
  const network = await networkAccount(rpc);
  if (!network) {
    console.error("Run the simulator once so the network account exists.");
    process.exit(1);
  }

  const payer = loadOrCreateKeypair(keyPath("payer.json"));
  const keys = new Map(loadFleet().map((device) => [device.keypair.publicKey.toBase58(), device.keypair]));
  const logs = new Map((await fetchLogs(rpc)).map((log) => [log.device.toBase58(), log]));
  const rows: Row[] = [];
  for (const device of await fetchDevices(rpc)) {
    const log = logs.get(device.deviceKey.toBase58());
    if (!log) continue;
    const slot = latestSlot(log);
    if (!slot || slot.flagged === 1) continue;
    rows.push({ device, slot });
  }

  let flagged = 0;
  for (const suspect of rows) {
    const neighbors = rows.filter((other) => {
      if (other.device.deviceKey.equals(suspect.device.deviceKey)) return false;
      const meters = metersBetween(
        suspect.device.latE4,
        suspect.device.lonE4,
        other.device.latE4,
        other.device.lonE4,
      );
      if (meters > Number(network.nearbyMeters)) return false;
      const gap = Number(suspect.slot.lastTs - other.slot.lastTs);
      return Math.abs(gap) <= 15 * 60;
    });
    if (neighbors.length < 2) {
      console.log(`${suspect.device.deviceKey.toBase58()} has ${neighbors.length} neighbor readings. Need 2.`);
      continue;
    }

    const rain = average(suspect.slot.rainfallSumX10, suspect.slot.sampleCount);
    const moisture = average(suspect.slot.moistureSumX10, suspect.slot.sampleCount);
    const temperature = average(suspect.slot.tempSumX10, suspect.slot.sampleCount);
    const rainMedian = median(neighbors.map((row) => average(row.slot.rainfallSumX10, row.slot.sampleCount)));
    const moistureMedian = median(neighbors.map((row) => average(row.slot.moistureSumX10, row.slot.sampleCount)));
    const temperatureMedian = median(neighbors.map((row) => average(row.slot.tempSumX10, row.slot.sampleCount)));
    const disagrees =
      Math.abs(rain - rainMedian) > network.rainfallThresholdX10 ||
      Math.abs(moisture - moistureMedian) > network.moistureThresholdX10 ||
      Math.abs(temperature - temperatureMedian) > network.temperatureThresholdX10;
    if (!disagrees) continue;

    const witness = neighbors.reduce((best, row) => {
      const score = Math.abs(average(row.slot.rainfallSumX10, row.slot.sampleCount) - rainMedian);
      const bestScore = Math.abs(average(best.slot.rainfallSumX10, best.slot.sampleCount) - rainMedian);
      return score < bestScore ? row : best;
    });
    const flagger = keys.get(witness.device.deviceKey.toBase58());
    if (!flagger) {
      console.log("No local key for witness", witness.device.deviceKey.toBase58());
      continue;
    }
    const signature = await flagReading(
      rpc,
      payer,
      flagger,
      suspect.device.deviceKey,
      suspect.slot.seq,
      witness.slot.seq,
    );
    flagged += 1;
    console.log("Flagged", suspect.device.deviceKey.toBase58(), signature);
  }
  console.log(flagged === 0 ? "No outliers." : `Flagged ${flagged} reading${flagged === 1 ? "" : "s"}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
