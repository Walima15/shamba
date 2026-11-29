import { LUSAKA } from "@sdk/constants";
import { connection, loadOverview, type DeviceView, type SlotView } from "@sdk/chain";
import { metersBetween } from "@sdk/geo";

export const dynamic = "force-dynamic";

type Reading = SlotView & {
  device: string;
  lat: number;
  lon: number;
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const lat = numberOr(url.searchParams.get("lat"), LUSAKA.lat);
  const lon = numberOr(url.searchParams.get("lon"), LUSAKA.lon);
  const radiusKm = numberOr(url.searchParams.get("radiusKm"), 30);
  const fromMs = dateOr(url.searchParams.get("from"), Date.now() - 24 * 60 * 60 * 1000);
  const toMs = dateOr(url.searchParams.get("to"), Date.now() + 5 * 60 * 1000);

  try {
    const overview = await loadOverview(connection());
    const readings = overview.devices.flatMap((device) => readingsNear(device, lat, lon, radiusKm, fromMs, toMs));
    return Response.json(
      { programId: overview.programId, deployed: overview.deployed, lat, lon, radiusKm, readings },
      { headers: { "Access-Control-Allow-Origin": "*" } },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "RPC request failed";
    return Response.json({ error: message }, { status: 503 });
  }
}

function readingsNear(device: DeviceView, lat: number, lon: number, radiusKm: number, fromMs: number, toMs: number): Reading[] {
  const meters = metersBetween(Math.round(lat * 10_000), Math.round(lon * 10_000), device.latE4, device.lonE4);
  if (meters > radiusKm * 1000) return [];
  return device.slots
    .filter((slot) => slot.verified && overlaps(slot, fromMs, toMs))
    .map((slot) => ({ ...slot, device: device.publicKey, lat: device.lat, lon: device.lon }));
}

function overlaps(slot: SlotView, fromMs: number, toMs: number): boolean {
  const start = Date.parse(slot.from);
  const end = Date.parse(slot.to);
  return end >= fromMs && start <= toMs;
}

function numberOr(value: string | null, fallback: number): number {
  // Number(null) is 0, so a missing query param must stay on the fallback.
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function dateOr(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
