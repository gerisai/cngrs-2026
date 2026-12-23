"use server";

import { and, asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { rooms, users } from "@/db/schema";
import { requireAdmin } from "@/lib/admin-auth";

type Result = { success: true } | { success: false; error: string };

export async function getRoomsBoard() {
  await requireAdmin();
  const [roomList, attendees] = await Promise.all([
    db.select().from(rooms).orderBy(asc(rooms.id)),
    db.query.users.findMany({
      where: eq(users.role, "user"),
      columns: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        age: true,
        gender: true,
        locality: true,
        registrationStatus: true,
        roomId: true,
      },
      orderBy: [asc(users.firstName), asc(users.lastName)],
    }),
  ]);
  return { rooms: roomList, attendees };
}

// Asigna, mueve o (con roomId null) libera a un asistente. El cambio y su
// entrada en la bitácora son una sola sentencia.
export async function assignRoom(
  userId: string,
  roomId: number | null,
): Promise<Result> {
  const admin = await requireAdmin();

  // Sin cupo o sin cambio, el UPDATE no toca filas
  const hasSpace =
    roomId === null
      ? sql`TRUE`
      : sql`(SELECT COUNT(*) FROM users WHERE room_id = ${roomId}) < (SELECT capacity FROM rooms WHERE id = ${roomId})`;
  const move = sql`
    WITH previous AS (
      SELECT id, room_id FROM users
      WHERE ${and(eq(users.id, userId), eq(users.role, "user"))}
      FOR UPDATE
    ), moved AS (
      UPDATE users SET room_id = ${roomId}::integer
      FROM previous
      WHERE users.id = previous.id
        AND previous.room_id IS DISTINCT FROM ${roomId}::integer
        AND ${hasSpace}
      RETURNING users.id, previous.room_id AS from_room
    )
    INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
    SELECT ${admin.id}::uuid, id, 'user', id::text, 'update',
      jsonb_build_object('roomId', jsonb_build_object('from', from_room, 'to', ${roomId}::integer))
    FROM moved
    RETURNING id`;

  try {
    // El candado sobre la habitación pone en fila las asignaciones simultáneas
    // para que no rebasen la capacidad
    const [, result] = await db.batch([
      db.execute(sql`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`),
      db.execute(move),
    ]);

    if (result.rows.length === 0) {
      const current = await db.query.users.findFirst({
        where: and(eq(users.id, userId), eq(users.role, "user")),
        columns: { roomId: true },
      });
      if (!current)
        return { success: false, error: "Asistente no encontrado." };
      if (current.roomId !== roomId)
        return { success: false, error: "La habitación ya está llena." };
    }
  } catch (error) {
    console.error("Error al asignar habitación:", error);
    return { success: false, error: "No se pudo guardar la asignación." };
  }

  revalidatePath("/admin/rooms");
  revalidatePath("/admin/users");
  return { success: true };
}
