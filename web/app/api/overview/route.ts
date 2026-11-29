import { connection, loadOverview } from "@sdk/chain";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const overview = await loadOverview(connection());
    return Response.json(overview);
  } catch (error) {
    const message = error instanceof Error ? error.message : "RPC request failed";
    return Response.json({ error: message }, { status: 503 });
  }
}
