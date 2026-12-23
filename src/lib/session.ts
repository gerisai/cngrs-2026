import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// La cookie va firmada: el id del usuario no es secreto (va en el QR), así que
// por sí solo no puede abrir una sesión.
const COOKIE = "user_session";
const MAX_AGE = 60 * 60 * 24 * 30;

function sign(payload: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET debe tener al menos 32 caracteres");
  }
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Sin `remember`, la cookie se borra al cerrar el navegador. */
export async function setSessionCookie(userId: string, remember = false) {
  const payload = `${userId}.${Math.floor(Date.now() / 1000) + MAX_AGE}`;
  const cookieStore = await cookies();
  cookieStore.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: remember ? MAX_AGE : undefined,
    path: "/",
  });
}

/** Id del usuario en sesión, o null si no hay cookie válida y vigente. */
export async function readSessionUserId() {
  const cookieStore = await cookies();
  const [userId, expires, signature, ...rest] = (
    cookieStore.get(COOKIE)?.value ?? ""
  ).split(".");
  if (!signature || rest.length > 0) return null;

  const expected = Buffer.from(sign(`${userId}.${expires}`));
  const received = Buffer.from(signature);
  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected) ||
    Number(expires) < Date.now() / 1000
  ) {
    return null;
  }
  return userId;
}
