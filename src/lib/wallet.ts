import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { TEAM_NAMES } from "@/lib/teams";

const API = "https://api.walletwallet.dev/api/passes";
const BLANK = "—";
// Apple Wallet muestra el pase en la pantalla bloqueada al llegar a la sede.
// Sin relevantDates: con fecha cambia al diseño de boleto.
const VENUE = {
  latitude: 19.7101973,
  longitude: -99.4005093,
  relevantText: "Bienvenid@ a CNGRS26. Ten tu pase a la mano.",
};

async function loadAttendee(userId: string) {
  return db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { password: false },
    with: { room: true },
  });
}
type Attendee = NonNullable<Awaited<ReturnType<typeof loadAttendee>>>;

// Las imágenes van incrustadas para no depender de una URL pública. next.config
// incluye public/wallet en el paquete del servidor.
async function image(file: string) {
  const bytes = await readFile(path.join(process.cwd(), "public/wallet", file));
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

// Habitación, equipo e insignia se revelan hasta el check-in
async function passBody(user: Attendee) {
  const arrived = Boolean(user.checkedInAt);
  const team = arrived ? user.team : null;
  return {
    barcodeValue: user.id,
    barcodeFormat: "QR",
    barcodeAltText: user.phone,
    organizationName: "Departamento Juvenil Internacional",
    description: "Pase de acceso CNGRS26",
    color: "#151b2e",
    locations: [VENUE],
    wideLogoURL: await image("logo.png"),
    iconURL: await image("icon.png"), // notificaciones
    headerFields: [{ label: "CNGRS26", value: "Yo Soy" }],
    ...(team && { thumbnailURL: await image(`teams/${team}.png`) }),
    primaryFields: [
      {
        label: "Asistente",
        value: `${user.firstName} ${user.lastName}`.trim(),
      },
    ],
    secondaryFields: [
      { label: "Fecha", value: "27–30 dic" },
      {
        label: "Habitación",
        value: (arrived && user.room?.name) || BLANK,
        changeMessage: "Tu habitación: %@",
      },
      {
        label: "Equipo",
        value: team ? TEAM_NAMES[team] : BLANK,
        changeMessage: "Tu equipo: %@",
      },
    ],
  };
}

function request(url: string, method: "POST" | "PUT", body: object) {
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.WALLETWALLET_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
}

async function fail(response: Response): Promise<never> {
  throw new Error(`${response.status} ${await response.text()}`);
}

// Un pase por asistente: se crea la primera vez y después se actualiza, para
// que el check-in llegue al que ya está instalado. `applePass` sólo viene al
// crearlo.
export async function syncPass(
  userId: string,
): Promise<{ serial: string; applePass?: string }> {
  const user = await loadAttendee(userId);
  if (!user) throw new Error("Asistente no encontrado");
  const body = await passBody(user);

  if (user.walletSerial) {
    const response = await request(`${API}/${user.walletSerial}`, "PUT", body);
    if (response.ok) return { serial: user.walletSerial };
    // 404: el pase fue revocado; se crea otro
    if (response.status !== 404) await fail(response);
  }

  const response = await request(API, "POST", body);
  if (!response.ok) await fail(response);
  const pass: { serialNumber: string; applePass?: string } =
    await response.json();

  const [saved] = await db
    .update(users)
    .set({ walletSerial: pass.serialNumber })
    .where(
      and(
        eq(users.id, userId),
        user.walletSerial
          ? eq(users.walletSerial, user.walletSerial)
          : isNull(users.walletSerial),
      ),
    )
    .returning({ id: users.id });
  // Otra petición guardó su pase primero: se usa ése
  if (!saved) return syncPass(userId);

  return { serial: pass.serialNumber, applePass: pass.applePass };
}

export const appleInstallUrl = (serial: string) =>
  `https://pass.walletwallet.dev/p/${serial}`;
export const googleInstallUrl = (serial: string) => `${API}/${serial}/google`;

// En qué wallets está instalado. Consultar no gasta cuota. Si la consulta falla
// se asume que en ninguno, para no dejar a nadie sin su pase.
export async function installedWallets(serial: string | null | undefined) {
  const none = { apple: false, google: false };
  const apiKey = process.env.WALLETWALLET_API_KEY;
  if (!serial || !apiKey) return none;
  try {
    const response = await fetch(`${API}/${serial}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) await fail(response);
    const pass: { devices?: unknown[]; googleSaves?: number } =
      await response.json();
    return {
      apple: (pass.devices?.length ?? 0) > 0,
      google: (pass.googleSaves ?? 0) > 0,
    };
  } catch (error) {
    console.error("Error al consultar el pase de wallet:", error);
    return none;
  }
}

// Actualiza un pase ya emitido, sólo si el asistente hizo check-in.
// `checkInUndone` es la excepción: hay que volver a ocultar habitación y equipo.
// Nunca lanza, para no impedir el acceso.
export async function refreshInstalledPass(
  userId: string,
  { checkInUndone = false } = {},
) {
  if (!process.env.WALLETWALLET_API_KEY) return;
  try {
    const user = await loadAttendee(userId);
    if (user?.walletSerial && (user.checkedInAt || checkInUndone)) {
      await syncPass(userId);
    }
  } catch (error) {
    console.error("Error al actualizar el pase de wallet:", error);
  }
}
