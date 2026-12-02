import { NextResponse, after } from "next/server";
import { getConnection } from "@/lib/mercadolibre/client";
import { importOrderById } from "@/lib/mercadolibre/sync";

// Avisos de Mercado Libre (tópico orders_v2). El cuerpo es solo un puntero
// ({ resource: "/orders/123", user_id, topic }): no se confía en él para nada
// más que en saber qué orden consultar, que se lee de la API con nuestro token.
// Mercado Libre espera un 200 en pocos cientos de ms, así que se responde ya y
// la importación sigue después.
export async function POST(request: Request) {
  let body: { resource?: unknown; user_id?: unknown; topic?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ received: true });
  }

  const topic = typeof body.topic === "string" ? body.topic : "";
  const resource = typeof body.resource === "string" ? body.resource : "";
  const orderId = resource.match(/^\/orders\/(\d+)$/)?.[1];
  if (!orderId || !topic.startsWith("orders")) return NextResponse.json({ received: true });

  after(async () => {
    try {
      const connection = await getConnection();
      if (!connection || String(body.user_id ?? "") !== connection.sellerId) return;
      await importOrderById(orderId);
    } catch (err) {
      // Mercado Libre reintenta avisos fallidos; el cron diario también cubre este caso.
      console.error("Mercado Libre: falló la importación del aviso", orderId, err);
    }
  });

  return NextResponse.json({ received: true });
}
