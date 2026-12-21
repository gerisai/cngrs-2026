import { eq } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { extractReceiptAmount } from "@/lib/receipt-amount";
import { extractReceiptReference } from "@/lib/receipt-reference";
import { readFile } from "@/lib/storage";

// En local (R2_ENDPOINT sólo existe ahí) se limitan las llamadas de pago a
// Vision por proceso: RECEIPT_SCAN_LIMIT, 5 por defecto, 0 las apaga.
let localCalls = 0;
export function localScanLimitReached() {
  if (!process.env.R2_ENDPOINT) return false;
  // Negado para que un valor no numérico bloquee en vez de quitar el límite
  return !(localCalls < Number(process.env.RECEIPT_SCAN_LIMIT || 5));
}

async function readText(image: Buffer): Promise<string> {
  const response = await fetch(
    "https://vision.googleapis.com/v1/images:annotate",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_VISION_API_KEY ?? "",
      },
      body: JSON.stringify({
        requests: [
          {
            image: { content: image.toString("base64") },
            features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
          },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  const json = await response.json();
  const error = json.error ?? json.responses?.[0]?.error;
  if (!response.ok || error) {
    throw new Error(`Vision ${response.status}: ${error?.message ?? ""}`);
  }
  return json.responses?.[0]?.fullTextAnnotation?.text ?? "";
}

// Lee el monto y el identificador del comprobante ya guardado y los anota. Nunca lanza:
// un fallo de OCR no debe afectar la subida; el pago queda "sin analizar" y
// scripts/scan-receipts.ts lo reintenta.
export async function scanReceipt(proofUrl: string): Promise<boolean> {
  if (!process.env.GOOGLE_VISION_API_KEY) return false;
  try {
    const image = await readFile(proofUrl);
    if (localScanLimitReached()) {
      console.warn(
        `Límite local de Vision alcanzado; sin analizar: ${proofUrl}`,
      );
      return false;
    }
    localCalls++;
    const text = await readText(image);
    await db
      .update(payments)
      .set({
        detectedAmount: extractReceiptAmount(text),
        receiptReference: extractReceiptReference(text),
        receiptScannedAt: new Date(),
      })
      .where(eq(payments.proofUrl, proofUrl));
    return true;
  } catch (error) {
    console.error(`Error al analizar comprobante ${proofUrl}:`, error);
    return false;
  }
}
