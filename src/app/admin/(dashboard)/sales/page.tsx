import Link from "next/link";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/products";
import {
  saleStateColors,
  saleStateLabels,
  saleStateOf,
  shippingStateColors,
  shippingStateLabels,
  shippingStateOf,
} from "@/lib/order-status";

export default async function AdminSalesPage(
  props: PageProps<"/admin/sales">,
) {
  const searchParams = await props.searchParams;
  const filterParam = typeof searchParams?.filter === "string" ? searchParams.filter : undefined;
  const unpaidFilter = filterParam === "unpaid";
  const draftFilter = filterParam === "draft";

  const sales = await db.order.findMany({
    where: {
      channel: "manual",
      // Mismo criterio que "Por cobrar" del dashboard.
      ...(unpaidFilter && { isPaid: false, status: { in: ["paid", "shipped"] } }),
      ...(draftFilter && { status: "draft" }),
    },
    orderBy: { createdAt: "desc" },
    include: { items: true },
  });

  // Resumen de lo que se está viendo (respeta el filtro). Las canceladas no
  // son venta y los borradores todavía no cuentan: van aparte.
  const confirmed = sales.filter((s) => s.status === "paid" || s.status === "shipped");
  const drafts = sales.filter((s) => s.status === "draft");
  const sum = (rows: { total: number }[]) => rows.reduce((n, r) => n + r.total, 0);
  const collected = sum(confirmed.filter((s) => s.isPaid));
  const toCollect = sum(confirmed.filter((s) => !s.isPaid));
  const units = confirmed.reduce((n, s) => n + s.items.reduce((m, i) => m + i.quantity, 0), 0);
  const summary = [
    { label: "Ventas confirmadas", value: String(confirmed.length), hint: `${units} ${units === 1 ? "unidad" : "unidades"}` },
    { label: "Total vendido", value: formatPrice(sum(confirmed)) },
    { label: "Cobrado", value: formatPrice(collected), tone: "text-ok-ink" },
    { label: "Por cobrar", value: formatPrice(toCollect), tone: toCollect > 0 ? "text-amber-ink" : undefined },
    { label: "Borradores", value: String(drafts.length), hint: formatPrice(sum(drafts)) },
  ];

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="font-heading text-2xl font-extrabold text-navy">
          Ventas manuales
        </h1>
        <Link
          href="/admin/sales/new"
          className="rounded-lg bg-navy px-4 py-2 font-heading text-sm font-bold text-white hover:bg-navy-deep"
        >
          + Nueva venta
        </Link>
      </div>
      <p className="mt-1 text-sm text-ink-soft">
        Ventas cargadas a mano (en persona, por WhatsApp, en una feria, etc.),
        aparte de las compras hechas en la página.
      </p>
      {(unpaidFilter || draftFilter) && (
        <p className="mt-1 flex items-center gap-2 text-sm text-ink-soft">
          {draftFilter ? "Mostrando solo borradores." : "Mostrando solo ventas por cobrar."}
          <Link href="/admin/sales" className="font-semibold text-blue hover:text-navy">
            Ver todas
          </Link>
        </p>
      )}

      {sales.length > 0 && (
        <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
          {summary.map((item) => (
            <div key={item.label} className="rounded-xl border border-line bg-bg p-4">
              <p className="text-xs text-ink-soft">{item.label}</p>
              <p className={`mt-1 font-heading text-xl font-extrabold tabular-nums ${item.tone ?? "text-navy"}`}>
                {item.value}
              </p>
              {item.hint && <p className="mt-0.5 text-xs text-ink-faint tabular-nums">{item.hint}</p>}
            </div>
          ))}
        </div>
      )}

      {sales.length === 0 ? (
        <p className="mt-10 text-ink-soft">
          {unpaidFilter
            ? "No hay ventas por cobrar ahora mismo."
            : draftFilter
              ? "No tenés ventas en borrador."
              : "Todavía no cargaste ninguna venta manual."}
        </p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-line bg-bg">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">
                  Fecha
                </th>
                <th className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">
                  Cliente
                </th>
                <th className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">
                  Ítems
                </th>
                <th className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">
                  Total
                </th>
                <th className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">
                  Venta
                </th>
                <th className="px-4 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">
                  Envío
                </th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => (
                <tr key={sale.id} className="border-b border-line-soft last:border-0">
                  <td className="px-4 py-3 text-ink-soft">
                    {sale.createdAt.toLocaleDateString("es-AR")}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{sale.customerName}</p>
                    {sale.note && <p className="text-xs text-ink-faint">{sale.note}</p>}
                  </td>
                  <td className="px-4 py-3 text-ink-soft">
                    {sale.items.reduce((n, i) => n + i.quantity, 0)}
                  </td>
                  <td className="px-4 py-3 font-medium text-ink">
                    {formatPrice(sale.total)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${saleStateColors[saleStateOf(sale)]}`}
                    >
                      {saleStateLabels[saleStateOf(sale)]}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {sale.status === "draft" || sale.status === "cancelled" ? (
                      <span className="text-ink-faint">—</span>
                    ) : (
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${shippingStateColors[shippingStateOf(sale)]}`}
                      >
                        {shippingStateLabels[shippingStateOf(sale)]}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={
                        sale.status === "draft"
                          ? `/admin/sales/${sale.id}/edit`
                          : `/admin/orders/${sale.id}`
                      }
                      className="font-heading text-sm font-bold text-blue hover:text-navy"
                    >
                      {sale.status === "draft" ? "Editar" : "Ver"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
