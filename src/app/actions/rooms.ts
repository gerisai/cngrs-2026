"use server";

import { asc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { rooms, users } from "@/db/schema";
import { requireSuperAdmin, requireViewer } from "@/lib/admin-auth";
import { fitsRoom, type RoomRestriction } from "@/lib/rooms";
import { refreshInstalledPass } from "@/lib/wallet";

type Result = { success: true } | { success: false; error: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Todos en el panel consultan las habitaciones; solo un superadmin las cambia
export async function getRoomsBoard() {
  const viewer = await requireViewer();
  const [roomList, attendees] = await Promise.all([
    db.select().from(rooms).orderBy(asc(rooms.id)),
    db.query.users.findMany({
      columns: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        age: true,
        gender: true,
        role: true,
        locality: true,
        registrationStatus: true,
        roomId: true,
        roomGroupId: true,
      },
      orderBy: [asc(users.firstName), asc(users.lastName)],
    }),
  ]);
  return {
    canAssign: viewer.role === "superadmin",
    rooms: roomList,
    attendees,
  };
}

// Asigna, mueve o (con roomId null) libera a un asistente, junto con quienes
// pidieron quedarse con él. El cambio y su bitácora son una sola sentencia.
export async function assignRoom(
  userId: string,
  roomId: number | null,
): Promise<Result> {
  const admin = await requireSuperAdmin();

  // Sin cupo para todos, o mezclando hombres y mujeres fuera del hotel, el
  // UPDATE no toca filas
  const others = sql`SELECT gender FROM users WHERE room_id = ${roomId} AND id NOT IN (SELECT id FROM movers)`;
  const canEnter =
    roomId === null
      ? sql`TRUE`
      : sql`(SELECT COUNT(*) FROM (${others}) o) + (SELECT COUNT(*) FROM movers) <= (SELECT capacity FROM rooms WHERE id = ${roomId})
        AND EXISTS (
          SELECT 1 FROM rooms
          WHERE id = ${roomId}
            AND (type::text LIKE 'habitacion%' OR (
              (restriction IS NULL OR NOT EXISTS (
                SELECT 1 FROM movers WHERE gender::text <> rooms.restriction::text
              ))
              AND NOT (
                'M' IN (SELECT gender::text FROM movers UNION ALL SELECT gender::text FROM (${others}) o)
                AND 'F' IN (SELECT gender::text FROM movers UNION ALL SELECT gender::text FROM (${others}) o)
              )
            ))
        )`;
  const move = sql`
    WITH target AS (
      SELECT id, room_group_id FROM users
      WHERE ${eq(users.id, userId)}
    ), movers AS (
      SELECT u.id, u.room_id, u.gender FROM users u, target
      WHERE u.id = target.id OR u.room_group_id = target.room_group_id
      FOR UPDATE OF u
    ), moved AS (
      UPDATE users SET room_id = ${roomId}::integer
      FROM movers
      WHERE users.id = movers.id
        AND movers.room_id IS DISTINCT FROM ${roomId}::integer
        AND ${canEnter}
      RETURNING users.id, movers.room_id AS from_room
    )
    INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
    SELECT ${admin.id}::uuid, id, 'user', id::text, 'update',
      jsonb_build_object('roomId', jsonb_build_object('from', from_room, 'to', ${roomId}::integer))
    FROM moved
    RETURNING user_id`;

  try {
    // El candado sobre la habitación pone en fila las asignaciones simultáneas
    // para que no rebasen la capacidad
    const [, result] = await db.batch([
      db.execute(sql`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`),
      db.execute(move),
    ]);

    if (result.rows.length === 0) {
      const failure = await explainFailure(userId, roomId);
      if (failure) return { success: false, error: failure };
    }
    // Quienes ya hicieron check-in ven la habitación nueva en su pase
    const moved = result.rows.map((row) => String(row.user_id));
    after(() => Promise.all(moved.map((id) => refreshInstalledPass(id))));
  } catch (error) {
    console.error("Error al asignar habitación:", error);
    return { success: false, error: "No se pudo guardar la asignación." };
  }

  revalidatePath("/admin/rooms");
  revalidatePath("/admin/users");
  return { success: true };
}

// Por qué no se movió nadie; undefined si ya estaban donde se pidió
async function explainFailure(userId: string, roomId: number | null) {
  const current = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { id: true, roomGroupId: true },
  });
  if (!current) return "Asistente no encontrado.";

  const movers = await db.query.users.findMany({
    where: current.roomGroupId
      ? eq(users.roomGroupId, current.roomGroupId)
      : eq(users.id, userId),
    columns: { id: true, roomId: true, gender: true },
  });
  if (movers.every((m) => m.roomId === roomId) || roomId === null) return;

  const room = await db.query.rooms.findFirst({ where: eq(rooms.id, roomId) });
  if (!room) return "Habitación no encontrada.";

  const occupants = await db.query.users.findMany({
    where: eq(users.roomId, roomId),
    columns: { id: true, gender: true },
  });
  const genders = occupants
    .filter((o) => !movers.some((m) => m.id === o.id))
    .map((o) => o.gender);
  if (!movers.every((m) => fitsRoom(m.gender, room, genders))) {
    return "No puede haber hombres y mujeres en la misma habitación.";
  }
  return movers.length > 1
    ? `No hay lugar para las ${movers.length} personas que van juntas.`
    : "La habitación ya está llena.";
}

