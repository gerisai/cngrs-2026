"use server";

import { and, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { settings, supportChats, supportMessages } from "@/db/schema";
import { requireAdmin, requireViewer } from "@/lib/admin-auth";
import { checkTelegramConfig, notifyAdmin, telegramHtml } from "@/lib/telegram";

export async function createSupportChat(
  visitorName: string,
  visitorPhone?: string,
) {
  const [chat] = await db
    .insert(supportChats)
    .values({
      visitorName,
      visitorPhone: visitorPhone || null,
    })
    .returning();

  // Welcome message
  await db.insert(supportMessages).values({
    chatId: chat.id,
    sender: "admin",
    message:
      "¡Hola! Bienvenido al soporte de CNGRS26. Un miembro de nuestro equipo te atenderá pronto.",
  });

  return chat;
}

export async function updateTelegramConfig(token: string, chatId: string) {
  await requireAdmin();
  const telegramToken = token.trim();
  const telegramChatId = chatId.trim();
  // Ambos vacíos desactiva las notificaciones.
  if (telegramToken || telegramChatId) {
    const error = await checkTelegramConfig(telegramToken, telegramChatId);
    if (error) return { success: false, error };
  }
  const existing = await db.query.settings.findFirst();
  if (existing) {
    await db.update(settings).set({
      telegramToken,
      telegramChatId,
      updatedAt: new Date(),
    });
  }
  return { success: true };
}

export async function sendSupportMessage(
  chatId: string,
  message: string,
  sender: "visitor" | "admin",
) {
  // Escribir como "admin" sólo lo puede hacer un admin; el visitante usa "visitor".
  if (sender === "admin") await requireAdmin();
  const [msg] = await db
    .insert(supportMessages)
    .values({ chatId, sender, message })
    .returning();

  await db
    .update(supportChats)
    .set({ updatedAt: new Date() })
    .where(eq(supportChats.id, chatId));

  // Telegram Notification ONLY for the first visitor message
  if (sender === "visitor") {
    try {
      // Check if this is the first message from the visitor
      const visitorMessages = await db
        .select()
        .from(supportMessages)
        .where(
          and(
            eq(supportMessages.chatId, chatId),
            eq(supportMessages.sender, "visitor"),
          ),
        );

      if (visitorMessages.length === 1) {
        const chat = await getChatById(chatId);

        if (chat) {
          const panelUrl = `${process.env.NEXT_PUBLIC_APP_URL || "https://cngrs.mx"}/admin/soporte`;
          await notifyAdmin(
            telegramHtml`🔔 <b>Soporte CNGRS26</b>\n\n👤 <b>${chat.visitorName}</b> dice:\n"${message}"\n\n<a href="${panelUrl}">Responder en el Panel</a>`,
          );
        }
      }
    } catch (error) {
      console.error("Error sending Telegram notification:", error);
    }
  }

  return msg;
}

export async function getSupportMessages(chatId: string, afterId?: number) {
  if (afterId) {
    return await db
      .select()
      .from(supportMessages)
      .where(
        and(
          eq(supportMessages.chatId, chatId),
          gt(supportMessages.id, afterId),
        ),
      )
      .orderBy(supportMessages.id);
  }

  return await db
    .select()
    .from(supportMessages)
    .where(eq(supportMessages.chatId, chatId))
    .orderBy(supportMessages.id);
}

export async function getActiveSupportChats() {
  await requireViewer();
  return await db.query.supportChats.findMany({
    where: eq(supportChats.status, "active"),
    with: { messages: true },
    orderBy: [desc(supportChats.updatedAt)],
  });
}

export async function getAllSupportChats() {
  await requireViewer();
  return await db.query.supportChats.findMany({
    with: { messages: true },
    orderBy: [desc(supportChats.updatedAt)],
  });
}

export async function closeSupportChat(chatId: string) {
  await requireAdmin();
  await db
    .update(supportChats)
    .set({ status: "closed", updatedAt: new Date() })
    .where(eq(supportChats.id, chatId));
  return { success: true };
}

export async function getChatById(chatId: string) {
  return await db.query.supportChats.findFirst({
    where: eq(supportChats.id, chatId),
    with: { messages: true },
  });
}
