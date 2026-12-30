const PROBLEMS: Record<string, string> = {
  "not-owner": "That Vercel account doesn’t have access to this site.",
  failed: "Sign-in didn’t finish. Please try again.",
};

export default async function SignIn({ searchParams }: { searchParams: Promise<{ problem?: string | string[] }> }) {
  const { problem } = await searchParams;
  const message = typeof problem === "string" && Object.hasOwn(PROBLEMS, problem) ? PROBLEMS[problem] : undefined;
  return (
    <main className="sheet">
      <h1>Sign in</h1>
      {message ? <p role="alert">{message}</p> : <p>This site is private.</p>}
      {/* A plain link, not next/link, so the browser never starts an attempt in advance. */}
      <a className="btn" href="/auth/start">Sign in with Vercel</a>
    </main>
  );
}
