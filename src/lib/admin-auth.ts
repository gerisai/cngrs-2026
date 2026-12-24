import { eq } from "drizzle-orm";
import { getSessionUser } from "@/app/actions/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { isAdminRole } from "@/lib/roles";

// Las Server Actions son endpoints públicos: toda acción administrativa debe
// llamar esto primero. Devuelve el admin en sesión o lanza.
export async function requireAdmin() {
  const user = await getSessionUser();
  if (!user || !isAdminRole(user.role)) {
    throw new Error("No autorizado");
  }
  return user;
}

export async function requireSuperAdmin() {
  const user = await requireAdmin();
  if (user.role !== "superadmin") {
    throw new Error("No autorizado");
  }
  return user;
}

// Para acciones que sirven tanto para asistentes como para staff: tocar una
// cuenta de staff requiere ser superadmin
export async function requireAdminFor(targetId: string) {
  const admin = await requireAdmin();
  const target = await db.query.users.findFirst({
    where: eq(users.id, targetId),
    columns: { role: true },
  });
  if (target && isAdminRole(target.role) && admin.role !== "superadmin") {
    throw new Error("No autorizado");
  }
  return admin;
}
