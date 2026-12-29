/**
 * Cloudflare Worker proxy for Option B:
 * - Verifies Firebase Auth ID tokens from Account A (RS256 via Google public JWK)
 * - Checks email allowlist & CORS origin
 * - Holds Account B's GEMINI_API_KEY securely as a Worker Secret
 * - Streams Gemini Developer API SSE responses back to the PWA
 */

export interface Env {
  GEMINI_API_KEY: string;
  FIREBASE_PROJECT_ID: string;
  ALLOWED_ORIGINS: string;
  ALLOWED_EMAILS: string;
  ALLOWED_MODELS?: string;
}

interface ChatPart {
  text: string;
}

interface ChatContent {
  role: 'user' | 'model';
  parts: ChatPart[];
}

interface ChatRequestBody {
  model?: string;
  systemPrompt?: string;
  contents: ChatContent[];
}

interface GoogleJwk extends JsonWebKey {
  kid: string;
}

interface JwksResponse {
  keys: GoogleJwk[];
}

interface DecodedJwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface DecodedJwtPayload {
  iss?: string;
  aud?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
}

const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MODEL_ID_REGEX = /^[a-zA-Z0-9._-]+$/;

let cachedJwks: { keys: GoogleJwk[]; expiresAt: number } | null = null;

function parseCsv(value: string | undefined): string[] {
  return (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function getCorsHeaders(origin: string | null, env: Env): Record<string, string> {
  const allowed = parseCsv(env.ALLOWED_ORIGINS);
  const matched =
    origin && (allowed.includes(origin) || allowed.includes('*')) ? origin : allowed[0] || '';

  return {
    'Access-Control-Allow-Origin': matched,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function isOriginAllowed(origin: string | null, env: Env): boolean {
  if (!origin) return true; // Non-browser curl/health checks (still require Bearer token on /api/chat)
  const allowed = parseCsv(env.ALLOWED_ORIGINS);
  if (allowed.length === 0) return false;
  return allowed.includes('*') || allowed.includes(origin);
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const bytes = base64UrlToUint8Array(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

async function getGoogleJwks(): Promise<GoogleJwk[]> {
  if (cachedJwks && cachedJwks.expiresAt > Date.now()) {
    return cachedJwks.keys;
  }

  const res = await fetch(JWKS_URL);
  if (!res.ok) {
    throw new Error('Failed to fetch Google JWK public keys.');
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlSeconds = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 3600) : 1800;

  const data = (await res.json()) as JwksResponse;
  cachedJwks = {
    keys: data.keys || [],
    expiresAt: Date.now() + ttlSeconds * 1000,
  };
  return cachedJwks.keys;
}

async function verifyFirebaseIdToken(token: string, env: Env): Promise<DecodedJwtPayload> {
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) {
    throw new Error('Proxy není nakonfigurovaný (chybí FIREBASE_PROJECT_ID).');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Neplatný formát tokenu.');
  }

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<DecodedJwtHeader>(headerSeg);
  const payload = decodeBase64UrlJson<DecodedJwtPayload>(payloadSeg);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Nepodporovaný podpisový algoritmus tokenu.');
  }

  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= now) {
    throw new Error('Přihlášení vypršelo. Zkus to prosím znovu.');
  }
  if (payload.iat && payload.iat > now + 300) {
    throw new Error('Token ještě není platný.');
  }
  if (payload.aud !== projectId) {
    throw new Error('Token nepatří tomuto Firebase projektu.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Neplatný vydavatel tokenu.');
  }
  if (!payload.sub) {
    throw new Error('Chybí identifikátor uživatele v tokenu.');
  }

  const jwks = await getGoogleJwks();
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) {
    throw new Error('Veřejný klíč pro ověření tokenu nebyl nalezen.');
  }

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${headerSeg}.${payloadSeg}`);
  const signature = base64UrlToUint8Array(sigSeg);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    signingInput
  );

  if (!valid) {
    throw new Error('Neplatný kryptografický podpis tokenu.');
  }

  const allowlist = parseCsv(env.ALLOWED_EMAILS).map((e) => e.toLowerCase());
  if (allowlist.length > 0) {
    const email = (payload.email || '').toLowerCase();
    if (!payload.email_verified || !allowlist.includes(email)) {
      throw new Error('Tento účet nemá oprávnění volat Gemini API.');
    }
  }

  return payload;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    const corsHeaders = getCorsHeaders(origin, env);
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      return jsonResponse({ ok: true, service: 'asistent-ai-proxy' }, 200, corsHeaders);
    }

    if (url.pathname !== '/api/chat' || request.method !== 'POST') {
      return jsonResponse({ error: 'Not found' }, 404, corsHeaders);
    }

    if (!isOriginAllowed(origin, env)) {
      return jsonResponse({ error: 'Origin není povolen.' }, 403, corsHeaders);
    }

    if (!env.GEMINI_API_KEY) {
      return jsonResponse(
        { error: 'Chybí secret GEMINI_API_KEY na Cloudflare Workeru.' },
        500,
        corsHeaders
      );
    }

    const authHeader = request.headers.get('Authorization') || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return jsonResponse({ error: 'Chybí přihlašovací token.' }, 401, corsHeaders);
    }

    try {
      await verifyFirebaseIdToken(match[1], env);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Neplatné ověření.';
      return jsonResponse({ error: message }, 401, corsHeaders);
    }

    let body: ChatRequestBody;
    try {
      body = (await request.json()) as ChatRequestBody;
    } catch {
      return jsonResponse({ error: 'Neplatné JSON tělo požadavku.' }, 400, corsHeaders);
    }

    const allowedModels = parseCsv(env.ALLOWED_MODELS);
    const model = (body.model || allowedModels[0] || 'gemini-3.8-flash').trim();
    if (!MODEL_ID_REGEX.test(model)) {
      return jsonResponse({ error: 'Neplatný název modelu.' }, 400, corsHeaders);
    }
    if (allowedModels.length > 0 && !allowedModels.includes(model)) {
      return jsonResponse(
        { error: `Model "${model}" není v povoleném seznamu proxy.` },
        403,
        corsHeaders
      );
    }

    if (!Array.isArray(body.contents) || body.contents.length === 0) {
      return jsonResponse({ error: 'Chybí zprávy k odeslání.' }, 400, corsHeaders);
    }

    const geminiPayload: Record<string, unknown> = {
      contents: body.contents,
    };
    if (typeof body.systemPrompt === 'string' && body.systemPrompt.trim()) {
      geminiPayload.systemInstruction = {
        parts: [{ text: body.systemPrompt.trim() }],
      };
    }

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:streamGenerateContent?alt=sse`;

    const upstream = await fetch(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
      },
      body: JSON.stringify(geminiPayload),
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return jsonResponse(
        {
          error: `Gemini API vrátilo chybu ${upstream.status}.`,
          details: errText.slice(0, 500),
        },
        upstream.status,
        corsHeaders
      );
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        ...corsHeaders,
      },
    });
  },
};
