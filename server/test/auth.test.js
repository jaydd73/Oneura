import assert from "node:assert/strict";
import test from "node:test";
import { SignJWT } from "jose";
import { createVerifier } from "../src/auth.js";

const secret = "test-secret-test-secret-test-secret";
const url = "https://example.supabase.co";
const userId = "11111111-1111-4111-8111-111111111111";

async function token(claims = {}, options = {}) {
  const builder = new SignJWT({ role: "authenticated", email: "a@b.c", ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(options.sub || userId)
    .setIssuer(`${url}/auth/v1`)
    .setAudience(options.audience || "authenticated")
    .setExpirationTime(options.exp || "2h");
  return builder.sign(new TextEncoder().encode(options.secret || secret));
}

test("accepts a signed user access token", async () => {
  const verify = createVerifier({ supabaseUrl: url, anonKey: "anon", jwtSecret: secret });
  const user = await verify(await token());
  assert.equal(user.sub, userId);
  assert.equal(user.email, "a@b.c");
});

test("rejects a bad signature, the anon role, and a missing token", async () => {
  const verify = createVerifier({ supabaseUrl: url, anonKey: "anon", jwtSecret: secret });
  await assert.rejects(async () => verify(await token({}, { secret: "another-secret-another-secret-xx" })));
  await assert.rejects(async () => verify(await token({ role: "anon" })));
  await assert.rejects(async () => verify(await token({}, { audience: "someone-else" })));
  await assert.rejects(async () => verify(""));
});

test("legacy HS256 without a local secret is checked with the Auth server", async () => {
  const calls = [];
  const verify = createVerifier({
    supabaseUrl: url,
    anonKey: "publishable",
    fetchImpl: async (endpoint, options) => {
      calls.push({ endpoint, apikey: options.headers.apikey, authorization: options.headers.authorization });
      return {
        ok: true,
        json: async () => ({ id: userId, email: "a@b.c" }),
      };
    },
  });
  const user = await verify(await token());
  assert.equal(user.sub, userId);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].endpoint, `${url}/auth/v1/user`);
  assert.equal(calls[0].apikey, "publishable");
  assert.match(calls[0].authorization, /^Bearer /);
});

test("an Auth server rejection stays a rejection", async () => {
  const verify = createVerifier({
    supabaseUrl: url,
    anonKey: "publishable",
    fetchImpl: async () => ({ ok: false, json: async () => ({}) }),
  });
  await assert.rejects(async () => verify(await token()));
});
