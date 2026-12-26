"use server";

import { and, asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAdmin, requireViewer } from "@/lib/admin-auth";
import { MONITORS_PER_TEAM, TEAM_IDS, type TeamId } from "@/lib/teams";
import { refreshInstalledPass } from "@/lib/wallet";

type Result = { success: true } | { success: false; error: string };

export async function getTeamsBoard() {
  await requireViewer();
  return await db.query.users.findMany({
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
      team: true,
      isTeamMonitor: true,
    },
    orderBy: [asc(users.firstName), asc(users.lastName)],
  });
}

// Asigna, mueve o (con team null) quita a un asistente. El cambio y su entrada
// en la bitácora son una sola sentencia.
export async function assignTeam(
  userId: string,
  team: TeamId | null,
): Promise<Result> {
  const admin = await requireAdmin();
  if (team !== null && !TEAM_IDS.includes(team)) {
    return { success: false, error: "Equipo no válido." };
  }

  try {
    await db.execute(sql`
      WITH previous AS (
        SELECT id, team FROM users
        WHERE ${and(eq(users.id, userId), eq(users.role, "user"))}
        FOR UPDATE
      ), moved AS (
        -- El cargo de monitor es del equipo: al cambiar de equipo se pierde
        UPDATE users SET team = ${team}::team, is_team_monitor = FALSE
        FROM previous
        WHERE users.id = previous.id
          AND previous.team IS DISTINCT FROM ${team}::team
        RETURNING users.id, previous.team AS from_team
      )
      INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
      SELECT ${admin.id}::uuid, id, 'user', id::text, 'update',
        jsonb_build_object('team', jsonb_build_object('from', from_team, 'to', ${team}::team))
      FROM moved`);
  } catch (error) {
    console.error("Error al asignar equipo:", error);
    return { success: false, error: "No se pudo guardar la asignación." };
  }

  after(() => refreshInstalledPass(userId));

  revalidatePath("/admin/teams");
  revalidatePath("/admin/users");
  return { success: true };
}

// Nombra o retira a un monitor de su equipo
export async function setTeamMonitor(
  userId: string,
  monitor: boolean,
): Promise<Result> {
  const admin = await requireAdmin();
  const value = monitor === true;

  const hasRoom = value
    ? sql`(SELECT COUNT(*) FROM users other WHERE other.team = previous.team AND other.is_team_monitor) < ${MONITORS_PER_TEAM}`
    : sql`TRUE`;
  const change = sql`
    WITH previous AS (
      SELECT id, team, is_team_monitor FROM users
      WHERE ${and(eq(users.id, userId), eq(users.role, "user"))}
      FOR UPDATE
    ), changed AS (
      UPDATE users SET is_team_monitor = ${value}
      FROM previous
      WHERE users.id = previous.id
        AND previous.team IS NOT NULL
        AND previous.is_team_monitor IS DISTINCT FROM ${value}
        AND ${hasRoom}
      RETURNING users.id
    )
    INSERT INTO admin_audit_log (admin_id, user_id, entity, entity_id, action, changes)
    SELECT ${admin.id}::uuid, id, 'user', id::text, 'update',
      jsonb_build_object('isTeamMonitor', jsonb_build_object('from', ${!value}::boolean, 'to', ${value}::boolean))
    FROM changed
    RETURNING id`;

  try {
    // Candado por equipo: dos nombramientos a la vez no pueden pasar del límite
    const [, result] = await db.batch([
      db.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(team::text)) FROM users WHERE id = ${userId}`,
      ),
      db.execute(change),
    ]);

    if (result.rows.length === 0) {
      const current = await db.query.users.findFirst({
        where: and(eq(users.id, userId), eq(users.role, "user")),
        columns: { team: true, isTeamMonitor: true },
      });
      if (!current?.team) {
        return { success: false, error: "No pertenece a ningún equipo." };
      }
      if (current.isTeamMonitor !== value) {
        return {
          success: false,
          error: `El equipo ya tiene ${MONITORS_PER_TEAM} monitores.`,
        };
      }
    }
  } catch (error) {
    console.error("Error al cambiar monitor:", error);
    return { success: false, error: "No se pudo guardar el cambio." };
  }

  revalidatePath("/admin/teams");
  revalidatePath("/admin/users");
  return { success: true };
}
