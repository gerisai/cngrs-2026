import { and, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";
import { totalWithStripeFee } from "@/lib/stripe-fee";

// Por cada pago cuyo identificador se repite, a quién pertenecen los otros.
// Los rechazados no cuentan: volver a subir ese comprobante es válido.
async function findDuplicates() {
  const rows = await db.query.payments.findMany({
    where: and(
      isNotNull(payments.receiptReference),
      ne(payments.status, "rechazado"),
    ),
    columns: { id: true, receiptReference: true },
    with: { user: { columns: { firstName: true, lastName: true } } },
  });

  const groups = Map.groupBy(rows, (row) => row.receiptReference);
  const duplicates = new Map<number, string[]>();
  for (const group of groups.values()) {
    for (const row of group) {
      const others = group
        .filter((other) => other.id !== row.id)
        .map((other) => `${other.user.firstName} ${other.user.lastName}`);
      if (others.length) duplicates.set(row.id, others);
    }
  }
  return duplicates;
}

/**
 * Agrega a cada pago los datos de sus marcadores: `duplicateOf` (vacío si su
 * identificador es único) y `amountWithFee` (el monto con comisión de Stripe).
 */
export async function receiptMarker() {
  const [duplicates, config] = await Promise.all([
    findDuplicates(),
    db.query.settings.findFirst(),
  ]);
  return <T extends { id: number; amount: number }>(payment: T) => ({
    ...payment,
    amountWithFee: totalWithStripeFee(payment.amount, config),
    duplicateOf: duplicates.get(payment.id) ?? [],
  });
}
