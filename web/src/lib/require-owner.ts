import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isOwner, SESSION_COOKIE } from "./identity.ts";

/** Call at the top of every page and owner action. proxy.ts checks too, but must not be the only check. */
export async function requireOwner() {
  if (!(await isOwner((await cookies()).get(SESSION_COOKIE)?.value, process.env))) redirect("/sign-in");
}
