import { jwtVerify, SignJWT, type JWTVerifyGetKey } from "jose";

/**
 * The second sign-in lock. The first is Vercel's own protection of every address.
 * Everything here answers "no" when a setting is missing or anything looks wrong.
 */

export const SESSION_COOKIE = "__Host-session";
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

export type Settings = { clientId: string; ownerId: string; secret: Uint8Array };

export function readSettings(env: Record<string, string | undefined>): Settings {
  const clientId = env.VERCEL_APP_CLIENT_ID;
  const ownerId = env.OWNER_VERCEL_ID;
  const secret = new TextEncoder().encode(env.SESSION_SECRET ?? "");
  if (!clientId || !ownerId || secret.length < 32) {
    throw new Error("Sign-in is not set up: a setting in .env.example is missing or too short.");
  }
  return { clientId, ownerId, secret };
}

/** Returns the Vercel account id if Vercel really issued this token, to us, for this sign-in attempt. */
export async function accountFromIdToken(token: string, keys: JWTVerifyGetKey, clientId: string, nonce: string) {
  const { payload } = await jwtVerify(token, keys, {
    issuer: "https://vercel.com",
    audience: clientId,
    algorithms: ["RS256"],
    requiredClaims: ["sub", "exp", "nonce"],
  });
  if (!nonce || payload.nonce !== nonce) throw new Error("This sign-in answer belongs to a different attempt.");
  return payload.sub!;
}

export function createSession({ ownerId, secret }: Settings) {
  return new SignJWT()
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(ownerId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(secret);
}

export async function isOwner(cookie: string | undefined, env: Record<string, string | undefined>) {
  if (!cookie) return false;
  try {
    const { ownerId, secret } = readSettings(env);
    // Naming the owner here means an old cookie stops working if the owner setting changes.
    await jwtVerify(cookie, secret, { algorithms: ["HS256"], subject: ownerId, requiredClaims: ["exp"] });
    return true;
  } catch {
    return false;
  }
}
