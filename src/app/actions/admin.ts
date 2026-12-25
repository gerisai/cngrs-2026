"use server";

import bcrypt from "bcryptjs";
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  notInArray,
  sql,
  sum,
} from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  agendaDays,
  events,
  localities,
  notifications,
  payments,
  settings,
  users,
  venues,
} from "@/db/schema";
import { requireAdmin, requireAdminFor, requireViewer } from "@/lib/admin-auth";
import { receiptMarker } from "@/lib/receipt-duplicates";
import {
  getRequiredAmount,
  recomputeStatusStatement,
} from "@/lib/registration-status";
import {
  checkCartaResponsivaExists,
  deleteCartaResponsivaTemplate as deleteCartaResponsivaFromR2,
  deleteFile,
  getCartaResponsivaUrl,
  uploadCartaResponsivaTemplate as uploadCartaResponsivaToR2,
  uploadFile,
} from "@/lib/storage";
import { autoTeamStatements } from "@/lib/team-assignment";

// --- GESTIÓN DE LOCALIDADES ---
export async function getLocalities() {
  return await db.select().from(localities).orderBy(asc(localities.name));
}

export async function createLocality(data: {
  name: string;
  state: string;
  country: string;
}) {
  await requireAdmin();
  const name = data.name.trim();
  const state = data.state.trim();
  const country = data.country.trim();

  // Duplicado: misma localidad/estado/país comparando en minúsculas
  const existing = await db
    .select({ id: localities.id })
    .from(localities)
    .where(
      and(
        sql`lower(${localities.name}) = ${name.toLowerCase()}`,
        sql`lower(${localities.state}) = ${state.toLowerCase()}`,
        sql`lower(${localities.country}) = ${country.toLowerCase()}`,
      ),
    );

  if (existing.length > 0) {
    return { success: false as const, error: "Ya existe esa localidad" };
  }

  const [inserted] = await db
    .insert(localities)
    .values({ name, state, country })
    .returning({ id: localities.id });

  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/localities");
  revalidatePath("/auth/register");
  return { success: true as const, id: inserted.id };
}

export async function deleteLocality(id: number) {
  await requireAdmin();
  await db.delete(localities).where(eq(localities.id, id));
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/localities");
  revalidatePath("/auth/register");
  return { success: true };
}

export async function updateLocality(
  id: number,
  data: { name: string; state: string; country: string },
) {
  await requireAdmin();
  await db.update(localities).set(data).where(eq(localities.id, id));
  revalidatePath("/admin/dashboard");
  revalidatePath("/admin/localities");
  revalidatePath("/auth/register");
  return { success: true };
}

// --- GESTIÓN DE CONFIGURACIÓN ---
export async function getSettings() {
  try {
    let config = await db.query.settings.findFirst();
    if (!config) {
      const [newConfig] = await db.insert(settings).values({}).returning();
      config = newConfig;
    }
    // Pública (registro y panel del asistente): sin credenciales de Telegram.
    const {
      telegramToken: _token,
      telegramChatId: _chat,
      ...publicConfig
    } = config;
    return publicConfig;
  } catch (error) {
    console.error("Error al obtener settings:", error);
    return {
      fullPaymentPrice: 1500,
      registrationFeePrice: 500,
      stripePercentage: "3.6",
      stripeFixedFee: 3,
      termsAndConditions: "",
      priceDeadline: null,
      bankName: "BBVA",
      bankCLABE: "0123 4567 8901 2345 67",
      bankHolder: "JIDI Internacional A.C.",
    };
  }
}

export async function updateSettings(data: {
  fullPaymentPrice: number;
  registrationFeePrice: number;
  stripePercentage: string;
  stripeFixedFee: number;
  termsAndConditions?: string;
  priceDeadline?: Date | null;
  bankName?: string;
  bankCLABE?: string;
  bankHolder?: string;
  oxxoCardNumber?: string;
}) {
  await requireAdmin();
  await db.update(settings).set({ ...data, updatedAt: new Date() });
  revalidatePath("/admin/dashboard");
  revalidatePath("/auth/register");
  return { success: true };
}

