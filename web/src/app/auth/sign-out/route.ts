import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "../../../lib/identity.ts";

export async function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/sign-in", request.url), 303);
  response.cookies.set(SESSION_COOKIE, "", { secure: true, path: "/", maxAge: 0 });
  return response;
}
