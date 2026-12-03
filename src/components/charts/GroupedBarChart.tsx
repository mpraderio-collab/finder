export type GroupedSeries = { key: string; label: string; color: string };

// Barras agrupadas: una barra por serie dentro de cada mes, todas con la misma
// escala. El valor exacto está en el tooltip (title) de cada barra.
export function GroupedBarChart({
  data,
  series,
  formatValue,
}: {
  data: ({ label: string } & Record<string, number | string>)[];
  series: GroupedSeries[];
  formatValue: (value: number) => string;
}) {
  const values = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0));
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min;
  const zeroPct = (-min / span) * 100;
  const dense = data.length > 8;

  return (
    <div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        {series.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
            {s.label}
          </span>
        ))}
      </div>

      <div className="mt-4 overflow-x-auto">
        <div style={{ minWidth: data.length * (dense ? 72 : 96) }}>
          <div className="relative flex gap-3 pt-5" style={{ height: 220 }}>
            <div
              className="pointer-events-none absolute left-0 right-0 border-t border-line"
              style={{ bottom: `${zeroPct}%` }}
            />
            {data.map((d, i) => (
              <div key={i} className="relative flex h-full flex-1 items-stretch justify-center gap-[3px]">
                {series.map((s) => {
                  const value = Number(d[s.key]) || 0;
                  const heightPct = (Math.abs(value) / span) * 100;
                  return (
                    <div key={s.key} className="relative h-full flex-1" title={`${d.label} · ${s.label}: ${formatValue(value)}`}>
                      <div
                        className="absolute left-0 right-0 flex justify-center"
                        style={
                          value >= 0
                            ? { bottom: `${zeroPct}%`, height: `${heightPct}%` }
                            : { top: `${100 - zeroPct}%`, height: `${heightPct}%` }
                        }
                      >
                        <div className="h-full w-full rounded-sm" style={{ backgroundColor: s.color, opacity: value === 0 ? 0 : 1 }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3 border-t border-line pt-2">
            {data.map((d, i) => (
              <span key={i} className="flex-1 text-center text-xs text-ink-faint">
                {d.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