// --- GESTIÓN DE SEDE ---
export async function getVenue() {
  let venue = await db.query.venues.findFirst();
  if (!venue) {
    const [newVenue] = await db
      .insert(venues)
      .values({
        name: "Sede Principal",
        address: "Dirección de la sede",
        description: "Descripción de la sede",
        mapsUrl: "https://maps.google.com",
      })
      .returning();
    venue = newVenue;
  }
  return venue;
}

export async function updateVenue(data: any) {
  await requireAdmin();
  const current = await getVenue();
  await db.update(venues).set(data).where(eq(venues.id, current.id));
  revalidatePath("/admin/dashboard");
  revalidatePath("/dashboard/venue");
  return { success: true };
}

// --- GESTIÓN DE USUARIOS (ASISTENTES) ---
export async function getUsers() {
  await requireViewer();
  const attendees = await db.query.users.findMany({
    where: eq(users.role, "user"),
    columns: { password: false },
    with: {
      emergencyContact: true,
      healthInfo: true,
      payments: true,
      room: true,
    },
    orderBy: [desc(users.createdAt)],
  });
  const mark = await receiptMarker();
  return attendees.map((user) => ({
    ...user,
    payments: user.payments.map(mark),
  }));
}

export async function deleteUser(userId: string) {
  const admin = await requireAdminFor(userId);
  if (userId === admin.id) {
    return { success: false, error: "No puedes eliminar tu propia cuenta." };
  }
  try {
    // 1. Obtener al usuario y sus pagos para tener las URLs de los archivos
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
      with: {
        payments: true,
      },
    });

    if (user) {
      // 2. Eliminar foto de perfil
      if (user.profilePhotoUrl) await deleteFile(user.profilePhotoUrl);

      // 3. Eliminar INE / Carta Responsiva
      if (user.documentUrl) await deleteFile(user.documentUrl);

      // 4. Eliminar todos los comprobantes de pago
      if (user.payments) {
        for (const payment of user.payments) {
          if (payment.proofUrl) await deleteFile(payment.proofUrl);
        }
      }
    }

    // 5. Eliminar de la base de datos (las relaciones se borran por CASCADE en el esquema)
    await db.delete(users).where(eq(users.id, userId));
    // Una petición de quedarse juntos no puede quedar con una sola persona
    await db.execute(sql`
      UPDATE users SET room_group_id = NULL
      WHERE room_group_id IN (
        SELECT room_group_id FROM users
        WHERE room_group_id IS NOT NULL
        GROUP BY room_group_id HAVING COUNT(*) < 2
      )`);

    revalidatePath("/admin/users");
    revalidatePath("/admin/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error al eliminar usuario y sus archivos:", error);
    return {
      success: false,
      error: "No se pudo eliminar al usuario completamente",
    };
  }
}

export async function updateUserDocument(userId: string, formData: FormData) {
  await requireAdminFor(userId);
  try {
    const file = formData.get("documento") as File;
    if (!file) return { success: false, error: "No file provided" };

    const url = await uploadFile(file, "Carta Responsiva");

    await db
      .update(users)
      .set({ documentUrl: url })
      .where(eq(users.id, userId));

    revalidatePath("/admin/users");
    return { success: true, url };
  } catch (error) {
    console.error("Error updating document:", error);
    return { success: false };
  }
}

// --- GESTIÓN DE PAGOS ---
export async function getPendingPayments() {
  await requireViewer();
  const pending = await db.query.payments.findMany({
    where: eq(payments.status, "revision"),
    with: {
      user: { columns: { password: false } },
    },
    orderBy: [desc(payments.createdAt)],
  });
  return pending.map(await receiptMarker());
}

