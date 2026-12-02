import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import { buildAuthUrl, getRedirectUri, isMlConfigured } from "@/lib/mercadolibre/client";

// Inicia la conexión: lleva al admin a la pantalla de autorización de Mercado
// Libre. El `state` aleatorio queda en una cookie para comprobar, al volver,
// que el pedido lo inició este mismo navegador.
export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const session = await auth();
  if (!session?.user) return NextResponse.redirect(new URL("/admin/login", origin));

  if (!isMlConfigured()) {
    return NextResponse.redirect(new URL("/admin/mercadolibre?error=not_configured", origin));
  }

  const state = randomUUID();
  const response = NextResponse.redirect(buildAuthUrl(getRedirectUri(origin), state));
  response.cookies.set("ml_oauth_state", state, {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    maxAge: 600,
    path: "/api/mercadolibre",
  });
  return response;
}
