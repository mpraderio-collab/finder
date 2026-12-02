import { NextResponse, after } from "next/server";
import { auth } from "@/auth";
import {
  exchangeCode,
  fetchMlUser,
  getRedirectUri,
  saveConnection,
} from "@/lib/mercadolibre/client";
import { syncRecentOrders } from "@/lib/mercadolibre/sync";

// Primera sincronización al conectar: trae las ventas de los últimos 90 días.
const INITIAL_SYNC_DAYS = 90;

// Mercado Libre devuelve acá al usuario con `?code=...&state=...`.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const back = (error?: string) => {
    const target = new URL("/admin/mercadolibre", origin);
    target.searchParams.set(error ? "error" : "connected", error ?? "1");
    const response = NextResponse.redirect(target);
    response.cookies.delete({ name: "ml_oauth_state", path: "/api/mercadolibre" });
    return response;
  };

  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL("/admin/login", origin));

  if (url.searchParams.get("error")) return back("denied");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const savedState = request.headers
    .get("cookie")
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("ml_oauth_state="))
    ?.slice("ml_oauth_state=".length);
  if (!code || !state || !savedState || state !== savedState) return back("state");

  try {
    const token = await exchangeCode(code, getRedirectUri(origin));
    const user = await fetchMlUser(token.access_token);
    await saveConnection({
      sellerId: user.id,
      nickname: user.nickname,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresInSeconds: token.expires_in,
    });
  } catch (err) {
    console.error("Mercado Libre: no se pudo conectar", err);
    return back("exchange");
  }

  after(async () => {
    try {
      await syncRecentOrders(INITIAL_SYNC_DAYS);
    } catch (err) {
      console.error("Mercado Libre: falló la sincronización inicial", err);
    }
  });
  return back();
}
