import { getConnection, mlGet } from "./client";
import { importMlOrder } from "./import";
import type { MlApiOrder } from "./types";

type ShipmentCosts = { senders?: { cost?: number | null }[] | null };

// Lo que paga el vendedor por el envío de una orden. Si la consulta falla (o la
// orden no tiene envío) se asume 0: es mejor importar la venta sin ese dato que
// no importarla.
async function sellerShippingCost(order: MlApiOrder): Promise<number> {
  const shipmentId = order.shipping?.id;
  if (shipmentId == null) return 0;
  try {
    const costs = await mlGet<ShipmentCosts>(`/shipments/${shipmentId}/costs`);
    return costs.senders?.[0]?.cost ?? 0;
  } catch {
    return 0;
  }
}

async function importFetchedOrder(order: MlApiOrder) {
  return importMlOrder(order, { sellerShippingCost: await sellerShippingCost(order) });
}

// Trae una orden por id (aviso de Mercado Libre) y la importa. Nunca se confía
// en el contenido del aviso: la orden se lee de la API con nuestro token, y solo
// se importa si es de la cuenta conectada.
export async function importOrderById(orderId: string): Promise<"imported" | "ignored"> {
  const connection = await getConnection();
  if (!connection) return "ignored";
  const order = await mlGet<MlApiOrder>(`/orders/${orderId}`);
  if (order.seller?.id != null && String(order.seller.id) !== connection.sellerId) return "ignored";
  await importFetchedOrder(order);
  return "imported";
}

type OrdersSearch = { results: MlApiOrder[]; paging: { total: number } };

const PAGE_SIZE = 50;
const MAX_PAGES = 20; // tope de seguridad: 1000 órdenes por sincronización

// Importa las órdenes de los últimos `days` días. Es idempotente, así que se puede
// repetir sin duplicar nada: lo usan el botón "Sincronizar", la conexión inicial y
// el cron diario que recupera avisos perdidos.
export async function syncRecentOrders(days: number): Promise<{ imported: number; total: number }> {
  const connection = await getConnection();
  if (!connection) throw new Error("Mercado Libre no está conectado.");

  const from = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  let imported = 0;
  let total = 0;

  for (let page = 0; page < MAX_PAGES; page++) {
    const params = new URLSearchParams({
      seller: connection.sellerId,
      "order.date_created.from": from,
      sort: "date_desc",
      limit: String(PAGE_SIZE),
      offset: String(page * PAGE_SIZE),
    });
    const data = await mlGet<OrdersSearch>(`/orders/search?${params}`);
    total = data.paging.total;
    for (const order of data.results) {
      await importFetchedOrder(order);
      imported++;
    }
    if ((page + 1) * PAGE_SIZE >= total || data.results.length === 0) break;
  }

  return { imported, total };
}
