"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "finder-admin-sidebar-hidden";
const CHANGE_EVENT = "finder-admin-sidebar-change";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// Estructura del panel: barra lateral que se puede ocultar. La elección queda
// guardada en el navegador, así que se mantiene al cambiar de página y al volver.
export function AdminShell({
  sidebar,
  children,
}: {
  sidebar: React.ReactNode;
  children: React.ReactNode;
}) {
  const hidden = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(STORAGE_KEY) === "1",
    () => false,
  );

  function toggle() {
    window.localStorage.setItem(STORAGE_KEY, hidden ? "0" : "1");
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  return (
    <div className="flex min-h-screen bg-surface">
      {!hidden && sidebar}
      <main className="min-w-0 flex-1 px-6 py-8 md:px-10">
        <button
          type="button"
          onClick={toggle}
          aria-pressed={hidden}
          className="mb-4 hidden items-center gap-2 rounded-lg border border-border-btn bg-bg px-3 py-1.5 text-xs font-semibold text-navy hover:bg-surface md:inline-flex"
        >
          <span aria-hidden="true">{hidden ? "☰" : "‹"}</span>
          {hidden ? "Mostrar menú" : "Ocultar menú"}
        </button>
        {children}
      </main>
    </div>
  );
}