export async function getRejectedPayments() {
  await requireViewer();
  // Usuarios que ya tienen al menos un pago validado (no hay que contactarlos)
  const paid = await db
    .selectDistinct({ id: payments.userId })
    .from(payments)
    .where(eq(payments.status, "completado"));
  const paidIds = paid.map((p) => p.id);

  return await db.query.payments.findMany({
    where: and(
      eq(payments.status, "rechazado"),
      paidIds.length > 0 ? notInArray(payments.userId, paidIds) : undefined,
    ),
    with: {
      user: { columns: { password: false } },
    },
    orderBy: [desc(payments.createdAt)],
  });
}

export async function validatePayment(
  paymentId: number,
  status: "completado" | "rechazado",
  rejectionReason?: string,
) {
  await requireAdmin();
  try {
    const current = await db.query.payments.findFirst({
      where: eq(payments.id, paymentId),
    });
    if (!current) return { success: false };

    // Pago + recálculo del estatus del asistente en una sola transacción
    const required = await getRequiredAmount();
    const [[updatedPayment]] = await db.batch([
      db
        .update(payments)
        .set({
          status,
          ...(status === "rechazado" && rejectionReason
            ? { rejectionReason }
            : {}),
        })
        .where(eq(payments.id, paymentId))
        .returning(),
      recomputeStatusStatement(current.userId, required),
      ...autoTeamStatements(current.userId),
    ]);

    // Un pago rechazado ya no necesita su comprobante
    if (status === "rechazado" && updatedPayment.proofUrl) {
      try {
        await deleteFile(updatedPayment.proofUrl);
      } catch (error) {
        console.error("Error al eliminar comprobante:", error);
        // No fallar si no se puede eliminar el archivo
      }
    }

    revalidatePath("/admin/payments");
    revalidatePath("/admin/dashboard");
    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Error al validar pago:", error);
    return { success: false };
  }
}

// --- GESTIÓN DE DÍAS DE AGENDA ---
export async function getAgendaDays() {
  return await db.select().from(agendaDays).orderBy(asc(agendaDays.sortOrder));
}

export async function createAgendaDay(data: {
  label: string;
  date: string;
  sortOrder: number;
}) {
  await requireAdmin();
  await db.insert(agendaDays).values(data);
  revalidatePath("/admin/agenda");
  revalidatePath("/dashboard/agenda");
  return { success: true };
}

export async function deleteAgendaDay(id: number) {
  await requireAdmin();
  // Delete associated events first
  const dayIdStr = id.toString();
  await db.delete(events).where(eq(events.dayId, dayIdStr));
  await db.delete(agendaDays).where(eq(agendaDays.id, id));
  revalidatePath("/admin/agenda");
  revalidatePath("/dashboard/agenda");
  return { success: true };
}

// --- GESTIÓN DE AGENDA ---
export async function createEvent(data: any) {
  await requireAdmin();
  try {
    await db.insert(events).values(data);
    revalidatePath("/admin/agenda");
    revalidatePath("/dashboard/agenda");
    return { success: true };
  } catch (_error) {
    return { success: false };
  }
}

export async function deleteEvent(eventId: number) {
  await requireAdmin();
  await db.delete(events).where(eq(events.id, eventId));
  revalidatePath("/admin/agenda");
  revalidatePath("/dashboard/agenda");
}

// --- GESTIÓN DE NOTIFICACIONES ---
export async function broadcastNotification(data: {
  title: string;
  message: string;
  fullContent: string;
  type: string;
  isPinned: boolean;
}) {
  await requireAdmin();
  try {
    // Si el nuevo aviso es fijado, desfijamos todos los anteriores primero
    if (data.isPinned) {
      await db.update(notifications).set({ isPinned: false });
    }

    await db.insert(notifications).values(data);
    revalidatePath("/admin/notifications");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/notifications");
    return { success: true };
  } catch (_error) {
    return { success: false };
  }
}

// --- GESTIÓN DE CARTA RESPONSIVA ---
// Usa ruta fija en R2: templates/carta-responsiva.pdf

