import Link from "next/link";
import { db } from "@/lib/db";
import { formatPrice } from "@/lib/products";
import { calculateCogs, calculateMargin } from "@/lib/margin";
import { BarChart } from "@/components/charts/BarChart";
import { DonutChart } from "@/components/charts/DonutChart";
import { GroupedBarChart } from "@/components/charts/GroupedBarChart";
import { monthlyResultSeries } from "@/components/charts/monthly-result-series";

const SALES_TZ = "America/Argentina/Buenos_Aires";
const MONTHS = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

// "2026-11" del mes calendario en hora argentina (no UTC, para que una venta de las 22 h
// del último día del mes no caiga en el mes siguiente).
function monthKey(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SALES_TZ,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  return `${year}-${month}`;
}

// Los últimos 6 meses calendario; el último es el mes en curso.
function lastMonths() {
  const [year, month] = monthKey(new Date()).split("-").map(Number);
  return Array.from({ length: MONTHS }, (_, i) => {
    const d = new Date(Date.UTC(year, month - 1 - (MONTHS - 1 - i), 15));
    const label = new Intl.DateTimeFormat("es-AR", { month: "short", timeZone: "UTC" })
      .format(d)
      .replace(".", "")
      .replace("sept", "sep");
    return { key: monthKey(d), label };
  });
}

// Inicio del primer mes del rango, en hora argentina (UTC-3, sin horario de verano).
function rangeStart(firstKey: string): Date {
  const [year, month] = firstKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1, 3));
}

// Visitantes únicos por día — cuenta sessionId distintos dentro de cada
// balde, no eventos sueltos (una misma visita puede tener varios page_view).
function dailyUniqueVisitors(pageViews: { createdAt: Date; sessionId: string | null }[]) {
  const now = new Date();
  // 15 baldes de 1 día, el más reciente termina hoy.
  const buckets = Array.from({ length: 15 }, (_, i) => {
    const end = new Date(now.getTime() - (14 - i) * DAY_MS);
    const start = new Date(end.getTime() - DAY_MS);
    return { start, end, sessionIds: new Set<string>() };
  });

  for (const view of pageViews) {
    if (!view.sessionId) continue;
    const bucket = buckets.find((b) => view.createdAt >= b.start && view.createdAt < b.end);
    if (bucket) bucket.sessionIds.add(view.sessionId);
  }

  return buckets.map((b) => ({ start: b.start, end: b.end, count: b.sessionIds.size }));
}

// Funciones aparte para no llamar Date.now() directo en el render (regla de pureza).
function fifteenDaysAgo(): Date {
  return new Date(Date.now() - 15 * DAY_MS);
}
function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

const formatCount = (v: number) => new Intl.NumberFormat("es-AR").format(v);

