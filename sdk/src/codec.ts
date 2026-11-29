import { createHash } from "crypto";
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import bs58 from "bs58";
import { DEVICE_SEED, LOG_CAPACITY, LOG_SEED, NETWORK_SEED, PROGRAM_ID } from "./constants";

export type ReadingSample = {
  timestamp: bigint;
  rainfallMmX10: number;
  soilMoistureX10: number;
  temperatureCX10: number;
};

export type ReadingSlot = {
  seq: bigint;
  firstTs: bigint;
  lastTs: bigint;
  sampleCount: number;
  payloadHash: Uint8Array;
  rainfallSumX10: number;
  moistureSumX10: number;
  tempSumX10: number;
  flagged: number;
};

export type DeviceAccount = {
  address: PublicKey;
  deviceKey: PublicKey;
  owner: PublicKey;
  latE4: number;
  lonE4: number;
  sensorType: number;
  registeredAt: bigint;
  lastReadingAt: bigint;
  readingsSubmitted: bigint;
  readingsFlagged: bigint;
  uptimePoints: bigint;
  accuracyPoints: bigint;
  bump: number;
};

export type ReadingLogAccount = {
  address: PublicKey;
  device: PublicKey;
  slots: ReadingSlot[];
  bump: number;
};

export type NetworkAccount = {
  authority: PublicKey;
  deviceCount: number;
  readingCount: bigint;
  rainfallThresholdX10: number;
  moistureThresholdX10: number;
  temperatureThresholdX10: number;
  nearbyMeters: bigint;
  bump: number;
};

/** Anchor sighash: first 8 bytes of sha256("global:<instruction>"). */
export function instructionDiscriminator(name: string): Buffer {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

/** Anchor account tag: first 8 bytes of sha256("account:<StructName>"). */
export function accountDiscriminator(name: string): Buffer {
  return createHash("sha256").update(`account:${name}`).digest().subarray(0, 8);
}

export function accountDiscriminatorBase58(name: string): string {
  return bs58.encode(accountDiscriminator(name));
}

export function networkPda(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([NETWORK_SEED], PROGRAM_ID);
}

export function devicePda(device: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([DEVICE_SEED, device.toBuffer()], PROGRAM_ID);
}

export function logPda(device: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([LOG_SEED, device.toBuffer()], PROGRAM_ID);
}

function ix(name: string, keys: AccountMeta[], data: Buffer): TransactionInstruction {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys,
    data: Buffer.concat([instructionDiscriminator(name), data]),
  });
}