export async function uploadCartaResponsivaTemplate(formData: FormData) {
  await requireAdmin();
  try {
    const file = formData.get("template") as File;
    if (!file) return { success: false, error: "No file provided" };

    // Subir a ruta fija (sobreescribe si ya existe)
    const uploaded = await uploadCartaResponsivaToR2(file);
    if (!uploaded.success)
      return { success: false, error: "Error al subir la plantilla" };

    revalidatePath("/admin/dashboard");
    revalidatePath("/auth/register");
    return { success: true, url: uploaded.url, fileName: file.name };
  } catch (error) {
    console.error("Error uploading carta responsiva template:", error);
    return { success: false, error: "Error al subir la plantilla" };
  }
}

export async function getCartaResponsivaTemplate() {
  try {
    const exists = await checkCartaResponsivaExists();
    if (!exists) {
      return { success: false, error: "No template found" };
    }

    const url = getCartaResponsivaUrl();
    return { success: true, templateUrl: url };
  } catch (error) {
    console.error("Error getting carta responsiva template:", error);
    return { success: false, error: "Error al obtener la plantilla" };
  }
}

export async function deleteCartaResponsivaTemplate() {
  await requireAdmin();
  try {
    await deleteCartaResponsivaFromR2();

    revalidatePath("/admin/dashboard");
    revalidatePath("/auth/register");
    return { success: true };
  } catch (error) {
    console.error("Error deleting carta responsiva template:", error);
    return { success: false, error: "Error al eliminar la plantilla" };
  }
}

// --- GESTIÓN DE INFORMACIÓN DE SOPORTE ---
export async function getSupportInfo() {
  try {
    const config = await db.query.settings.findFirst();
    if (!config) {
      return {
        supportPhone: "+52 (555) 123-4567",
        supportEmail: "soporte@cngrs.mx",
        supportHours: "Lunes a Viernes, 9:00 AM - 6:00 PM",
      };
    }
    return {
      supportPhone: config.supportPhone || "+52 (555) 123-4567",
      supportEmail: config.supportEmail || "soporte@cngrs.mx",
      supportHours: config.supportHours || "Lunes a Viernes, 9:00 AM - 6:00 PM",
    };
  } catch (error) {
    console.error("Error getting support info:", error);
    return {
      supportPhone: "+52 (555) 123-4567",
      supportEmail: "soporte@cngrs.mx",
      supportHours: "Lunes a Viernes, 9:00 AM - 6:00 PM",
    };
  }
}

export async function updateSupportInfo(data: {
  supportPhone?: string;
  supportEmail?: string;
  supportHours?: string;
}) {
  await requireAdmin();
  try {
    await db.update(settings).set({ ...data, updatedAt: new Date() });
    revalidatePath("/admin/dashboard");
    revalidatePath("/auth/login");
    return { success: true };
  } catch (error) {
    console.error("Error updating support info:", error);
    return {
      success: false,
      error: "Error al actualizar información de soporte",
    };
  }
}

// --- PASSWORD RESET MANAGEMENT ---
export async function generateTemporaryPassword(userId: string) {
  const admin = await requireAdminFor(userId);
  // Cerraría la sesión antes de poder ver la contraseña
  if (userId === admin.id) {
    return {
      success: false,
      error: "No puedes resetear tu propia contraseña desde aquí.",
    };
  }
  try {
    const user = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });

    if (!user) {
      return { success: false, error: "Usuario no encontrado" };
    }

    // Generate a random temporary password (12 characters, mix of letters and numbers)
    const tempPassword =
      Math.random().toString(36).slice(2, 10).toUpperCase() +
      Math.random().toString(36).slice(2, 6).toUpperCase();

    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    // Update user password and mark that they need to change it
    await db
      .update(users)
      .set({
        password: hashedPassword,
        passwordResetRequired: true,
      })
      .where(eq(users.id, userId));

    revalidatePath("/admin/users");
    revalidatePath("/dashboard");

    return {
      success: true,
      tempPassword: tempPassword,
      message: `Contraseña temporal generada: ${tempPassword}. El usuario deberá cambiarla en su próximo login.`,
    };
  } catch (error) {
    console.error("Error generating temporary password:", error);
    return {
      success: false,
      error: "Error al generar contraseña temporal",
    };
  }
}
