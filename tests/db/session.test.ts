import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadSample } from "../../db/sample.ts";
import { pool } from "@/server/db";

const jar = vi.hoisted(() => ({ token: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.token ? { value: jar.token } : undefined) }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T>(fn: T) => fn }));

process.env.AUTH_SECRET = "only-for-the-session-tests-0123456789";
const S = await import("@/server/session");
const { run } = await import("@/server/act");

async function signIn(username: string) {
  jar.token = await S.sign({ sub: username, via: "sso" }, "1h");
}

beforeAll(async () => {
  const c = await pool().connect();
  try { await loadSample(c); } finally { c.release(); }
});

afterAll(async () => {
  await pool().end();
});

describe("session", () => {
  it("makes anyone not in access a viewer who can't edit", async () => {
    await signIn("someone@sample.edu");
    expect(await S.getUser()).toEqual({ username: "someone@sample.edu", level: "viewer" });
    expect(await S.getEditor()).toBeNull();
    await expect(S.requireEditor()).rejects.toThrow("redirect /account?denied=1");
    await expect(S.requireAdmin()).rejects.toThrow("redirect /account?denied=1");
    expect(await S.requireUser("/account")).toMatchObject({ level: "viewer" });
    expect(await run("editor", async () => "done")).toEqual({ error: "You are a viewer and can't edit. Ask an admin to give you access." });
  });

  it("gives a listed person their level, and makes them a viewer once their row is gone", async () => {
    await signIn("editor@sample.edu");
    expect(await S.getEditor()).toEqual({ username: "editor@sample.edu", level: "editor" });
    await expect(S.requireAdmin()).rejects.toThrow("redirect /admin?denied=1");
    await pool().query("delete from access where username = 'editor@sample.edu'");
    expect(await S.getUser()).toMatchObject({ level: "viewer" });
  });

  it("sends a signed-out person to sign in", async () => {
    jar.token = "";
    expect(await S.getUser()).toBeNull();
    await expect(S.requireUser("/account")).rejects.toThrow("redirect /login?next=%2Faccount");
  });
});