export function initializeIx(authority: PublicKey): TransactionInstruction {
  const [network] = networkPda();
  return ix("initialize", [
    { pubkey: authority, isSigner: true, isWritable: true },
    { pubkey: network, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ], Buffer.alloc(0));
}

export function registerDeviceIx(args: {
  owner: PublicKey;
  device: PublicKey;
  latE4: number;
  lonE4: number;
  sensorType: number;
}): TransactionInstruction {
  const [deviceAccount] = devicePda(args.device);
  const [readingLog] = logPda(args.device);
  const [network] = networkPda();
  const data = Buffer.alloc(32 + 4 + 4 + 1);
  args.device.toBuffer().copy(data, 0);
  data.writeInt32LE(args.latE4, 32);
  data.writeInt32LE(args.lonE4, 36);
  data.writeUInt8(args.sensorType, 40);
  return ix("register_device", [
    { pubkey: args.owner, isSigner: true, isWritable: true },
    { pubkey: deviceAccount, isSigner: false, isWritable: true },
    { pubkey: readingLog, isSigner: false, isWritable: true },
    { pubkey: network, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
  ], data);
}

export function submitReadingIx(args: {
  payer: PublicKey;
  device: PublicKey;
  seq: bigint;
  samples: ReadingSample[];
}): TransactionInstruction {
  const [deviceAccount] = devicePda(args.device);
  const [readingLog] = logPda(args.device);
  const [network] = networkPda();
  const body = Buffer.alloc(8 + 4 + args.samples.length * 14);
  body.writeBigUInt64LE(args.seq, 0);
  body.writeUInt32LE(args.samples.length, 8);
  args.samples.forEach((sample, index) => {
    const offset = 12 + index * 14;
    body.writeBigInt64LE(sample.timestamp, offset);
    body.writeUInt16LE(sample.rainfallMmX10, offset + 8);
    body.writeUInt16LE(sample.soilMoistureX10, offset + 10);
    body.writeInt16LE(sample.temperatureCX10, offset + 12);
  });
  return ix("submit_reading", [
    { pubkey: args.payer, isSigner: true, isWritable: true },
    { pubkey: args.device, isSigner: true, isWritable: false },
    { pubkey: deviceAccount, isSigner: false, isWritable: true },
    { pubkey: readingLog, isSigner: false, isWritable: true },
    { pubkey: network, isSigner: false, isWritable: true },
  ], body);
}

export function flagReadingIx(args: {
  flagger: PublicKey;
  suspect: PublicKey;
  suspectSeq: bigint;
  witnessSeq: bigint;
}): TransactionInstruction {
  const [flaggerAccount] = devicePda(args.flagger);
  const [flaggerLog] = logPda(args.flagger);
  const [suspectAccount] = devicePda(args.suspect);
  const [suspectLog] = logPda(args.suspect);
  const [network] = networkPda();
  const data = Buffer.alloc(16);
  data.writeBigUInt64LE(args.suspectSeq, 0);
  data.writeBigUInt64LE(args.witnessSeq, 8);
  return ix("flag_reading", [
    { pubkey: args.flagger, isSigner: true, isWritable: false },
    { pubkey: flaggerAccount, isSigner: false, isWritable: false },
    { pubkey: flaggerLog, isSigner: false, isWritable: false },
    { pubkey: suspectAccount, isSigner: false, isWritable: true },
    { pubkey: suspectLog, isSigner: false, isWritable: true },
    { pubkey: network, isSigner: false, isWritable: false },
  ], data);
}

class Reader {
  private offset = 0;
  private readonly data: Buffer;
  constructor(data: Buffer) {
    this.data = data;
  }

  u8(): number {
    const value = this.data.readUInt8(this.offset);
    this.offset += 1;
    return value;
  }
  u16(): number {
    const value = this.data.readUInt16LE(this.offset);
    this.offset += 2;
    return value;
  }
  u32(): number {
    const value = this.data.readUInt32LE(this.offset);
    this.offset += 4;
    return value;
  }
  u64(): bigint {
    const value = this.data.readBigUInt64LE(this.offset);
    this.offset += 8;
    return value;
  }
  i16(): number {
    const value = this.data.readInt16LE(this.offset);
    this.offset += 2;
    return value;
  }
  i32(): number {
    const value = this.data.readInt32LE(this.offset);
    this.offset += 4;
    return value;
  }
  i64(): bigint {
    const value = this.data.readBigInt64LE(this.offset);
    this.offset += 8;
    return value;
  }
  pubkey(): PublicKey {
    const key = new PublicKey(this.data.subarray(this.offset, this.offset + 32));
    this.offset += 32;
    return key;
  }
  bytes(length: number): Uint8Array {
    const slice = this.data.subarray(this.offset, this.offset + length);
    this.offset += length;
    return Uint8Array.from(slice);
  }
}

function expectAccount(data: Buffer, name: string) {
  const tag = accountDiscriminator(name);
  if (!data.subarray(0, 8).equals(tag)) {
    throw new Error(`Account is not a ${name}`);
  }
}

export function decodeNetwork(data: Buffer): NetworkAccount {
  expectAccount(data, "Network");
  const reader = new Reader(data.subarray(8));
  return {
    authority: reader.pubkey(),
    deviceCount: reader.u32(),
    readingCount: reader.u64(),
    rainfallThresholdX10: reader.u16(),
    moistureThresholdX10: reader.u16(),
    temperatureThresholdX10: reader.u16(),
    nearbyMeters: reader.u64(),
    bump: reader.u8(),
  };
}

export function decodeDevice(address: PublicKey, data: Buffer): DeviceAccount {
  expectAccount(data, "Device");
  const reader = new Reader(data.subarray(8));
  return {
    address,
    deviceKey: reader.pubkey(),
    owner: reader.pubkey(),
    latE4: reader.i32(),
    lonE4: reader.i32(),
    sensorType: reader.u8(),
    registeredAt: reader.i64(),
    lastReadingAt: reader.i64(),
    readingsSubmitted: reader.u64(),
    readingsFlagged: reader.u64(),
    uptimePoints: reader.u64(),
    accuracyPoints: reader.u64(),
    bump: reader.u8(),
  };
}

function decodeSlot(reader: Reader): ReadingSlot {
  return {
    seq: reader.u64(),
    firstTs: reader.i64(),
    lastTs: reader.i64(),
    sampleCount: reader.u16(),
    payloadHash: reader.bytes(32),
    rainfallSumX10: reader.u32(),
    moistureSumX10: reader.u32(),
    tempSumX10: reader.i32(),
    flagged: reader.u8(),
  };
}

export function decodeReadingLog(address: PublicKey, data: Buffer): ReadingLogAccount {
  expectAccount(data, "ReadingLog");
  const reader = new Reader(data.subarray(8));
  const device = reader.pubkey();
  const slots = Array.from({ length: LOG_CAPACITY }, () => decodeSlot(reader));
  return { address, device, slots, bump: reader.u8() };
}

/** Latest stored batch, or null when the device has not submitted yet. */
export function latestSlot(log: ReadingLogAccount): ReadingSlot | null {
  const filled = log.slots.filter((slot) => slot.sampleCount > 0);
  if (filled.length === 0) return null;
  return filled.reduce((best, slot) => (slot.seq > best.seq ? slot : best));
}
