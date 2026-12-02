import { db } from "@/lib/db";

const ML_API = "https://api.mercadolibre.com";
const ML_AUTH = "https://auth.mercadolibre.com.ar/authorization";

// Margen para renovar antes de que el token venza de verdad.
const EXPIRY_MARGIN_MS = 60_000;

export function isMlConfigured(): boolean {
  return Boolean(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET);
}

// La URL a la que Mercado Libre devuelve al usuario tiene que coincidir letra
// por letra con la cargada en la aplicación. Se puede fijar con ML_REDIRECT_URI;
// si no, sale del origen desde el que se pidió conectar.
export function getRedirectUri(origin: string): string {
  return process.env.ML_REDIRECT_URI || `${origin}/api/mercadolibre/callback`;
}

export function buildAuthUrl(redirectUri: string, state: string): string {
  const clientId = process.env.ML_CLIENT_ID;
  if (!clientId) throw new Error("ML_CLIENT_ID no está configurado.");
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
  });
  return `${ML_AUTH}?${params}`;
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user_id: number | string;
};

async function requestToken(body: Record<string, string>): Promise<TokenResponse> {
  const clientId = process.env.ML_CLIENT_ID;
  const clientSecret = process.env.ML_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Faltan ML_CLIENT_ID o ML_CLIENT_SECRET.");

  const res = await fetch(`${ML_API}/oauth/token`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...body }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Mercado Libre rechazó el pedido de token (${res.status}).`);
  }
  return (await res.json()) as TokenResponse;
}

export function exchangeCode(code: string, redirectUri: string) {
  return requestToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
}

export async function fetchMlUser(accessToken: string): Promise<{ id: string; nickname: string }> {
  const res = await fetch(`${ML_API}/users/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`No se pudo leer la cuenta de Mercado Libre (${res.status}).`);
  const data = (await res.json()) as { id: number | string; nickname?: string };
  return { id: String(data.id), nickname: data.nickname ?? "" };
}

export async function saveConnection(params: {
  sellerId: string;
  nickname: string;
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}) {
  const data = {
    sellerId: params.sellerId,
    nickname: params.nickname,
    accessToken: params.accessToken,
    refreshToken: params.refreshToken,
    expiresAt: new Date(Date.now() + params.expiresInSeconds * 1000),
  };
  return db.mlConnection.upsert({ where: { id: "main" }, create: { id: "main", ...data }, update: data });
}

export function getConnection() {
  return db.mlConnection.findUnique({ where: { id: "main" } });
}

// Devuelve un access token vigente, renovándolo si hace falta. El refresh token
// es de un solo uso: si dos pedidos renuevan a la vez, el segundo falla — en ese
// caso se relee la conexión por si el primero ya guardó el par nuevo.
export async function getAccessToken(force = false): Promise<string> {
  const connection = await getConnection();
  if (!connection) throw new Error("Mercado Libre no está conectado.");
  if (!force && connection.expiresAt.getTime() - EXPIRY_MARGIN_MS > Date.now()) {
    return connection.accessToken;
  }

  try {
    const token = await requestToken({
      grant_type: "refresh_token",
      refresh_token: connection.refreshToken,
    });
    const saved = await db.mlConnection.update({
      where: { id: "main" },
      data: {
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        expiresAt: new Date(Date.now() + token.expires_in * 1000),
      },
    });
    return saved.accessToken;
  } catch (err) {
    const latest = await getConnection();
    if (latest && latest.refreshToken !== connection.refreshToken) return latest.accessToken;
    throw err;
  }
}

// GET autenticado a la API. Si el token fue revocado o venció antes de lo
// esperado (401), renueva una vez y reintenta.
export async function mlGet<T>(path: string): Promise<T> {
  let token = await getAccessToken();
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${ML_API}${path}`, {
      headers: { Authorization: `Bearer ${token}`, accept: "application/json" },
      cache: "no-store",
    });
    if (res.status === 401 && attempt === 0) {
      token = await getAccessToken(true);
      continue;
    }
    if (!res.ok) throw new Error(`Mercado Libre respondió ${res.status} en ${path}.`);
    return (await res.json()) as T;
  }
  throw new Error(`No se pudo consultar ${path}.`);
}