export default async function AdminDashboardPage() {
  const months = lastMonths();
  const thisMonthKey = months[months.length - 1].key;
  const from = rangeStart(months[0].key);
  const staleThreshold = daysAgo(365);
  const graceThreshold = daysAgo(182);

  const [
    orders,
    unpaidOrders,
    receivedPurchases,
    draftSales,
    draftTotals,
    lowStock,
    activeProducts,
    soldLines,
    recentPageViews,
  ] = await Promise.all([
    // Ventas confirmadas (web + manuales) de los últimos 6 meses.
    db.order.findMany({
      // Entran las vendidas en el rango y las cobradas en el rango aunque sean anteriores.
      where: {
        status: { in: ["paid", "shipped"] },
        OR: [{ createdAt: { gte: from } }, { paidAt: { gte: from } }],
      },
      select: {
        createdAt: true,
        paidAt: true,
        isPaid: true,
        total: true,
        shipmentId: true,
        actualShippingCost: true,
        items: {
          select: {
            quantity: true,
            unitPrice: true,
            lineTotal: true,
            product: { select: { name: true, costPrice: true } },
          },
        },
      },
    }),
    // Vendidas o enviadas pero todavía sin cobrar (ventas manuales fiadas).
    db.order.aggregate({
      where: { isPaid: false, status: { in: ["paid", "shipped"] } },
      _sum: { total: true },
      _count: true,
    }),
    db.purchase.findMany({
      where: { status: "received", purchaseDate: { gte: from } },
      select: { purchaseDate: true, items: { select: { quantity: true, unitCostPesos: true } } },
    }),
    // Ventas manuales que todavía no se confirmaron.
    db.order.findMany({
      where: { channel: "manual", status: "draft" },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, customerName: true, total: true, createdAt: true },
    }),
    db.order.aggregate({
      where: { channel: "manual", status: "draft" },
      _sum: { total: true },
      _count: true,
    }),
    db.product.findMany({
      where: { status: "active", stock: { lte: 3 } },
      orderBy: { stock: "asc" },
      take: 6,
    }),
    db.product.findMany({
      where: { status: "active" },
      select: { id: true, name: true, createdAt: true },
    }),
    db.orderItem.findMany({
      where: { order: { status: { in: ["paid", "shipped"] } } },
      select: { productId: true, order: { select: { createdAt: true } } },
    }),
    db.analyticsEvent.findMany({
      where: {
        type: "page_view",
        sessionId: { not: null },
        createdAt: { gte: fifteenDaysAgo() },
      },
      select: { createdAt: true, sessionId: true },
    }),
  ]);

  // Ventas, margen y compras por mes. Las ventas y el margen cuentan en el mes en
  // que se COBRARON (las fiadas todavía no suman; los pedidos web no guardan fecha
  // de pago y usan la del pedido). El margen descuenta el costo de la
  // mercadería y el costo real de envío (salvo envíos agrupados, donde ese
  // costo es del grupo y no de cada pedido — ver /admin/orders/[id]).
  const rows = months.map((m) => ({ label: m.label, sales: 0, margin: 0, purchases: 0 }));
  const indexOf = (d: Date) => months.findIndex((m) => m.key === monthKey(d));
  const revenueByProduct = new Map<string, number>();
  const quantityByProduct = new Map<string, number>();
  let salesCountThisMonth = 0;

  for (const order of orders) {
    const i = order.isPaid ? indexOf(order.paidAt ?? order.createdAt) : -1;
    if (i >= 0) {
      rows[i].sales += order.total;
      rows[i].margin += calculateMargin(
        order.total,
        calculateCogs(order.items),
        order.shipmentId ? null : order.actualShippingCost,
      );
      if (months[i].key === thisMonthKey) salesCountThisMonth += 1;
    }
    // Los productos más vendidos siguen por fecha de venta, cobrada o no.
    if (indexOf(order.createdAt) < 0) continue;
    for (const item of order.items) {
      const name = item.product.name;
      revenueByProduct.set(
        name,
        (revenueByProduct.get(name) ?? 0) + (item.lineTotal ?? item.unitPrice * item.quantity),
      );
      quantityByProduct.set(name, (quantityByProduct.get(name) ?? 0) + item.quantity);
    }
  }
  for (const purchase of receivedPurchases) {
    const i = indexOf(purchase.purchaseDate);
    if (i < 0) continue;
    rows[i].purchases += purchase.items.reduce((sum, it) => sum + it.quantity * it.unitCostPesos, 0);
  }

  const thisMonth = rows[rows.length - 1];
  const marginPercent = thisMonth.sales > 0 ? (thisMonth.margin / thisMonth.sales) * 100 : 0;
  const unpaidTotal = unpaidOrders._sum.total ?? 0;

  const topN = (map: Map<string, number>) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, value]) => ({ label, value }));
  const topByRevenue = topN(revenueByProduct);
  const topByQuantity = topN(quantityByProduct);

  // Productos parados: sin ventas en el último año, o nunca vendidos y con
  // más de 6 meses desde el alta.
  const lastSaleByProduct = new Map<string, Date>();
  for (const line of soldLines) {
    const current = lastSaleByProduct.get(line.productId);
    if (!current || line.order.createdAt > current) {
      lastSaleByProduct.set(line.productId, line.order.createdAt);
    }
  }
  const staleProducts = activeProducts
    .map((p) => ({ ...p, lastSale: lastSaleByProduct.get(p.id) ?? null }))
    .filter((p) => (p.lastSale ? p.lastSale < staleThreshold : p.createdAt < graceThreshold))
    .sort((a, b) => {
      if (!a.lastSale && !b.lastSale) return a.name.localeCompare(b.name);
      if (!a.lastSale) return -1;
      if (!b.lastSale) return 1;
      return a.lastSale.getTime() - b.lastSale.getTime();
    })
    .slice(0, 6);

  // Detalle de cada tarjeta: el informe de ventas del mes en curso, las fiadas o los borradores.
  const [thisYear, thisMonthNumber] = thisMonthKey.split("-").map(Number);
  const lastDay = new Date(Date.UTC(thisYear, thisMonthNumber, 0)).getUTCDate();
  const monthReportHref = `/admin/reports/sales?from=${thisMonthKey}-01&to=${thisMonthKey}-${String(lastDay).padStart(2, "0")}`;

  const stats: {
    label: string;
    value: string;
    hint?: string;
    tone: "in" | "out" | "neutral";
    href: string;
  }[] = [
    {
      label: "Ventas del mes",
      value: formatPrice(thisMonth.sales),
      hint: `${salesCountThisMonth} ${salesCountThisMonth === 1 ? "venta cobrada" : "ventas cobradas"} · web y manuales`,
      tone: "in",
      href: monthReportHref,
    },
    {
      label: "Margen del mes",
      value: formatPrice(thisMonth.margin),
      hint: `${marginPercent.toFixed(1)}% · después de costo y envío`,
      tone: thisMonth.margin >= 0 ? "in" : "out",
      href: monthReportHref,
    },
    {
      label: "Por cobrar a clientes",
      value: formatPrice(unpaidTotal),
      hint: `${unpaidOrders._count} ${unpaidOrders._count === 1 ? "venta" : "ventas"} sin cobrar`,
      tone: unpaidTotal > 0 ? "out" : "neutral",
      href: "/admin/sales?estado=unpaid",
    },
    {
      label: "Borradores",
      value: formatPrice(draftTotals._sum.total ?? 0),
      hint: `${draftTotals._count} ${draftTotals._count === 1 ? "venta" : "ventas"} sin confirmar`,
      tone: "neutral",
      href: "/admin/sales?estado=draft",
    },
  ];
  const statToneClass = {
    in: "text-ok-ink",
    out: "text-err-ink",
    neutral: "text-navy",
  } as const;

  const visitBuckets = dailyUniqueVisitors(recentPageViews);
  const maxVisitBucket = Math.max(...visitBuckets.map((b) => b.count), 1);

  return (
    <div>
      <h1 className="font-heading text-2xl font-extrabold text-navy">Resumen</h1>
      <p className="mt-1 text-sm text-ink-soft">
        Un vistazo general a ventas, stock y borradores de la tienda.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="rounded-xl border border-line bg-bg p-[18px] transition-colors hover:border-blue focus-visible:border-blue"
          >
            <p className="text-[13px] text-ink-soft">{stat.label}</p>
            <p className={`mt-1 font-heading text-2xl font-extrabold ${statToneClass[stat.tone]}`}>
              {stat.value}
            </p>
            {stat.hint && <p className="mt-0.5 text-xs text-ink-faint">{stat.hint}</p>}
          </Link>
        ))}
      </div>

      <div className="mt-6 rounded-xl border border-line bg-bg p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="font-heading text-[15px] font-bold text-navy">Resultado por mes</p>
            <p className="text-xs text-ink-faint">
              Últimos {rows.length} meses: ventas, margen y compras a proveedores recibidas
            </p>
          </div>
          <Link
            href="/admin/reports/sales?from=2000-01-01"
            className="text-xs font-semibold text-blue hover:text-navy"
          >
            Ver informe de ventas
          </Link>
        </div>
        <div className="mt-4">
          <GroupedBarChart data={rows} series={monthlyResultSeries} formatValue={formatPrice} />
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-bg p-5">
          <p className="font-heading text-[15px] font-bold text-navy">Ventas por mes</p>
          <p className="text-xs text-ink-faint">Últimos {rows.length} meses, por fecha de cobro</p>
          <div className="mt-4">
            <BarChart
              data={rows.map((r) => ({ label: r.label, value: r.sales }))}
              formatValue={formatPrice}
            />
          </div>
        </div>
        <div className="rounded-xl border border-line bg-bg p-5">
          <p className="font-heading text-[15px] font-bold text-navy">Margen por mes</p>
          <p className="text-xs text-ink-faint">Últimos {rows.length} meses, margen real</p>
          <div className="mt-4">
            <BarChart
              data={rows.map((r) => ({ label: r.label, value: Math.max(r.margin, 0) }))}
              formatValue={formatPrice}
            />
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-bg p-5">
          <p className="font-heading text-[15px] font-bold text-navy">
            Productos más vendidos por facturación
          </p>
          <p className="text-xs text-ink-faint">Últimos {rows.length} meses</p>
          <div className="mt-4">
            <DonutChart data={topByRevenue} formatValue={formatPrice} />
          </div>
        </div>
        <div className="rounded-xl border border-line bg-bg p-5">
          <p className="font-heading text-[15px] font-bold text-navy">
            Productos más vendidos por cantidad
          </p>
          <p className="text-xs text-ink-faint">Últimos {rows.length} meses, en unidades</p>
          <div className="mt-4">
            <DonutChart data={topByQuantity} formatValue={formatCount} />
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-line bg-bg p-5">
          <div className="flex items-center justify-between">
            <p className="font-heading text-[15px] font-bold text-navy">Borradores</p>
            <Link href="/admin/sales?estado=draft" className="text-sm font-semibold text-blue hover:text-navy">
              Ver borradores →
            </Link>
          </div>
          {draftSales.length === 0 ? (
            <p className="mt-3 text-sm text-ink-soft">No hay ventas en borrador.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {draftSales.map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 text-sm">
                  <Link href={`/admin/sales/${sale.id}/edit`} className="text-ink-soft hover:text-blue">
                    {sale.customerName || "Sin cliente"}{" "}
                    <span className="text-ink-faint">
                      · {sale.createdAt.toLocaleDateString("es-AR", { timeZone: SALES_TZ })}
                    </span>
                  </Link>
                  <span className="font-semibold text-navy">{formatPrice(sale.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-line bg-bg p-5">
          <div className="flex items-center justify-between">
            <p className="font-heading text-[15px] font-bold text-navy">Stock bajo</p>
            <Link
              href="/admin/products?filter=low-stock"
              className="text-sm font-semibold text-blue hover:text-navy"
            >
              Ver productos →
            </Link>
          </div>
          {lowStock.length === 0 ? (
            <p className="mt-3 text-sm text-ink-soft">Todos los productos tienen stock suficiente.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {lowStock.map((p) => (
                <li key={p.id} className="flex items-center justify-between text-sm">
                  <Link href={`/admin/products/${p.id}`} className="text-ink-soft hover:text-blue">
                    {p.name}
                  </Link>
                  <span
                    className={p.stock === 0 ? "font-semibold text-err-ink" : "font-semibold text-warn-ink"}
                  >
                    {p.stock === 0 ? "sin stock" : `${p.stock} u.`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-line bg-bg p-5">
        <p className="font-heading text-[15px] font-bold text-navy">Productos parados</p>
        <p className="text-xs text-ink-faint">Sin ventas hace más de un año, o nunca vendidos</p>
        {staleProducts.length === 0 ? (
          <p className="mt-3 text-sm text-ink-soft">No hay productos parados.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {staleProducts.map((p) => (
              <li key={p.id} className="flex items-center justify-between text-sm">
                <Link href={`/admin/products/${p.id}`} className="text-ink-soft hover:text-blue">
                  {p.name}
                </Link>
                <span className="text-ink-faint">
                  {p.lastSale ? `Última venta ${p.lastSale.toLocaleDateString("es-AR")}` : "Nunca se vendió"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 rounded-xl border border-line bg-bg p-5">
        <p className="font-heading text-[15px] font-bold text-navy">
          Visitantes únicos (últimos 15 días)
        </p>
        <div className="mt-5 flex gap-1.5" style={{ height: 120 }}>
          {visitBuckets.map((bucket, i) => {
            const isLast = i === visitBuckets.length - 1;
            const heightPct = Math.max((bucket.count / maxVisitBucket) * 100, 3);
            return (
              <div
                key={i}
                className="flex flex-1 flex-col items-center justify-end gap-1"
                title={`${bucket.start.toLocaleDateString("es-AR")}: ${bucket.count} visitantes únicos`}
              >
                <span
                  className={`text-[10px] font-semibold ${isLast ? "text-amber-ink" : "text-ink-faint"}`}
                >
                  {bucket.count > 0 ? bucket.count : ""}
                </span>
                <div
                  className={`w-full rounded-t-md ${isLast ? "bg-amber" : "bg-[#DCE6EE]"}`}
                  style={{ height: `${heightPct}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex gap-1.5 border-t border-line pt-2">
          {visitBuckets.map((bucket, i) => (
            <span key={i} className="flex-1 text-center text-[10px] text-ink-faint">
              {bucket.start.getDate()}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
