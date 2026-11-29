/**
 * Same integer distance as programs/shamba/src/geo.rs.
 * Coordinates are degrees times 10_000. The result is meters.
 */
export function metersBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dlat = Math.abs(lat1 - lat2);
  const dlon = Math.abs(lon1 - lon2);
  if (dlat > 2_000 || dlon > 2_000) return Number.MAX_SAFE_INTEGER;

  const dlatMm = dlat * 11_132;
  const midAbs = Math.abs(Math.trunc((lat1 + lat2) / 2));
  const latDegSq = Math.floor((midAbs * midAbs) / 100_000_000);
  const cosE4 = Math.max(10_000 - Math.floor((latDegSq * 1_523) / 1_000), 5_000);
  const dlonMm = Math.floor((dlon * 11_132 * cosE4) / 10_000);
  const distMmSq = dlatMm * dlatMm + dlonMm * dlonMm;
  return isqrt(Math.floor(distMmSq / 1_000_000));
}

function isqrt(n: number): number {
  if (n <= 0) return 0;
  let x = Math.floor(n);
  let y = Math.ceil(x / 2);
  while (y < x) {
    x = y;
    y = Math.floor((x + Math.floor(n / x)) / 2);
  }
  return x;
}

/** Degrees to the e4 units the program stores, before it truncates to ~111 m. */
export function toE4(degrees: number): number {
  return Math.round(degrees * 10_000);
}

export function fromE4(e4: number): number {
  return e4 / 10_000;
}
