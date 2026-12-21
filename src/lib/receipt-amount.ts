// Elige el monto de la operación dentro del texto OCR de un comprobante
// (SPEI, depósito OXXO, ticket). Puro, sin dependencias.

// 1,500.00 | 1500.00 | 1,500 — con "$" opcional
const NUMBER =
  /(\$\s*)?(?<![\d.,/:-])(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?(?![\d/:-]|[.,]\d)/g;
const AMOUNT_LABEL =
  /\b(monto|importe|total|cantidad|transferiste|enviaste|depositaste|dep[oó]sito|abono|pago)\b/i;
// Renglones con cifras que no son lo que se pagó
const NOT_THE_AMOUNT =
  /(saldo|comisi[oó]n|\biva\b|cambio|disponible|l[ií]mite)/i;

export function extractReceiptAmount(text: string): number | null {
  let best: { score: number; value: number } | null = null;
  let previous = "";

  for (const line of text.split("\n")) {
    if (!NOT_THE_AMOUNT.test(line)) {
      // En muchas apps la etiqueta queda en el renglón anterior al monto
      const labeled =
        AMOUNT_LABEL.test(line) ||
        (AMOUNT_LABEL.test(previous) && !NOT_THE_AMOUNT.test(previous));

      for (const [, sign, integer, cents] of line.matchAll(NUMBER)) {
        const value = Number(integer.replaceAll(",", "") + (cents ?? ""));
        // Sin "$", centavos ni separador de miles sólo vale junto a una
        // etiqueta: si no, folios y referencias pasarían por montos.
        const looksLikeMoney = !!sign || !!cents || integer.includes(",");
        if (!looksLikeMoney && !(labeled && integer.length <= 5)) continue;
        if (value <= 0 || value >= 1_000_000) continue;

        const score = (labeled ? 4 : 0) + (sign ? 2 : 0) + (cents ? 1 : 0);
        // Empate: gana el primero (el monto suele ir arriba)
        if (!best || score > best.score) best = { score, value };
      }
    }
    if (line.trim()) previous = line;
  }

  return best?.value ?? null;
}
