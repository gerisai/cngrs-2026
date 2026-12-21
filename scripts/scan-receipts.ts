// Analiza con Google Vision los comprobantes que aún no se han analizado.
// --missing-id: en su lugar, repite los ya analizados que no tienen clave/folio.
// --limit=N: analiza como máximo N.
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
  const missingId = process.argv.includes("--missing-id");
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.split("=")[1]) : Infinity;
  if (Number.isNaN(limit)) throw new Error("--limit debe ser un número");

  const pending = await db
    .select({ proofUrl: payments.proofUrl })
    .from(payments)
    .where(
      and(
        isNotNull(payments.proofUrl),
        missingId
          ? and(
              isNotNull(payments.receiptScannedAt),
              isNull(payments.receiptReference),
            )
          : isNull(payments.receiptScannedAt),
        ne(payments.status, "rechazado"), // su archivo ya se borró
      ),
    )
    .orderBy(desc(payments.createdAt));
  console.log(`${pending.length} comprobantes por analizar.`);
  if (!process.argv.includes("--run")) {
    console.log("Agrega --run para analizarlos.");
    return;
  }
  if (!process.env.GOOGLE_VISION_API_KEY) {
    throw new Error("Falta GOOGLE_VISION_API_KEY");
  }

  let done = 0;
  let failed = 0;
  for (const { proofUrl } of pending.slice(0, limit)) {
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
