import { PublicKey, Transaction } from "@solana/web3.js";
import { connection } from "@sdk/chain";
import { initializeIx, registerDeviceIx } from "@sdk/codec";
import { toE4 } from "@sdk/geo";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json()) as {
    kind?: string;
    owner?: string;
    device?: string;
    lat?: number;
    lon?: number;
    sensorType?: number;
  };
  if (!body.owner) return Response.json({ error: "owner is required" }, { status: 400 });

  let owner: PublicKey;
  try {
    owner = new PublicKey(body.owner);
  } catch {
    return Response.json({ error: "owner is not a public key" }, { status: 400 });
  }

  let instruction;
  try {
    instruction =
      body.kind === "initialize"
        ? initializeIx(owner)
        : registerDeviceIx({
            owner,
            device: new PublicKey(body.device ?? ""),
            latE4: toE4(Number(body.lat)),
            lonE4: toE4(Number(body.lon)),
            sensorType: Number(body.sensorType ?? 0),
          });
  } catch {
    return Response.json({ error: "device is not a public key" }, { status: 400 });
  }

  const rpc = connection();
  const { blockhash } = await rpc.getLatestBlockhash("confirmed");
  const tx = new Transaction().add(instruction);
  tx.feePayer = owner;
  tx.recentBlockhash = blockhash;
  const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
  return Response.json({ transaction: Buffer.from(bytes).toString("base64") });
}
