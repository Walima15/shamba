import { mkdirSync, readFileSync, writeFileSync, existsSync } from "fs";
import { dirname, join } from "path";
import { Keypair } from "@solana/web3.js";

/** Read a Solana keypair JSON file. The file is a secret and must stay gitignored. */
export function loadKeypair(path: string): Keypair {
  const secret = Uint8Array.from(JSON.parse(readFileSync(path, "utf8")) as number[]);
  return Keypair.fromSecretKey(secret);
}

/** Create the file if it is missing. Never prints the secret. */
export function loadOrCreateKeypair(path: string): Keypair {
  if (existsSync(path)) return loadKeypair(path);
  mkdirSync(dirname(path), { recursive: true });
  const keypair = Keypair.generate();
  writeFileSync(path, JSON.stringify(Array.from(keypair.secretKey)));
  return keypair;
}

export function keyPath(...parts: string[]): string {
  return join(process.cwd(), "keys", ...parts);
}
