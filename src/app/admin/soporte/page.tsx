import { getActiveSupportChats } from "@/app/actions/support";
import { AdminSoporteClient } from "@/components/admin/AdminSoporteClient";
import { db } from "@/db";
import { requireViewer } from "@/lib/admin-auth";
import { canWrite } from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function AdminSoportePage() {
  const [chats, settings] = await Promise.all([
    getActiveSupportChats(),
    db.query.settings.findFirst(),
  ]);

  // Las credenciales de Telegram no son para cuentas de solo lectura
  const writer = canWrite((await requireViewer()).role);

  return (
    <AdminSoporteClient
      initialChats={chats}
      initialTelegramToken={writer ? settings?.telegramToken || "" : ""}
      initialTelegramChatId={writer ? settings?.telegramChatId || "" : ""}
    />
  );
}
