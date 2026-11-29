import assert from "node:assert/strict";
import test from "node:test";
import { Keypair } from "@solana/web3.js";
import {
  accountDiscriminator,
  decodeDevice,
  instructionDiscriminator,
  registerDeviceIx,
  submitReadingIx,
} from "./codec.ts";
import { metersBetween } from "./geo.ts";

test("two kilometers north of Lusaka is about 2 km", () => {
  const meters = metersBetween(-154_160, 282_830, -153_980, 282_830);
  assert.ok(meters > 1_900 && meters < 2_200, `meters ${meters}`);
});

test("fifty kilometers is outside the flag radius", () => {
  const meters = metersBetween(-154_160, 282_830, -149_670, 282_830);
  assert.ok(meters > 10_000);
});

test("instruction discriminators are 8 bytes and differ", () => {
  const submit = instructionDiscriminator("submit_reading");
  const flag = instructionDiscriminator("flag_reading");
  assert.equal(submit.length, 8);
  assert.equal(accountDiscriminator("Device").length, 8);
  assert.notDeepEqual(submit, flag);
});

test("register instruction carries the device key and rounded inputs", () => {
  const owner = Keypair.generate();
  const device = Keypair.generate();
  const ix = registerDeviceIx({
    owner: owner.publicKey,
    device: device.publicKey,
    latE4: -154_167,
    lonE4: 282_833,
    sensorType: 0,
  });
  assert.equal(ix.data.length, 8 + 32 + 4 + 4 + 1);
  assert.ok(ix.data.subarray(8, 40).equals(device.publicKey.toBuffer()));
  assert.equal(ix.keys.filter((key) => key.isSigner).length, 1);
});

test("a device account decodes the fields the program stores", () => {
  const address = Keypair.generate().publicKey;
  const deviceKey = Keypair.generate().publicKey;
  const owner = Keypair.generate().publicKey;
  const body = Buffer.alloc(130);
  accountDiscriminator("Device").copy(body, 0);
  deviceKey.toBuffer().copy(body, 8);
  owner.toBuffer().copy(body, 40);
  body.writeInt32LE(-154_160, 72);
  body.writeInt32LE(282_830, 76);
  body.writeUInt8(0, 80);
  body.writeBigInt64LE(1_795_910_400n, 81);
  body.writeBigInt64LE(1_795_910_500n, 89);
  body.writeBigUInt64LE(3n, 97);
  body.writeBigUInt64LE(1n, 105);
  body.writeBigUInt64LE(4n, 113);
  body.writeBigUInt64LE(2n, 121);
  body.writeUInt8(7, 129);
  const decoded = decodeDevice(address, body);
  assert.equal(decoded.deviceKey.toBase58(), deviceKey.toBase58());
  assert.equal(decoded.owner.toBase58(), owner.toBase58());
  assert.equal(decoded.latE4, -154_160);
  assert.equal(decoded.uptimePoints, 4n);
  assert.equal(decoded.accuracyPoints, 2n);
  assert.equal(decoded.bump, 7);
});

test("submit instruction packs one sample after the sequence", () => {
  const payer = Keypair.generate();
  const device = Keypair.generate();
  const ix = submitReadingIx({
    payer: payer.publicKey,
    device: device.publicKey,
    seq: 0n,
    samples: [
      {
        timestamp: 1_795_910_400n,
        rainfallMmX10: 100,
        soilMoistureX10: 400,
        temperatureCX10: 250,
      },
    ],
  });
  assert.equal(ix.data.length, 8 + 8 + 4 + 14);
  assert.equal(ix.data.readBigUInt64LE(8), 0n);
  assert.equal(ix.data.readUInt32LE(16), 1);
  assert.equal(ix.keys.filter((key) => key.isSigner).length, 2);
});
