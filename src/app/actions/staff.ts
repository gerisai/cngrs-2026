"use server";

import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { rooms, users } from "@/db/schema";
import {
  requireAdmin,
  requireSuperAdmin,
  requireViewer,
} from "@/lib/admin-auth";
import { auditStatement } from "@/lib/audit";
import { diffChanges } from "@/lib/diff-changes";
import { isPhoneTaken } from "@/lib/registration";
import { canWrite, PANEL_ROLES, STAFF_ROLES } from "@/lib/roles";
import { fitsRoom } from "@/lib/rooms";

type Result = { success: true } | { success: false; error: string };

// El staff son las cuentas de administrador, Seguridad las de solo lectura y los
// ponentes no tienen acceso. De todos solo importa lo necesario para
// hospedarlos. Cualquiera con acceso al panel los consulta. Las cuentas del panel
// solo las cambia un superadmin; a los ponentes, cualquier admin.
export type StaffGroup = "staff" | "seguridad" | "ponentes";

const GROUP_ROLE = {
  staff: "admin",
  seguridad: "seguridad",
  ponentes: "ponente",
} as const;

const requireManager = (group: StaffGroup) =>
  group === "ponentes" ? requireAdmin() : requireSuperAdmin();

export async function getStaff(group: StaffGroup = "staff") {
  const admin = await requireViewer();
  const staff = await db.query.users.findMany({
    where:
      group === "staff"
        ? inArray(users.role, [...STAFF_ROLES])
        : eq(users.role, GROUP_ROLE[group]),
    columns: {
      id: true,
      firstName: true,
      lastName: true,
      phone: true,
      gender: true,
    },
    with: { room: true },
    orderBy: [asc(users.firstName), asc(users.lastName)],
  });
  return {
    group,
    canManage:
      group === "ponentes" ? canWrite(admin.role) : admin.role === "superadmin",
    staff: staff.map((person) => ({
      ...person,
      isSelf: person.id === admin.id,
    })),
  };
}

type StaffInput = {
  firstName: string;
  lastName: string;
  phone: string;
  gender: "M" | "F";
};

// Las mismas letras "decorativas" que en los asistentes se vuelven normales
function validateStaff(
  input: StaffInput,
): { ok: true; data: StaffInput } | { ok: false; error: string } {
  const clean = (value: unknown) =>
    String(value ?? "")
      .normalize("NFKC")
      .trim();
  const data = {
    firstName: clean(input.firstName),
    lastName: clean(input.lastName),
    phone: clean(input.phone),
    gender: input.gender,
  };
  if (!data.firstName) return { ok: false, error: "Falta el nombre." };
  if (!data.phone) return { ok: false, error: "Falta el teléfono." };
  if (data.gender !== "M" && data.gender !== "F") {
    return { ok: false, error: "El género es inválido." };
  }
  return { ok: true, data };
}

// Da de alta a un miembro con una contraseña temporal que deberá cambiar al
// entrar
export async function createStaff(
  input: StaffInput,
  group: StaffGroup = "staff",
): Promise<
  { success: true; tempPassword: string } | { success: false; error: string }
> {
  if (!Object.hasOwn(GROUP_ROLE, group)) {
    return { success: false, error: "Grupo inválido." };
  }
  const admin = await requireManager(group);
  const validation = validateStaff(input);
  if (!validation.ok) return { success: false, error: validation.error };
  const { data } = validation;
  if (await isPhoneTaken(data.phone)) {
    return { success: false, error: "Ese teléfono ya está registrado." };
  }

  const id = crypto.randomUUID();
  const tempPassword = randomBytes(9).toString("base64url");
  try {
    await db.batch([
      db.insert(users).values({
        ...data,
        id,
        password: await bcrypt.hash(tempPassword, 10),
        passwordResetRequired: true,
        role: GROUP_ROLE[group],
        // Datos de asistente que al staff no se le piden
        age: 0,
        shirtSize: "N/A",
        country: "N/A",
        state: "N/A",
        locality: "N/A",
        registrationStatus: "completado",
      }),
      auditStatement({
        adminId: admin.id,
        userId: id,
        entity: "user",
        entityId: id,
        action: "create",
        changes: { ...data, group },
      }),
    ]);
  } catch (error) {
    console.error("Error al crear staff:", error);
    return { success: false, error: "No se pudo crear al miembro." };
  }

  revalidatePath("/admin/users");
  revalidatePath("/admin/rooms");
  return { success: true, tempPassword };
}

