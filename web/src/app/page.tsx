import { redirect } from "next/navigation";
import { requireOwner } from "../lib/require-owner.ts";

/** My Radar is the first page. */
export default async function Home() {
  await requireOwner();
  redirect("/radar");
}
