import { db } from "@/db";

// Los mensajes usan parse_mode=HTML: este template tag escapa cada valor
// interpolado, para que el texto del usuario nunca rompa el formato.
export function telegramHtml(
  strings: TemplateStringsArray,
  ...values: (string | number)[]
) {
  const escapeHtml = (value: string | number) =>
    String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  return strings.reduce(
    (result, part, i) => result + escapeHtml(values[i - 1]) + part,
  );
}

function callTelegram(
  token: string,
  method: string,
  body: Record<string, string>,
) {
  return fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// Comprueba que el token sea válido y que el bot tenga acceso al chat.
// Devuelve el mensaje de error, o null si la configuración funciona.
export async function checkTelegramConfig(token: string, chatId: string) {
  try {
    const response = await callTelegram(token, "getChat", { chat_id: chatId });
    if (response.ok) return null;
    if (response.status === 401 || response.status === 404) {
      return "Telegram rechazó el Bot Token.";
    }
    return "El bot no tiene acceso a ese Chat ID.";
  } catch (error) {
    console.error("Error verificando Telegram:", error);
    return "No se pudo conectar con Telegram. Intenta de nuevo.";
  }
}

// Envía un mensaje al chat de Telegram del admin configurado en settings.
// Nunca lanza: devuelve el resultado para que el llamador decida qué mostrar.
export async function notifyAdmin(
  html: string,
): Promise<"ok" | "unconfigured" | "error"> {
  try {
    const config = await db.query.settings.findFirst();
    if (!config?.telegramToken || !config?.telegramChatId) {
      return "unconfigured";
    }

    const response = await callTelegram(config.telegramToken, "sendMessage", {
      chat_id: config.telegramChatId,
      text: html,
      parse_mode: "HTML",
    });

    if (!response.ok) {
      console.error("Telegram API error:", await response.text());
      return "error";
    }
    return "ok";
  } catch (error) {
    console.error("Error enviando notificación de Telegram:", error);
    return "error";
  }
}
