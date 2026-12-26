"use server";

import { and, eq, isNull } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAdmin } from "@/lib/admin-auth";
import { refreshInstalledPass } from "@/lib/wallet";

export type ScanResult =
  | {
      status: "ok";
      name: string;
      locality: string;
      photoUrl: string | null;
    }
  | { status: "duplicate"; name: string; checkedInAt: string }
  | { status: "unpaid"; name: string; paymentStatus: "pendiente" | "parcial" }
  | { status: "not_found" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// El QR del asistente contiene su users.id. El UPDATE condicional hace que
// sólo el primer escaneo marque la entrada, aunque dos escáneres lean a la vez.
export async function scanAttendee(code: string): Promise<ScanResult> {
  await requireAdmin();
  const id = code.trim();
  if (!UUID.test(id)) return { status: "not_found" };

  const [marked] = await db
    .update(users)
    .set({ checkedInAt: new Date() })
    .where(
      and(
        eq(users.id, id),
        eq(users.role, "user"),
        eq(users.registrationStatus, "completado"),
        isNull(users.checkedInAt),
      ),
    )
    .returning();

  if (marked) {
    // Revela habitación y equipo en el pase sin frenar la fila
    after(() => refreshInstalledPass(marked.id));
    return {
      status: "ok",
      name: `${marked.firstName} ${marked.lastName}`.trim(),
      locality: marked.locality,
      photoUrl: marked.profilePhotoUrl,
    };
  }

  const existing = await db.query.users.findFirst({
    where: and(eq(users.id, id), eq(users.role, "user")),
  });
  if (!existing) return { status: "not_found" };

  const name = `${existing.firstName} ${existing.lastName}`.trim();
  if (existing.checkedInAt) {
    // Reescanear sirve para reintentar o reflejar un cambio de habitación
    after(() => refreshInstalledPass(existing.id));
    return {
      status: "duplicate",
      name,
      checkedInAt: existing.checkedInAt.toISOString(),
    };
  }
  if (existing.registrationStatus !== "completado") {
    return {
      status: "unpaid",
      name,
      paymentStatus: existing.registrationStatus,
    };
  }
  // Pagó entre el UPDATE y esta lectura: que se vuelva a escanear
  throw new Error("Estatus cambió durante el escaneo");
}
