import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { jwtVerify, SignJWT } from "jose";
import { row } from "./db";
import { sampleMode } from "./institute";
import { canEdit } from "@/lib/rules";
import type { User } from "@/lib/types";

const COOKIE = "session";
const HOURS = 12;

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set to at least 32 characters.");
  return new TextEncoder().encode(s);
}

export async function sign(payload: Record<string, unknown>, expires: string) {
  return new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime(expires).sign(key());
}

export async function verify<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null;
  try {
    return (await jwtVerify(token, key(), { algorithms: ["HS256"] })).payload as T;
  } catch {
    return null;
  }
}

/** via: "sso" or "sample". A sample sign-in stops working as soon as the site is no longer a sample. */
export async function startSession(username: string, via: "sso" | "sample") {
  const token = await sign({ sub: username, via }, `${HOURS}h`);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: HOURS * 3600,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

/** The signed-in person with their level, read from `access` once per request, so a change works at once. Not listed: viewer. */
export const getUser = cache(async (): Promise<User | null> => {
  const s = await verify<{ sub: string; via: string }>((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  if (s.via === "sample" && !sampleMode()) return null;
  const a = await row<User>("select username, level from access where username = $1", [s.sub]);
  return a ?? { username: s.sub, level: "viewer" };
});

/** The signed-in editor or admin. Null for a viewer, so they see the site as if signed out. */
export async function getEditor(): Promise<User | null> {
  const u = await getUser();
  return u && canEdit(u) ? u : null;
}

/** Any signed-in person, viewers too. */
export async function requireUser(next: string): Promise<User> {
  const u = await getUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(next)}`);
  return u;
}

/** A viewer is sent to their account page, which says who can raise their level. */
export async function requireEditor(): Promise<User> {
  const u = await getUser();
  if (!u) redirect("/login");
  if (!canEdit(u)) redirect("/account?denied=1");
  return u;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireEditor();
  if (u.level !== "admin") redirect("/admin?denied=1");
  return u;
}
