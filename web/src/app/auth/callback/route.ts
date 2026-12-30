import { createRemoteJWKSet } from "jose";
import { type NextRequest, NextResponse } from "next/server";
import { accountFromIdToken, createSession, readSettings, SESSION_COOKIE, SESSION_SECONDS } from "../../../lib/identity.ts";

const vercelKeys = createRemoteJWKSet(new URL("https://vercel.com/.well-known/jwks"));

/** Vercel sends the visitor back here. Only the owner's account gets a session. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const back = (path: string) => {
    const response = NextResponse.redirect(new URL(path, origin), 303);
    response.cookies.set("__Host-attempt", "", { secure: true, path: "/", maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  };

  try {
    const settings = readSettings(process.env);
    const [state, nonce, verifier] = (request.cookies.get("__Host-attempt")?.value ?? "").split(".");
    const code = searchParams.get("code");
    if (!code || !state || !nonce || !verifier || searchParams.get("state") !== state) throw new Error("Attempt does not match.");

    // No client secret: the one-time verifier (PKCE) proves this server started the attempt.
    const answer = await fetch("https://api.vercel.com/login/oauth/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: settings.clientId,
        code,
        code_verifier: verifier,
        redirect_uri: `${origin}/auth/callback`,
      }),
    });
    if (!answer.ok) throw new Error(`Vercel refused the code (${answer.status}).`);
    const { id_token } = (await answer.json()) as { id_token: string };

    const account = await accountFromIdToken(id_token, vercelKeys, settings.clientId, nonce);
    if (account !== settings.ownerId) return back("/sign-in?problem=not-owner");

    const response = back("/");
    response.cookies.set(SESSION_COOKIE, await createSession(settings), {
      httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SESSION_SECONDS,
    });
    return response;
  } catch (error) {
    console.error("Sign-in failed:", error instanceof Error ? error.message : "unknown reason");
    return back("/sign-in?problem=failed");
  }
}
