import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from "jose";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function issuerFor(supabaseUrl) {
  return `${supabaseUrl.replace(/\/$/, "")}/auth/v1`;
}

function asUser(payload) {
  if (!payload || payload.role !== "authenticated") {
    throw new Error("not a user session");
  }
  if (typeof payload.sub !== "string" || !UUID.test(payload.sub)) {
    throw new Error("missing subject");
  }
  if (typeof payload.exp !== "number") {
    throw new Error("missing expiry");
  }
  return { sub: payload.sub, email: typeof payload.email === "string" ? payload.email : "" };
}

/**
 * Verify a Supabase access token.
 * Asymmetric keys (the default on newer projects) are checked against the project JWKS.
 * Legacy HS256 tokens are checked with SUPABASE_JWT_SECRET when it is set, otherwise
 * by asking the Auth server — the approach Supabase recommends for the shared secret.
 */
export function createVerifier({ supabaseUrl, anonKey, jwtSecret, fetchImpl = fetch } = {}) {
  let jwks;
  return async function verify(token) {
    if (!supabaseUrl) {
      const error = new Error("Sign-in is not configured.");
      error.status = 503;
      throw error;
    }
    if (!token || typeof token !== "string") throw new Error("missing token");
    const issuer = issuerFor(supabaseUrl);
    const header = decodeProtectedHeader(token);
    if (header.alg === "HS256") {
      if (jwtSecret) {
        const { payload } = await jwtVerify(token, new TextEncoder().encode(jwtSecret), {
          issuer,
          audience: "authenticated",
          clockTolerance: 5,
        });
        return asUser(payload);
      }
      return verifyWithAuthServer({ token, supabaseUrl, anonKey, fetchImpl });
    }
    if (!jwks) jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
    const { payload } = await jwtVerify(token, jwks, {
      issuer,
      audience: "authenticated",
      clockTolerance: 5,
    });
    return asUser(payload);
  };
}

async function verifyWithAuthServer({ token, supabaseUrl, anonKey, fetchImpl }) {
  if (!anonKey) {
    const error = new Error("Sign-in is not configured.");
    error.status = 503;
    throw error;
  }
  const response = await fetchImpl(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("rejected by auth server");
  const body = await response.json();
  return asUser({
    sub: body?.id,
    role: "authenticated",
    email: body?.email,
    exp: Math.floor(Date.now() / 1000) + 60,
  });
}
