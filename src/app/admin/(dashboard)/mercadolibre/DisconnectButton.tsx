"use client";

import { useTransition } from "react";
import { disconnectMercadoLibre } from "./actions";

export function DisconnectButton() {
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm("¿Desconectar Mercado Libre? Las ventas ya importadas se conservan.")) return;
        startTransition(() => disconnectMercadoLibre());
      }}
      className="text-sm font-semibold text-err-ink hover:text-err-ink/80 disabled:opacity-50"
    >
      Desconectar
    </button>
  );
}
