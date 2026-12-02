import { NextResponse } from "next/server";
import { getConnection } from "@/lib/mercadolibre/client";
import { syncRecentOrders } from "@/lib/mercadolibre/sync";

// Red de seguridad diaria: reimporta los últimos días por si algún aviso se
// perdió. Vercel Cron manda `Authorization: Bearer <CRON_SECRET>`; sin esa
// variable configurada la ruta no hace nada.
const SYNC_DAYS = 7;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  if (!(await getConnection())) return NextResponse.json({ skipped: "sin conexión" });

  try {
    return NextResponse.json(await syncRecentOrders(SYNC_DAYS));
  } catch (err) {
    console.error("Mercado Libre: falló el cron de sincronización", err);
    return NextResponse.json({ error: "Falló la sincronización" }, { status: 500 });
  }
}
