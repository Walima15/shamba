import { Keypair } from "@solana/web3.js";
import { LUSAKA } from "../../sdk/src/constants.ts";
import { loadOrCreateKeypair, keyPath } from "../../sdk/src/keys.ts";
import type { ReadingSample } from "../../sdk/src/codec.ts";

export type PlannedDevice = {
  name: string;
  lat: number;
  lon: number;
  faulty: boolean;
  keypair: Keypair;
};

/** Ten kits around Lusaka. The last one reports rainfall that nearby kits will reject. */
export function loadFleet(): PlannedDevice[] {
  const devices: PlannedDevice[] = [];
  for (let index = 0; index < 10; index += 1) {
    const faulty = index === 9;
    const angle = (index / 10) * Math.PI * 2;
    const kilometers = faulty ? 1.2 : 2.2 + (index % 3) * 0.6;
    const lat = LUSAKA.lat + (kilometers / 111.32) * Math.cos(angle);
    const lon =
      LUSAKA.lon +
      (kilometers / (111.32 * Math.cos((LUSAKA.lat * Math.PI) / 180))) * Math.sin(angle);
    const name = faulty ? "sensor-09-faulty" : `sensor-${String(index).padStart(2, "0")}`;
    devices.push({
      name,
      lat,
      lon,
      faulty,
      keypair: loadOrCreateKeypair(keyPath("devices", `${name}.json`)),
    });
  }
  return devices;
}

/**
 * One sample for "now". Good kits share the weather, with a little noise.
 * The faulty kit reports 40 mm, which is past the 5 mm flag threshold.
 */
export function readingFor(device: PlannedDevice, nowSeconds: number): ReadingSample {
  const hour = new Date(nowSeconds * 1000).getUTCHours();
  const temperature = 24 + Math.sin(((hour - 8) / 24) * Math.PI * 2) * 3;
  const moisture = 36 + (device.name.charCodeAt(device.name.length - 1) % 5);
  const rainfall = device.faulty ? 40 : 1.2 + (device.name.charCodeAt(7) % 4) * 0.4;
  return {
    timestamp: BigInt(nowSeconds),
    rainfallMmX10: Math.round(rainfall * 10),
    soilMoistureX10: Math.round(moisture * 10),
    temperatureCX10: Math.round(temperature * 10),
  };
}
