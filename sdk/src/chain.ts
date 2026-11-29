import {
  Connection,
  Keypair,
  PublicKey,
  SendTransactionError,
  Transaction,
  type Signer,
} from "@solana/web3.js";
import { DEVNET_RPC, PROGRAM_ID, SENSOR_TYPES } from "./constants";
import {
  accountDiscriminatorBase58,
  decodeDevice,
  decodeNetwork,
  decodeReadingLog,
  flagReadingIx,
  initializeIx,
  latestSlot,
  networkPda,
  registerDeviceIx,
  submitReadingIx,
  type DeviceAccount,
  type NetworkAccount,
  type ReadingLogAccount,
  type ReadingSample,
  type ReadingSlot,
} from "./codec";
import { fromE4 } from "./geo";

export function connection(): Connection {
  return new Connection(DEVNET_RPC, "confirmed");
}

export async function send(
  rpc: Connection,
  transaction: Transaction,
  signers: Signer[],
): Promise<string> {
  try {
    return await rpc.sendAndConfirmTransaction(transaction, signers, {
      commitment: "confirmed",
    });
  } catch (error) {
    if (error instanceof SendTransactionError) {
      const logs = await error.getLogs(rpc).catch(() => []);
      console.error(logs.join("\n"));
    }
    throw error;
  }
}

export async function networkAccount(rpc: Connection): Promise<NetworkAccount | null> {
  const [address] = networkPda();
  const info = await rpc.getAccountInfo(address);
  if (!info) return null;
  return decodeNetwork(Buffer.from(info.data));
}

export async function programIsDeployed(rpc: Connection): Promise<boolean> {
  const info = await rpc.getAccountInfo(PROGRAM_ID);
  return info !== null && info.executable;
}

async function accountsOf(rpc: Connection, accountName: string) {
  return rpc.getProgramAccounts(PROGRAM_ID, {
    filters: [{ memcmp: { offset: 0, bytes: accountDiscriminatorBase58(accountName) } }],
  });
}

export async function fetchDevices(rpc: Connection): Promise<DeviceAccount[]> {
  const rows = await accountsOf(rpc, "Device");
  return rows.map((row) => decodeDevice(row.pubkey, Buffer.from(row.account.data)));
}

export async function fetchLogs(rpc: Connection): Promise<ReadingLogAccount[]> {
  const rows = await accountsOf(rpc, "ReadingLog");
  return rows.map((row) => decodeReadingLog(row.pubkey, Buffer.from(row.account.data)));
}

export async function initializeNetwork(rpc: Connection, authority: Keypair): Promise<string> {
  const tx = new Transaction().add(initializeIx(authority.publicKey));
  return send(rpc, tx, [authority]);
}

export async function registerDevice(
  rpc: Connection,
  owner: Keypair,
  device: PublicKey,
  latE4: number,
  lonE4: number,
  sensorType = 0,
): Promise<string> {
  const tx = new Transaction().add(
    registerDeviceIx({ owner: owner.publicKey, device, latE4, lonE4, sensorType }),
  );
  return send(rpc, tx, [owner]);
}

export async function submitReading(
  rpc: Connection,
  payer: Keypair,
  device: Keypair,
  seq: bigint,
  samples: ReadingSample[],
): Promise<string> {
  const tx = new Transaction().add(
    submitReadingIx({ payer: payer.publicKey, device: device.publicKey, seq, samples }),
  );
  return send(rpc, tx, [payer, device]);
}

export async function flagReading(
  rpc: Connection,
  payer: Keypair,
  flagger: Keypair,
  suspect: PublicKey,
  suspectSeq: bigint,
  witnessSeq: bigint,
): Promise<string> {
  const tx = new Transaction().add(
    flagReadingIx({
      flagger: flagger.publicKey,
      suspect,
      suspectSeq,
      witnessSeq,
    }),
  );
  tx.feePayer = payer.publicKey;
  return send(rpc, tx, [payer, flagger]);
}

export type SlotView = {
  seq: number;
  from: string;
  to: string;
  sampleCount: number;
  rainfallMm: number;
  soilMoisturePct: number;
  temperatureC: number;
  flagged: boolean;
  verified: boolean;
};

export type DeviceView = {
  publicKey: string;
  owner: string;
  lat: number;
  lon: number;
  latE4: number;
  lonE4: number;
  sensorType: string;
  uptimePoints: number;
  accuracyPoints: number;
  readingsSubmitted: number;
  readingsFlagged: number;
  slots: SlotView[];
};

export type Overview = {
  deployed: boolean;
  networkReady: boolean;
  programId: string;
  rpc: string;
  deviceCount: number;
  readingCount: number;
  devices: DeviceView[];
};

function slotView(slot: ReadingSlot): SlotView | null {
  if (slot.sampleCount === 0) return null;
  const count = slot.sampleCount;
  return {
    seq: Number(slot.seq),
    from: new Date(Number(slot.firstTs) * 1000).toISOString(),
    to: new Date(Number(slot.lastTs) * 1000).toISOString(),
    sampleCount: count,
    rainfallMm: slot.rainfallSumX10 / count / 10,
    soilMoisturePct: slot.moistureSumX10 / count / 10,
    temperatureC: slot.tempSumX10 / count / 10,
    flagged: slot.flagged === 1,
    verified: slot.flagged === 0,
  };
}

export function toDeviceView(device: DeviceAccount, log: ReadingLogAccount | undefined): DeviceView {
  return {
    publicKey: device.deviceKey.toBase58(),
    owner: device.owner.toBase58(),
    lat: fromE4(device.latE4),
    lon: fromE4(device.lonE4),
    latE4: device.latE4,
    lonE4: device.lonE4,
    sensorType: SENSOR_TYPES[device.sensorType] ?? "Combo",
    uptimePoints: Number(device.uptimePoints),
    accuracyPoints: Number(device.accuracyPoints),
    readingsSubmitted: Number(device.readingsSubmitted),
    readingsFlagged: Number(device.readingsFlagged),
    slots: (log?.slots ?? []).map(slotView).filter((slot): slot is SlotView => slot !== null),
  };
}

export async function loadOverview(rpc: Connection): Promise<Overview> {
  const deployed = await programIsDeployed(rpc);
  if (!deployed) {
    return {
      deployed: false,
      networkReady: false,
      programId: PROGRAM_ID.toBase58(),
      rpc: DEVNET_RPC,
      deviceCount: 0,
      readingCount: 0,
      devices: [],
    };
  }
  const network = await networkAccount(rpc);
  const [devices, logs] = await Promise.all([fetchDevices(rpc), fetchLogs(rpc)]);
  const logsByDevice = new Map(logs.map((log) => [log.device.toBase58(), log]));
  return {
    deployed: true,
    networkReady: network !== null,
    programId: PROGRAM_ID.toBase58(),
    rpc: DEVNET_RPC,
    deviceCount: network?.deviceCount ?? devices.length,
    readingCount: Number(network?.readingCount ?? 0),
    devices: devices.map((device) => toDeviceView(device, logsByDevice.get(device.deviceKey.toBase58()))),
  };
}

export { latestSlot };
