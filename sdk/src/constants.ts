import { PublicKey } from "@solana/web3.js";

/** Must match declare_id! in programs/shamba/src/lib.rs. */
export const PROGRAM_ID = new PublicKey("4wqcqpkmNrj8RSNB8HdvNGx1uC8LbAMozigurQWnsVrj");

export const DEVNET_RPC = process.env.SHAMBA_RPC ?? "https://api.devnet.solana.com";

export const LOG_CAPACITY = 16;

/** Same seeds as constants.rs. */
export const NETWORK_SEED = Buffer.from("network");
export const DEVICE_SEED = Buffer.from("device");
export const LOG_SEED = Buffer.from("log");

export const SENSOR_TYPES = ["Combo", "Rainfall", "SoilMoisture", "Temperature"] as const;

/** Lusaka, used by the simulator and as the API default. */
export const LUSAKA = { lat: -15.4167, lon: 28.2833 };
