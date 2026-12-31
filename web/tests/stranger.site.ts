/** Package 0's gate, run against the built site: npm run build && npm run test:site */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { after, before, test } from "node:test";
import { connect } from "../db/connect.ts";
import { migrate } from "../db/migrate.ts";
import { loadSample } from "../db/sample.ts";
import { createSession, readSettings } from "../src/lib/identity.ts";

const PORT = 3457;
const BASE = `http://localhost:${PORT}`;
const env = { VERCEL_APP_CLIENT_ID: "cl_test", OWNER_VERCEL_ID: "owner", SESSION_SECRET: "s".repeat(32), DATABASE_URL: "", TRACKER_FOLDER: ".local/test-stranger" };

rmSync(env.TRACKER_FOLDER, { recursive: true, force: true });
mkdirSync(env.TRACKER_FOLDER, { recursive: true });
const { db, close } = await connect(undefined, env.TRACKER_FOLDER);
await migrate(db);
await loadSample(db);
await close();

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
  env: { ...process.env, ...env, NEXT_TELEMETRY_DISABLED: "1" },
  stdio: "ignore",
});
const visit = (path: string, init: RequestInit = {}) => fetch(BASE + path, { redirect: "manual", ...init });

before(async () => {
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error("The site did not start. Is the port in use, or the build missing?");
    if (await visit("/sign-in").catch(() => null)) return;
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error("The site did not answer in time.");
});
after(() => server.kill());

const PATHS = [
  "/", "/old", "/radar", "/signals", "/themes/x", "/map", "/ideas", "/skills", "/desk", "/desk/sources", "/items/ITEM-0001", "/search?q=x", "/icon.svg", "/no-such-page", "/api/x",
  "/sign-in/x", "/sign-inx", "/auth/callback/x", "/auth/sign-out", "/_next/image?url=x", "/_next/data/x.json", "/favicon.ico",
];

test("a stranger is sent to the sign-in page from everywhere", async () => {
  const tricks: Record<string, string>[] = [
    {},
    { cookie: "__Host-session=forged" },
    { "x-middleware-subrequest": "src/proxy:src/proxy:src/proxy:src/proxy:src/proxy" },
    { RSC: "1" },
  ];
  for (const path of PATHS) {
    for (const headers of tricks) {
      const answer = await visit(path, { headers });
      const label = `${path} ${JSON.stringify(headers)}`;
      assert.equal(answer.status, 303, label);
      // For page-data addresses, Next.js names the sign-in page's data in a header of its own.
      if (path === "/_next/data/x.json") assert.equal(answer.headers.get("x-nextjs-redirect"), "/_next/data/x/sign-in.json", label);
      else assert.equal(new URL(answer.headers.get("location") ?? "", BASE).pathname, "/sign-in", label);
      assert.doesNotMatch(await answer.text(), /Technology tracker|Latest developments/, label);
    }
  }
});

test("the sign-in page says nothing about the product's content and is not indexed", async () => {
  const answer = await visit("/sign-in");
  assert.equal(answer.status, 200);
  assert.match(answer.headers.get("x-robots-tag") ?? "", /noindex/);
  assert.match(answer.headers.get("content-security-policy") ?? "", /frame-ancestors 'none'/);
  const page = await answer.text();
  assert.match(page, /This site is private\./);
  assert.doesNotMatch(page, /dashboard/i);
});

test("sign-in starts at Vercel and asks only for the account id", async () => {
  const answer = await visit("/auth/start");
  const target = new URL(answer.headers.get("location")!);
  assert.equal(target.origin + target.pathname, "https://vercel.com/oauth/authorize");
  assert.equal(target.searchParams.get("scope"), "openid");
  assert.equal(target.searchParams.get("redirect_uri"), `${BASE}/auth/callback`);
  assert.match(answer.headers.get("set-cookie") ?? "", /^__Host-attempt=.*Secure; HttpOnly; SameSite=lax/i);
});

test("a made-up answer from Vercel is refused", async () => {
  const answer = await visit("/auth/callback?code=x&state=y", { headers: { cookie: "__Host-attempt=a.b.c" } });
  assert.match(answer.headers.get("location") ?? "", /\/sign-in\?problem=failed$/);
  assert.doesNotMatch(answer.headers.get("set-cookie") ?? "", /__Host-session/);
});

test("the owner gets in and can sign out", async () => {
  const headers = { cookie: `__Host-session=${await createSession(readSettings(env))}` };
  const home = await visit("/", { headers });
  assert.match(home.headers.get("location") ?? "", /\/radar$/, "My Radar is the first page");
  const radar = await visit("/radar", { headers });
  assert.equal(radar.status, 200);
  assert.match(await radar.text(), /On My Radar/);
  const out = await visit("/auth/sign-out", { method: "POST", headers });
  assert.equal(out.status, 303);
  assert.match(out.headers.get("set-cookie") ?? "", /__Host-session=;.*(Max-Age=0|1970)/i);
});
