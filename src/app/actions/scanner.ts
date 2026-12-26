"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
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

// Deshace un check-in marcado por error: el QR vuelve a dar acceso. El cambio y
// su bitácora son una sola sentencia.
export async function undoCheckIn(userId: string) {
  const admin = await requireAdmin();
  if (!UUID.test(userId)) {
    return { success: false as const, error: "Asistente no válido." };
  }

  try {
    await db.execute(sql`
      WITH previous AS (
        SELECT id, checked_in_at FROM users
        WHERE id = ${userId} AND role = 'user' AND checked_in_at IS NOT NULL
        FOR UPDATE
      ), undone AS (
        UPDATE users SET checked_in_at = NULL
        FROM previous
        WHERE users.id = previous.id
        RETURNING users.id, previous.checked_in_at AS from_time
      )
      INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
      SELECT ${admin.id}::uuid, id, 'user', id::text, 'update',
        jsonb_build_object('checkedInAt', jsonb_build_object('from', from_time, 'to', NULL))
      FROM undone`);
  } catch (error) {
    console.error("Error al deshacer el check-in:", error);
    return {
      success: false as const,
      error: "No se pudo deshacer el check-in.",
    };
  }

  // El pase vuelve a ocultar habitación y equipo
  after(() => refreshInstalledPass(userId, { checkInUndone: true }));
  revalidatePath("/admin/users");
  return { success: true as const };
}
