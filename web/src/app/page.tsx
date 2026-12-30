import { requireOwner } from "../lib/require-owner.ts";

export default async function Home() {
  await requireOwner();
  return (
    <>
      <h1>You’re signed in</h1>
      <p>The dashboard will appear here in package 2.</p>
      <form action="/auth/sign-out" method="post">
        <button className="action">Sign out</button>
      </form>
    </>
  );
}
