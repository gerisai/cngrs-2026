import { sql } from "drizzle-orm";
import { db } from "@/db";

// Da equipo a un asistente con pago completado que aún no tiene; si no, no hace
// nada. Van como sentencias al final del `db.batch` que cambia el pago, después
// de actualizar el estatus. El mismo criterio que scripts/assign-teams.mjs: el
// equipo con menos personas de su sexo, luego el más chico, luego al azar.
export function autoTeamStatements(userId: string) {
  return [
    // Uno a la vez, para que dos pagos simultáneos no escojan con la misma foto
    db.execute(sql`SELECT pg_advisory_xact_lock(hashtext('auto-team'))`),
    db.execute(sql`
      UPDATE users AS person SET team = (
        SELECT option.team
        FROM unnest(enum_range(NULL::team)) AS option(team)
        LEFT JOIN users AS member
          ON member.team = option.team AND member.role = 'user'
        GROUP BY option.team
        ORDER BY
          count(*) FILTER (WHERE member.gender = person.gender),
          count(member.id),
          random()
        LIMIT 1
      )
      WHERE person.id = ${userId}
        AND person.role = 'user'
        AND person.team IS NULL
        AND person.registration_status = 'completado'`),
  ] as const;
}
