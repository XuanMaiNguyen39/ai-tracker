import assert from "node:assert/strict";
import { test } from "node:test";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { accountFromIdToken, createSession, isOwner, readSettings } from "../src/lib/identity.ts";

const env = { VERCEL_APP_CLIENT_ID: "cl_test", OWNER_VERCEL_ID: "owner", SESSION_SECRET: "s".repeat(32) };

test("only the owner's own unexpired session is accepted", async () => {
  const session = await createSession(readSettings(env));
  assert.equal(await isOwner(session, env), true);
  assert.equal(await isOwner(undefined, env), false);
  assert.equal(await isOwner("nonsense", env), false);
  assert.equal(await isOwner(session, { ...env, SESSION_SECRET: "t".repeat(32) }), false);
  assert.equal(await isOwner(session, { ...env, OWNER_VERCEL_ID: "someone-else" }), false);

  const secret = new TextEncoder().encode(env.SESSION_SECRET);
  const sign = (exp: string | null) => {
    const token = new SignJWT().setProtectedHeader({ alg: "HS256" }).setSubject("owner");
    return (exp ? token.setExpirationTime(exp) : token).sign(secret);
  };
  assert.equal(await isOwner(await sign("-1m"), env), false);
  assert.equal(await isOwner(await sign(null), env), false);
});

test("missing or weak settings lock everyone out", async () => {
  const session = await createSession(readSettings(env));
  for (const name of Object.keys(env)) assert.equal(await isOwner(session, { ...env, [name]: undefined }), false, name);
  assert.throws(() => readSettings({ ...env, SESSION_SECRET: "short" }));
});

test("a Vercel token must be genuine, for this app and for this attempt", async () => {
  const [real, fake] = await Promise.all([generateKeyPair("RS256"), generateKeyPair("RS256")]);
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(real.publicKey)), alg: "RS256" }] });
  const make = (change: { iss?: string; aud?: string; nonce?: string; exp?: string; key?: CryptoKey } = {}) =>
    new SignJWT({ nonce: change.nonce ?? "n1" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(change.iss ?? "https://vercel.com")
      .setAudience(change.aud ?? "cl_test")
      .setSubject("owner")
      .setExpirationTime(change.exp ?? "1h")
      .sign(change.key ?? real.privateKey);

  assert.equal(await accountFromIdToken(await make(), keys, "cl_test", "n1"), "owner");
  const bad = [{ iss: "https://evil.example" }, { aud: "cl_other" }, { nonce: "n2" }, { exp: "-1h" }, { key: fake.privateKey }];
  for (const change of bad) await assert.rejects(accountFromIdToken(await make(change), keys, "cl_test", "n1"));
  await assert.rejects(accountFromIdToken(await make({ nonce: "" }), keys, "cl_test", ""));
});
