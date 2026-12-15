"use client";

import { useState, useTransition } from "react";
import { setManualSaleDate } from "../../sales/actions";

// Fecha de la venta manual (la de la factura), editable en el momento.
export function SaleDateField({
  orderId,
  value,
  max,
}: {
  orderId: string;
  value: string;
  max: string;
}) {
  const [date, setDate] = useState(value);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    setMessage(null);
    startTransition(async () => {
      const res = await setManualSaleDate(orderId, date);
      setMessage(res.error ? { text: res.error, error: true } : { text: "Guardada", error: false });
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
      <label className="flex items-center gap-2 text-ink-soft">
        Fecha de la venta
        <input
          type="date"
          value={date}
          max={max}
          onChange={(e) => {
            setDate(e.target.value);
            setMessage(null);
          }}
          className="rounded-lg border border-border-input bg-bg px-3 py-1.5 text-sm text-ink outline-none focus:border-amber"
        />
      </label>
      <button
        type="button"
        onClick={save}
        disabled={pending || !date || date === value}
        className="rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
      >
        {pending ? "Guardando…" : "Guardar fecha"}
      </button>
      {message && (
        <span role="status" className={`text-xs ${message.error ? "text-err-ink" : "text-ok-ink"}`}>
          {message.text}
        </span>
      )}
    </div>
  );
}
