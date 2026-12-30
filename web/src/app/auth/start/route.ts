import { createHash, randomBytes } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { readSettings } from "../../../lib/identity.ts";

/** Sends the visitor to Vercel to prove who they are. */
export async function GET(request: NextRequest) {
  const { clientId } = readSettings(process.env);
  const [state, nonce, verifier] = Array.from({ length: 3 }, () => randomBytes(32).toString("base64url"));

  const target = new URL("https://vercel.com/oauth/authorize");
  target.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${request.nextUrl.origin}/auth/callback`,
    response_type: "code",
    scope: "openid", // the account id only: no name, email or access to the Vercel account
    state: state!,
    nonce: nonce!,
    code_challenge: createHash("sha256").update(verifier!).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();

  const response = NextResponse.redirect(target);
  response.cookies.set("__Host-attempt", [state, nonce, verifier].join("."), {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
}