// Nombre, teléfono y sexo. Del sexo depende con quién pueden compartir
// habitación
export async function updateStaff(
  userId: string,
  input: StaffInput,
): Promise<Result> {
  // Primero se exige poder cambiar algo; las cuentas del panel piden además ser
  // superadmin
  let admin = await requireAdmin();
  const target = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { role: true },
  });
  if (target?.role !== "ponente") admin = await requireSuperAdmin();
  const validation = validateStaff(input);
  if (!validation.ok) return { success: false, error: validation.error };
  const { data } = validation;
  const { gender } = data;

  const current = await db.query.users.findFirst({
    where: and(
      eq(users.id, userId),
      inArray(users.role, [...PANEL_ROLES, "ponente"]),
    ),
    columns: {
      firstName: true,
      lastName: true,
      phone: true,
      gender: true,
      roomId: true,
      roomGroupId: true,
    },
  });
  if (!current) return { success: false, error: "Persona no encontrada." };

  const { roomId, roomGroupId, ...before } = current;
  const changes = diffChanges(before, data);
  if (Object.keys(changes).length === 0) return { success: true };
  if (changes.phone && (await isPhoneTaken(data.phone))) {
    return { success: false, error: "Ese teléfono ya está registrado." };
  }

  // No puede dejar mezclada su petición ni su habitación
  if (changes.gender && roomGroupId) {
    const group = await db.query.users.findMany({
      where: and(eq(users.roomGroupId, roomGroupId), ne(users.id, userId)),
      columns: { gender: true },
    });
    const genders = group.map((m) => m.gender);
    if (!fitsRoom(gender, null, genders)) {
      return {
        success: false,
        error: "Quítalo primero de su petición de habitación.",
      };
    }
  }
  if (changes.gender && roomId !== null) {
    const room = await db.query.rooms.findFirst({
      where: eq(rooms.id, roomId),
    });
    const roommates = await db.query.users.findMany({
      where: and(eq(users.roomId, roomId), ne(users.id, userId)),
      columns: { gender: true },
    });
    const genders = roommates.map((r) => r.gender);
    if (!fitsRoom(gender, room ?? null, genders)) {
      return { success: false, error: "Quítalo primero de su habitación." };
    }
  }

  await db.batch([
    db.update(users).set(data).where(eq(users.id, userId)),
    auditStatement({
      adminId: admin.id,
      userId,
      entity: "user",
      entityId: userId,
      action: "update",
      changes,
    }),
  ]);

  revalidatePath("/admin/users");
  revalidatePath("/admin/rooms");
  return { success: true };
}

// Pasa a un miembro entre Staff (puede cambiar cosas) y Seguridad (solo lee). El
// superadmin no se mueve.
export async function moveStaff(
  userId: string,
  group: StaffGroup,
): Promise<Result> {
  const admin = await requireSuperAdmin();
  if (group !== "staff" && group !== "seguridad") {
    return { success: false, error: "Grupo inválido." };
  }
  const to = GROUP_ROLE[group];
  const current = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { role: true },
  });
  if (current?.role !== "admin" && current?.role !== "seguridad") {
    return { success: false, error: "No se puede mover a esta persona." };
  }
  if (current.role === to) return { success: true };

  await db.batch([
    db.update(users).set({ role: to }).where(eq(users.id, userId)),
    auditStatement({
      adminId: admin.id,
      userId,
      entity: "user",
      entityId: userId,
      action: "update",
      changes: { role: { from: current.role, to } },
    }),
  ]);

  revalidatePath("/admin/users");
  revalidatePath("/admin/rooms");
  return { success: true };
}
