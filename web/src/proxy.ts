import { type NextRequest, NextResponse } from "next/server";
import { isOwner, SESSION_COOKIE } from "./lib/identity.ts";

/** Runs before every request except those below. Anyone but the owner is sent to the sign-in page. */
export async function proxy(request: NextRequest) {
  if (await isOwner(request.cookies.get(SESSION_COOKIE)?.value, process.env)) return NextResponse.next();
  return NextResponse.redirect(new URL("/sign-in", request.url), 303);
}

export const config = {
  matcher: ["/((?!sign-in$|auth/start$|auth/callback$|_next/static/).*)"],
};
