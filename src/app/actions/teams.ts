"use server";

import { and, asc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requireAdmin } from "@/lib/admin-auth";
import { TEAM_IDS, type TeamId } from "@/lib/teams";

type Result = { success: true } | { success: false; error: string };

export async function getTeamsBoard() {
  await requireAdmin();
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
        UPDATE users SET team = ${team}::team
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

  revalidatePath("/admin/teams");
  revalidatePath("/admin/users");
  return { success: true };
}