// Crea, edita o (con menos de dos personas) elimina una petición de quedarse
// juntos. No mueve a nadie de habitación.
export async function saveRoommateRequest(
  groupId: string | null,
  userIds: string[],
): Promise<Result> {
  const admin = await requireSuperAdmin();

  const ids = [...new Set(userIds)];
  if (![...ids, ...(groupId ? [groupId] : [])].every((id) => UUID.test(id))) {
    return { success: false, error: "Datos no válidos." };
  }

  try {
    const members = ids.length
      ? await db.query.users.findMany({
          where: inArray(users.id, ids),
          columns: { gender: true },
        })
      : [];
    if (members.length !== ids.length) {
      return { success: false, error: "Asistente no encontrado." };
    }
    const genders = new Set(members.map((m) => m.gender));
    if (genders.has("M") && genders.has("F")) {
      return {
        success: false,
        error: "Hombres y mujeres no pueden compartir habitación.",
      };
    }

    const keep = ids.length > 1 ? ids : [];
    const nextId = groupId ?? crypto.randomUUID();
    const joins = keep.length ? inArray(users.id, keep) : sql`FALSE`;
    const leaves = groupId ? eq(users.roomGroupId, groupId) : sql`FALSE`;

    // Las peticiones de las que alguien salió y quedaron con una sola persona
    // también se deshacen
    await db.batch([
      db.execute(sql`
        WITH previous AS (
          SELECT id, room_group_id FROM users
          WHERE ${joins} OR ${leaves}
          FOR UPDATE
        ), changed AS (
          UPDATE users
          SET room_group_id = CASE WHEN ${joins} THEN ${nextId}::uuid END
          FROM previous
          WHERE users.id = previous.id
          RETURNING users.id, previous.room_group_id AS from_group, users.room_group_id AS to_group
        )
        INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
        SELECT ${admin.id}::uuid, id, 'user', id::text, 'update',
          jsonb_build_object('roomGroupId', jsonb_build_object('from', from_group, 'to', to_group))
        FROM changed
        WHERE from_group IS DISTINCT FROM to_group`),
      db.execute(sql`
        UPDATE users SET room_group_id = NULL
        WHERE room_group_id IN (
          SELECT room_group_id FROM users
          WHERE room_group_id IS NOT NULL
          GROUP BY room_group_id HAVING COUNT(*) < 2
        )`),
    ]);
  } catch (error) {
    console.error("Error al guardar la petición:", error);
    return { success: false, error: "No se pudo guardar la petición." };
  }

  revalidatePath("/admin/rooms");
  return { success: true };
}

// Reserva la habitación para un sexo, o (con null) quita la reserva
export async function setRoomRestriction(
  roomId: number,
  restriction: RoomRestriction | null,
): Promise<Result> {
  await requireSuperAdmin();
  if (restriction !== null && restriction !== "M" && restriction !== "F") {
    return { success: false, error: "Restricción no válida." };
  }

  // No se puede reservar si ya hay alguien del otro sexo adentro
  const allowed =
    restriction === null
      ? sql`TRUE`
      : sql`type::text NOT LIKE 'habitacion%' AND NOT EXISTS (SELECT 1 FROM users WHERE room_id = ${roomId} AND gender::text <> ${restriction})`;

  try {
    // Mismo candado que al asignar, para no cruzarse con una asignación
    const [, result] = await db.batch([
      db.execute(sql`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`),
      db.execute(
        sql`UPDATE rooms SET restriction = ${restriction}::room_restriction WHERE id = ${roomId} AND ${allowed} RETURNING id`,
      ),
    ]);
    if (result.rows.length === 0) {
      return {
        success: false,
        error: "Quita primero a quienes no cumplen la restricción.",
      };
    }
  } catch (error) {
    console.error("Error al restringir habitación:", error);
    return { success: false, error: "No se pudo guardar la restricción." };
  }

  revalidatePath("/admin/rooms");
  return { success: true };
}

const MAX_CAPACITY = 200;

// Cambia cuántas personas caben. No puede quedar por debajo de las que ya están
export async function setRoomCapacity(
  roomId: number,
  capacity: number,
): Promise<Result> {
  await requireSuperAdmin();
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > MAX_CAPACITY) {
    return {
      success: false,
      error: `La capacidad debe ser un número entre 1 y ${MAX_CAPACITY}.`,
    };
  }

  try {
    // Mismo candado que al asignar, para no cruzarse con una asignación
    const [, result] = await db.batch([
      db.execute(sql`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`),
      db.execute(
        sql`UPDATE rooms SET capacity = ${capacity} WHERE id = ${roomId} AND (SELECT COUNT(*) FROM users WHERE room_id = ${roomId}) <= ${capacity} RETURNING id`,
      ),
    ]);
    if (result.rows.length === 0) {
      return {
        success: false,
        error: "Hay más personas en la habitación que esa capacidad.",
      };
    }
  } catch (error) {
    console.error("Error al cambiar la capacidad:", error);
    return { success: false, error: "No se pudo guardar la capacidad." };
  }

  revalidatePath("/admin/rooms");
  return { success: true };
}
