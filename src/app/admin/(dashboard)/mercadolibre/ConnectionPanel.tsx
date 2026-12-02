import { getRedirectUri, isMlConfigured, getConnection } from "@/lib/mercadolibre/client";
import { DisconnectButton } from "./DisconnectButton";
import { syncMercadoLibre } from "./actions";

const NOTICES: Record<string, { tone: "ok" | "err"; text: (n?: string) => string }> = {
  connected: { tone: "ok", text: () => "Cuenta conectada. Estamos trayendo tus ventas de los últimos 90 días; en un minuto actualizá la página." },
  disconnected: { tone: "ok", text: () => "Cuenta desconectada." },
  synced: { tone: "ok", text: (n) => `Listo: se revisaron ${n} ${n === "1" ? "venta" : "ventas"} de Mercado Libre.` },
  sync_error: { tone: "err", text: () => "No pudimos sincronizar. Probá de nuevo en unos minutos." },
  denied: { tone: "err", text: () => "Cancelaste la autorización en Mercado Libre. No se conectó nada." },
  state: { tone: "err", text: () => "La conexión expiró o no la iniciaste desde acá. Tocá Conectar de nuevo." },
  exchange: { tone: "err", text: () => "Mercado Libre no aceptó la conexión. Revisá el App ID, la Secret Key y la URL de redirección de la aplicación." },
  not_configured: { tone: "err", text: () => "Faltan las claves de la aplicación de Mercado Libre." },
};

export async function ConnectionPanel({
  origin,
  searchParams,
}: {
  origin: string;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const connection = await getConnection();
  const configured = isMlConfigured();
  const redirectUri = getRedirectUri(origin);

  // Los avisos llegan en la URL: ?connected, ?disconnected, ?synced=N, ?sync_error o ?error=<motivo>.
  const errorKey = typeof searchParams.error === "string" ? searchParams.error : undefined;
  const noticeKey =
    ["connected", "disconnected", "synced", "sync_error"].find((k) => typeof searchParams[k] === "string") ??
    (errorKey && errorKey in NOTICES ? errorKey : undefined);
  const noticeValue = noticeKey ? String(searchParams[noticeKey] ?? "") : "";
  const notice = noticeKey ? NOTICES[noticeKey] : null;

  return (
    <div className="mt-6 rounded-xl border border-line bg-bg p-5">
      {notice && (
        <p
          className={`mb-4 rounded-lg px-4 py-3 text-sm ${
            notice.tone === "ok" ? "bg-ok-bg text-ok-ink" : "bg-err-bg text-err-ink"
          }`}
        >
          {notice.text(noticeValue)}
        </p>
      )}

      {connection ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 font-heading text-sm font-bold text-navy">
              <span className="h-2 w-2 rounded-full bg-ok-ink" aria-hidden />
              Conectado{connection.nickname ? ` como ${connection.nickname}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-ink-soft">
              Las ventas nuevas entran solas apenas Mercado Libre avisa.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <form action={syncMercadoLibre} className="flex items-center gap-2">
              <select
                name="days"
                defaultValue="30"
                aria-label="Período a sincronizar"
                className="rounded-lg border border-border-input bg-bg px-2 py-2 text-sm"
              >
                <option value="7">Últimos 7 días</option>
                <option value="30">Últimos 30 días</option>
                <option value="90">Últimos 90 días</option>
                <option value="180">Últimos 180 días</option>
              </select>
              <button
                type="submit"
                className="rounded-lg border border-border-btn px-4 py-2 text-sm font-semibold text-ink hover:bg-surface"
              >
                Sincronizar ahora
              </button>
            </form>
            <DisconnectButton />
          </div>
        </div>
      ) : configured ? (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-heading text-sm font-bold text-navy">Mercado Libre sin conectar</p>
            <p className="mt-0.5 max-w-xl text-xs text-ink-soft">
              Vas a pasar por Mercado Libre para autorizar a Finder a leer tus ventas. No puede modificar
              publicaciones ni mover dinero.
            </p>
          </div>
          <a
            href="/api/mercadolibre/connect"
            className="rounded-lg bg-navy px-5 py-2.5 font-heading text-sm font-bold text-white hover:bg-navy-deep"
          >
            Conectar Mercado Libre
          </a>
        </div>
      ) : (
        <p className="text-sm text-ink-soft">
          Para conectar, cargá <code>ML_CLIENT_ID</code> y <code>ML_CLIENT_SECRET</code> (App ID y Secret
          Key de tu aplicación) en las variables de entorno de Vercel y volvé a desplegar.
        </p>
      )}

      <details className="mt-4 text-xs text-ink-soft">
        <summary className="cursor-pointer font-semibold">Datos para configurar la aplicación en Mercado Libre</summary>
        <dl className="mt-2 grid gap-1.5 sm:grid-cols-[170px_1fr]">
          <dt>URI de redirección</dt>
          <dd className="break-all font-mono text-ink">{redirectUri}</dd>
          <dt>URL de notificaciones</dt>
          <dd className="break-all font-mono text-ink">{`${origin}/api/webhooks/mercadolibre`}</dd>
          <dt>Tópico</dt>
          <dd className="font-mono text-ink">orders_v2</dd>
        </dl>
      </details>
    </div>
  );
}
