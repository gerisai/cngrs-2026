"use server";

import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { rooms, users } from "@/db/schema";
import { requireAdmin } from "@/lib/admin-auth";
import type { TeamId } from "@/lib/teams";
import { textKey } from "@/lib/utils";
import { refreshInstalledPass } from "@/lib/wallet";

// Lo que el staff le indica al asistente al entrar
type Assignment = {
  room: string | null;
  team: TeamId | null;
  isTeamMonitor: boolean;
};

export type ScanResult =
  | ({
      status: "ok";
      name: string;
      locality: string;
      photoUrl: string | null;
    } & Assignment)
  | ({ status: "duplicate"; name: string; checkedInAt: string } & Assignment)
  | { status: "unpaid"; name: string; paymentStatus: "pendiente" | "parcial" }
  | { status: "not_found" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// El UPDATE condicional hace que sólo el primer registro marque la entrada,
// aunque dos personas lo intenten a la vez.
const canCheckIn = (id: string) =>
  and(
    eq(users.id, id),
    eq(users.role, "user"),
    eq(users.registrationStatus, "completado"),
    isNull(users.checkedInAt),
  );

async function markByScan(id: string) {
  const [marked] = await db
    .update(users)
    .set({ checkedInAt: new Date() })
    .where(canCheckIn(id))
    .returning();
  return marked;
}

// Sin QR queda en la bitácora quién dio el acceso. El cambio y su bitácora son
// una sola sentencia.
async function markByHand(id: string, adminId: string) {
  const now = new Date().toISOString();
  const { rows } = await db.execute(sql`
    WITH marked AS (
      UPDATE users SET checked_in_at = ${now}
      WHERE ${canCheckIn(id)}
      RETURNING users.id
    )
    INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
    SELECT ${adminId}::uuid, id, 'user', id::text, 'update',
      jsonb_build_object('checkedInAt', jsonb_build_object('from', NULL, 'to', ${now}::text))
    FROM marked
    RETURNING user_id`);
  if (rows.length === 0) return undefined;
  return db.query.users.findFirst({ where: eq(users.id, id) });
}

// El QR del asistente contiene su users.id
export async function scanAttendee(code: string): Promise<ScanResult> {
  await requireAdmin();
  return checkIn(code.trim());
}

// Para quien llega sin su QR: se le busca y se le registra desde la lista
export async function checkInAttendee(userId: string): Promise<ScanResult> {
  const admin = await requireAdmin();
  return checkIn(userId, admin.id);
}

async function checkIn(id: string, byHand?: string): Promise<ScanResult> {
  if (!UUID.test(id)) return { status: "not_found" };

  const marked = byHand ? await markByHand(id, byHand) : await markByScan(id);

  if (marked) {
    // Revela habitación y equipo en el pase sin frenar la fila
    after(() => refreshInstalledPass(marked.id));
    const room = marked.roomId
      ? await db.query.rooms.findFirst({ where: eq(rooms.id, marked.roomId) })
      : undefined;
    return {
      status: "ok",
      name: `${marked.firstName} ${marked.lastName}`.trim(),
      locality: marked.locality,
      photoUrl: marked.profilePhotoUrl,
      room: room?.name ?? null,
      team: marked.team,
      isTeamMonitor: marked.isTeamMonitor,
    };
  }

  const existing = await db.query.users.findFirst({
    where: and(eq(users.id, id), eq(users.role, "user")),
    with: { room: true },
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
      room: existing.room?.name ?? null,
      team: existing.team,
      isTeamMonitor: existing.isTeamMonitor,
    };
  }
  if (existing.registrationStatus !== "completado") {
    return {
      status: "unpaid",
      name,
      paymentStatus: existing.registrationStatus,
    };
  }
  // Pagó entre el UPDATE y esta lectura: que se vuelva a intentar
  throw new Error("Estatus cambió durante el check-in");
}

// Busca por nombre (sin importar acentos) o teléfono
export async function searchAttendees(query: string) {
  await requireAdmin();
  const term = textKey(query);
  if (term.length < 3) return [];

  const attendees = await db.query.users.findMany({
    where: eq(users.role, "user"),
    columns: {
      id: true,
      firstName: true,
      lastName: true,
      phone: true,
      locality: true,
      profilePhotoUrl: true,
      registrationStatus: true,
      checkedInAt: true,
    },
    orderBy: [asc(users.firstName), asc(users.lastName)],
  });
  return attendees
    .filter(
      (a) =>
        textKey(`${a.firstName} ${a.lastName}`).includes(term) ||
        a.phone.includes(term),
    )
    .slice(0, 10);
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
