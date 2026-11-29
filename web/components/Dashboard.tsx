"use client";

import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { Keypair, Transaction } from "@solana/web3.js";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const DeviceMap = dynamic(() => import("./DeviceMap").then((mod) => mod.DeviceMap), { ssr: false });

type Slot = {
  seq: number;
  from: string;
  to: string;
  rainfallMm: number;
  soilMoisturePct: number;
  temperatureC: number;
  flagged: boolean;
  verified: boolean;
};

type Device = {
  publicKey: string;
  owner: string;
  lat: number;
  lon: number;
  sensorType: string;
  uptimePoints: number;
  accuracyPoints: number;
  readingsSubmitted: number;
  readingsFlagged: number;
  slots: Slot[];
};

type Overview = {
  deployed: boolean;
  networkReady: boolean;
  programId: string;
  deviceCount: number;
  readingCount: number;
  devices: Device[];
  error?: string;
};

export function Dashboard() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [status, setStatus] = useState("");
  const wallet = useWallet();
  const { connection } = useConnection();

  const refresh = useCallback(async () => {
    const response = await fetch("/api/overview");
    const body = (await response.json()) as Overview;
    setOverview(body);
  }, []);

  useEffect(() => {
    refresh().catch(() => setStatus("The devnet RPC did not answer."));
    const timer = setInterval(() => {
      refresh().catch(() => undefined);
    }, 15000);
    return () => clearInterval(timer);
  }, [refresh]);

  const devices = overview?.devices ?? [];
  const flagged = devices.flatMap((device) =>
    device.slots
      .filter((slot) => slot.flagged)
      .map((slot) => ({ ...slot, device: device.publicKey })),
  );
  const chart = useMemo(
    () =>
      devices.map((device) => {
        const latest = [...device.slots].sort((a, b) => b.seq - a.seq)[0];
        return {
          name: device.publicKey.slice(0, 4),
          rainfall: latest ? Number(latest.rainfallMm.toFixed(1)) : 0,
        };
      }),
    [devices],
  );
  const leaderboard = [...devices].sort((a, b) => b.accuracyPoints - a.accuracyPoints || b.uptimePoints - a.uptimePoints);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-ink/10 pb-6">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-leaf">Devnet · Zambia</p>
          <h1 className="font-serif text-5xl text-ink">Shamba</h1>
          <p className="mt-2 max-w-xl text-sm text-ink/70">
            Solar kits around Lusaka sign rainfall, soil moisture, and temperature. Nearby kits flag outliers. Good hosts keep reward points.
          </p>
        </div>
        <WalletMultiButton />
      </header>

      {overview && !overview.deployed && (
        <p className="mt-6 rounded-2xl bg-clay/10 px-4 py-3 text-sm">
          The program is not on devnet yet. Deploy it from Ubuntu with <code>anchor program deploy --provider.cluster devnet</code>, then run <code>npm run sim -- --once</code>.
        </p>
      )}
      {status && <p className="mt-4 text-sm text-clay">{status}</p>}

      <section className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_0.8fr]">
        <div className="h-[420px] overflow-hidden rounded-3xl border border-ink/10">
          <DeviceMap devices={devices} />
        </div>
        <div className="rounded-3xl border border-ink/10 bg-white/60 p-4">
          <h2 className="font-serif text-2xl">Leaderboard</h2>
          <ol className="mt-3 space-y-2 text-sm">
            {leaderboard.length === 0 && <li className="text-ink/60">No devices registered.</li>}
            {leaderboard.map((device, index) => (
              <li key={device.publicKey} className="flex justify-between gap-3 border-b border-ink/10 py-2">
                <span>
                  {index + 1}. {short(device.publicKey)}
                </span>
                <span className="tabular-nums">
                  {device.accuracyPoints} acc · {device.uptimePoints} up
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="h-72 rounded-3xl border border-ink/10 bg-white/60 p-4">
          <h2 className="font-serif text-2xl">Latest rainfall</h2>
          <ResponsiveContainer width="100%" height="85%">
            <BarChart data={chart}>
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="rainfall" fill="#2d5f73" radius={4} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="rounded-3xl border border-ink/10 bg-white/60 p-4">
          <h2 className="font-serif text-2xl">Flagged readings</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {flagged.length === 0 && <li className="text-ink/60">None in the recent log.</li>}
            {flagged.map((slot) => (
              <li key={`${slot.device}-${slot.seq}`}>
                {short(slot.device)} seq {slot.seq}: {slot.rainfallMm.toFixed(1)} mm at {slot.to}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <RegisterPanel
        networkReady={overview?.networkReady ?? false}
        connected={wallet.connected}
        publicKey={wallet.publicKey?.toBase58() ?? ""}
        onStatus={setStatus}
        onDone={refresh}
        signTransaction={wallet.signTransaction}
        connection={connection}
      />

      <p className="mt-8 text-xs text-ink/50">
        Public API: <code>/api/readings?lat=-15.4167&amp;lon=28.2833&amp;radiusKm=30</code>
        {overview?.programId ? ` · Program ${overview.programId}` : ""}
      </p>
    </main>
  );
}

function short(value: string) {
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}

function RegisterPanel(props: {
  networkReady: boolean;
  connected: boolean;
  publicKey: string;
  onStatus: (value: string) => void;
  onDone: () => Promise<void>;
  signTransaction: ReturnType<typeof useWallet>["signTransaction"];
  connection: ReturnType<typeof useConnection>["connection"];
}) {
  const [lat, setLat] = useState("-15.4167");
  const [lon, setLon] = useState("28.2833");

  async function submit(kind: "initialize" | "register") {
    if (!props.publicKey || !props.signTransaction) return;
    props.onStatus("Waiting for Phantom…");
    const device = Keypair.generate();
    const response = await fetch("/api/tx", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind,
        owner: props.publicKey,
        device: device.publicKey.toBase58(),
        lat: Number(lat),
        lon: Number(lon),
        sensorType: 0,
      }),
    });
    const body = (await response.json()) as { transaction?: string; error?: string };
    if (!body.transaction) {
      props.onStatus(body.error ?? "Could not build the transaction.");
      return;
    }
    if (kind === "register") downloadKey(device);
    const tx = Transaction.from(bytesFromBase64(body.transaction));
    const signed = await props.signTransaction(tx);
    const signature = await props.connection.sendRawTransaction(signed.serialize());
    await props.connection.confirmTransaction(signature, "confirmed");
    props.onStatus(kind === "initialize" ? `Network ready. ${signature}` : `Registered ${device.publicKey.toBase58()}`);
    await props.onDone();
  }

  return (
    <section className="mt-4 rounded-3xl border border-ink/10 bg-white/60 p-4">
      <h2 className="font-serif text-2xl">Register a kit</h2>
      <p className="mt-1 text-sm text-ink/70">
        Phantom pays the rent deposit and becomes the owner. The sensor key downloads to your computer. It is not stored here.
      </p>
      {!props.connected && <p className="mt-3 text-sm">Connect Phantom on devnet to register.</p>}
      {props.connected && (
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            Latitude
            <input className="mt-1 block rounded-xl border border-ink/20 px-3 py-2" value={lat} onChange={(event) => setLat(event.target.value)} />
          </label>
          <label className="text-sm">
            Longitude
            <input className="mt-1 block rounded-xl border border-ink/20 px-3 py-2" value={lon} onChange={(event) => setLon(event.target.value)} />
          </label>
          {!props.networkReady && (
            <button className="rounded-full bg-ink px-4 py-2 text-sm text-paper" onClick={() => submit("initialize").catch((error: unknown) => props.onStatus(errorText(error)))}>
              Initialize network
            </button>
          )}
          <button className="rounded-full bg-leaf px-4 py-2 text-sm text-paper" onClick={() => submit("register").catch((error: unknown) => props.onStatus(errorText(error)))}>
            Create sensor key and register
          </button>
        </div>
      )}
    </section>
  );
}

function downloadKey(device: Keypair) {
  const blob = new Blob([JSON.stringify(Array.from(device.secretKey))], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `shamba-sensor-${device.publicKey.toBase58().slice(0, 6)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function bytesFromBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Transaction failed";
}
