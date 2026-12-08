import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { formatArDate } from "@/lib/payment-date";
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

const SALES_TZ = "America/Argentina/Buenos_Aires";

// Argentina no usa horario de verano: siempre UTC-3.
const AR_OFFSET = "-03:00";

const STATE_FILTERS: Record<string, { label: string; where: Prisma.OrderWhereInput }> = {
  paid: { label: "Pagadas", where: { isPaid: true, status: { in: ["paid", "shipped"] } } },
  // Mismo criterio que "Por cobrar" del dashboard.
  unpaid: { label: "Sin pagar (fiado)", where: { isPaid: false, status: { in: ["paid", "shipped"] } } },
  shipped: { label: "Enviadas", where: { status: "shipped" } },
  not_shipped: { label: "Sin enviar", where: { status: "paid" } },
  draft: { label: "Borradores", where: { status: "draft" } },
  cancelled: { label: "Canceladas", where: { status: "cancelled" } },
};

type StateFilter = string;

function param(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

function validDate(value: string | undefined): string | undefined {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined;
}

// Primer y último día del mes (en hora argentina) como "AAAA-MM-DD".
function monthBounds(offset: number): { from: string; to: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: SALES_TZ, year: "numeric", month: "2-digit" })
    .formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value) - 1 + offset;
  const first = new Date(Date.UTC(year, month, 1));
  const last = new Date(Date.UTC(year, month + 1, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

export default async function AdminSalesPage(
  props: PageProps<"/admin/sales">,
) {
  const searchParams = await props.searchParams;
  // "filter" es el nombre viejo del parámetro (links del dashboard).
  const stateParam = param(searchParams?.estado) ?? param(searchParams?.filter);
  const state: StateFilter | undefined =
    stateParam && stateParam in STATE_FILTERS ? (stateParam as StateFilter) : undefined;
  const from = validDate(param(searchParams?.desde));
  const to = validDate(param(searchParams?.hasta));
  const filtered = Boolean(state || from || to);

  const sales = await db.order.findMany({
    where: {
      channel: "manual",
      ...(state && STATE_FILTERS[state].where),
      ...((from || to) && {
        createdAt: {
          ...(from && { gte: new Date(`${from}T00:00:00.000${AR_OFFSET}`) }),
          ...(to && { lte: new Date(`${to}T23:59:59.999${AR_OFFSET}`) }),
        },
      }),
    },
    orderBy: { createdAt: "desc" },
    include: { items: true },
  });

  const thisMonth = monthBounds(0);
  const lastMonth = monthBounds(-1);
  const rangeHref = (r: { from: string; to: string }) => {
    const q = new URLSearchParams({ desde: r.from, hasta: r.to });
    if (state) q.set("estado", state);
    return `/admin/sales?${q}`;
  };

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

      <form method="get" className="mt-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ink-soft">Estado</span>
          <select name="estado" defaultValue={state ?? ""} className="sales-input">
            <option value="">Todos</option>
            {(Object.entries(STATE_FILTERS) as [StateFilter, (typeof STATE_FILTERS)[StateFilter]][]).map(
              ([key, value]) => (
                <option key={key} value={key}>
                  {value.label}
                </option>
              ),
            )}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ink-soft">Desde</span>
          <input type="date" name="desde" defaultValue={from ?? ""} className="sales-input" />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-ink-soft">Hasta</span>
          <input type="date" name="hasta" defaultValue={to ?? ""} className="sales-input" />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy-deep"
        >
          Filtrar
        </button>
        <div className="flex items-center gap-3 pb-2 text-sm">
          <Link href={rangeHref(thisMonth)} className="font-semibold text-blue hover:text-navy">
            Este mes
          </Link>
          <Link href={rangeHref(lastMonth)} className="font-semibold text-blue hover:text-navy">
            Mes anterior
          </Link>
          {filtered && (
            <Link href="/admin/sales" className="font-semibold text-ink-soft hover:text-ink">
              Limpiar
            </Link>
          )}
        </div>
        <style>{`
          .sales-input {
            border-radius: 8px;
            border: 1px solid var(--color-border-input);
            background: var(--color-bg);
            padding: 0.5rem 0.75rem;
            font-size: 0.875rem;
            outline: none;
          }
          .sales-input:focus {
            border-color: var(--color-amber);
          }
        `}</style>
      </form>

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
          {filtered
            ? "No hay ventas que coincidan con estos filtros."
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
                  Fecha de pago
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
                    {formatArDate(sale.createdAt)}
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
                  <td className="px-4 py-3 text-ink-soft">
                    {saleStateOf(sale) === "paid" && sale.paidAt ? formatArDate(sale.paidAt) : "—"}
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
