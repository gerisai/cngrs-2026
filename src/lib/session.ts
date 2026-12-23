import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db } from "@/db";
import { users } from "@/db/schema";

// La cookie va firmada: el id del usuario no es secreto (va en el QR), así que
// por sí solo no puede abrir una sesión. La firma incluye el hash de la
// contraseña: al cambiarla o restablecerla, las sesiones anteriores terminan.
const COOKIE = "user_session";
const MAX_AGE = 60 * 60 * 24 * 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sign(userId: string, payload: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET debe tener al menos 32 caracteres");
  }
  const [user] = await db
    .select({ password: users.password })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) return null;
  return createHmac("sha256", secret)
    .update(`${payload}.${user.password}`)
    .digest("base64url");
}

/** Sin `remember`, la cookie se borra al cerrar el navegador. */
export async function setSessionCookie(userId: string, remember = false) {
  const expires = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `${userId}.${expires}.${remember ? 1 : 0}`;
  const signature = await sign(userId, payload);
  if (!signature) throw new Error("Usuario no encontrado");
  const cookieStore = await cookies();
  cookieStore.set(COOKIE, `${payload}.${signature}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: remember ? MAX_AGE : undefined,
    path: "/",
  });
}

export async function readSession() {
  const cookieStore = await cookies();
  const [userId, expires, remember, signature, ...rest] = (
    cookieStore.get(COOKIE)?.value ?? ""
  ).split(".");
  if (!signature || rest.length > 0) return null;
  if (!UUID.test(userId) || !(Number(expires) > Date.now() / 1000)) return null;

  const valid = await sign(userId, `${userId}.${expires}.${remember}`);
  if (!valid) return null;
  const expected = Buffer.from(valid);
  const received = Buffer.from(signature);
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  ) {
    return null;
  }
  return { userId, remember: remember === "1" };
}

/** Id del usuario en sesión, o null si no hay cookie válida y vigente. */
export async function readSessionUserId() {
  return (await readSession())?.userId ?? null;
}
