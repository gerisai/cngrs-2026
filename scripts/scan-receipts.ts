// Analiza con Google Vision los comprobantes que aún no se han analizado.
// --missing-id: en su lugar, repite los ya analizados que no tienen clave/folio
// o tienen otro dato en su lugar: un número de cuenta, o en transferencias una
// referencia numérica corta.
// --mismatched: repite los ya analizados cuyo monto leído no coincide o falta.
// --limit=N: analiza como máximo N.
// Cada comprobante es una llamada (de pago) a Vision.
//   npx tsx --env-file=.env --env-file=.env.local scripts/scan-receipts.ts          → sólo cuenta (local)
//   npx tsx --env-file=.env --env-file=.env.local scripts/scan-receipts.ts --run    → analiza (local)
// En local hace máximo 5 llamadas por corrida (RECEIPT_SCAN_LIMIT).
// Sin --env-file=.env.local usa la base y los archivos de .env (producción).
import { and, desc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { localScanLimitReached, scanReceipt } from "@/lib/receipt-scan";
import { totalWithStripeFee } from "@/lib/stripe-fee";

async function main() {
  const missingId = process.argv.includes("--missing-id");
  const mismatched = process.argv.includes("--mismatched");
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.split("=")[1]) : Infinity;
  if (Number.isNaN(limit)) throw new Error("--limit debe ser un número");

  const rows = await db
    .select({
      proofUrl: payments.proofUrl,
      amount: payments.amount,
      detectedAmount: payments.detectedAmount,
    })
    .from(payments)
    .where(
      and(
        isNotNull(payments.proofUrl),
        mismatched
          ? isNotNull(payments.receiptScannedAt)
          : missingId
            ? and(
                isNotNull(payments.receiptScannedAt),
                or(
                  isNull(payments.receiptReference),
                  sql`${payments.receiptReference} ~ '^[0-9]{18,}$'`,
                  and(
                    eq(payments.method, "transferencia"),
                    sql`${payments.receiptReference} ~ '^[0-9]{1,10}$'`,
                  ),
                ),
              )
            : isNull(payments.receiptScannedAt),
        ne(payments.status, "rechazado"), // su archivo ya se borró
      ),
    )
    .orderBy(desc(payments.createdAt));
  const config = await db.query.settings.findFirst();
  // Los que ya coinciden (con o sin comisión) no se vuelven a pagar
  const pending = mismatched
    ? rows.filter(
        (r) =>
          r.detectedAmount !== r.amount &&
          r.detectedAmount !== totalWithStripeFee(r.amount, config),
      )
    : rows;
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
