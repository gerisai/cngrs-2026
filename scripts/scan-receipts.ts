// Analiza con Google Vision los comprobantes que aún no tienen monto detectado.
// Cada comprobante es una llamada (de pago) a Vision.
//   npx tsx --env-file=.env --env-file=.env.local scripts/scan-receipts.ts          → sólo cuenta (local)
//   npx tsx --env-file=.env --env-file=.env.local scripts/scan-receipts.ts --run    → analiza (local)
// En local hace máximo 5 llamadas por corrida (RECEIPT_SCAN_LIMIT).
// Sin --env-file=.env.local usa la base y los archivos de .env (producción).
import { and, desc, isNotNull, isNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { localScanLimitReached, scanReceipt } from "@/lib/receipt-scan";

async function main() {
  const pending = await db
    .select({ proofUrl: payments.proofUrl })
    .from(payments)
    .where(
      and(
        isNotNull(payments.proofUrl),
        isNull(payments.receiptScannedAt),
        ne(payments.status, "rechazado"), // su archivo ya se borró
      ),
    )
    .orderBy(desc(payments.createdAt));
  console.log(`${pending.length} comprobantes sin analizar.`);
  if (!process.argv.includes("--run")) {
    console.log("Agrega --run para analizarlos.");
    return;
  }
  if (!process.env.GOOGLE_VISION_API_KEY) {
    throw new Error("Falta GOOGLE_VISION_API_KEY");
  }

  let done = 0;
  let failed = 0;
  for (const { proofUrl } of pending) {
    if (localScanLimitReached()) {
      console.log("Límite local alcanzado (RECEIPT_SCAN_LIMIT).");
      break;
    }
    if (!proofUrl) continue;
    if (await scanReceipt(proofUrl)) done++;
    else failed++;
  }
  console.log(`Analizados: ${done}. Con error: ${failed}.`);
}

main();
