import type { GroupedSeries } from "./GroupedBarChart";

export const monthlyResultSeries: GroupedSeries[] = [
  { key: "sales", label: "Ventas", color: "var(--color-navy)" },
  { key: "margin", label: "Margen", color: "var(--color-ok-ink)" },
  { key: "purchases", label: "Compras a proveedores", color: "var(--color-amber)" },
];
