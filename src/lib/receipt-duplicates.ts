import { and, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { payments } from "@/db/schema";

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

/** Agrega `duplicateOf` a cada pago (vacío si su identificador es único). */
export async function duplicateMarker() {
  const duplicates = await findDuplicates();
  return <T extends { id: number }>(payment: T) => ({
    ...payment,
    duplicateOf: duplicates.get(payment.id) ?? [],
  });
}
