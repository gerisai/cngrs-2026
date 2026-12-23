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

// Centavos en superíndice ("$3,200⁰⁰"): Vision los pega, p. ej. "$3.20000"
const RAISED_CENTS = /\$\s*(\d{1,3})[.,](\d{3})(\d{2})(?![\d.,])/g;

// Punto (o coma) también en los millares, como en OXXO: "3.200.00"
const DOUBLE_SEPARATOR =
  /(?<![\d.,])(\d{1,3})[.,](\d{3})[.,](\d{2})(?![\d.,])/g;
const MAX_FEE = 50;

/**
 * Con comisión, el total cobrado la incluye y lo depositado es total − comisión.
 * Se busca por aritmética porque el OCR suele separar etiquetas y cifras.
 */
function depositBeforeFee(text: string): number | null {
  if (!/comisi[oó]n/i.test(text)) return null;
  // En centavos, para sumar sin errores de redondeo
  const figures = new Set<number>();
  for (const [, sign, integer, cents] of text.matchAll(NUMBER)) {
    if (!sign && !cents && !integer.includes(",")) continue;
    const value = Number(integer.replaceAll(",", "") + (cents ?? ""));
    figures.add(Math.round(value * 100));
  }
  let deposit: number | null = null;
  for (const total of figures) {
    for (const amount of figures) {
      const fee = total - amount;
      if (fee <= 0 || fee > MAX_FEE * 100 || amount <= fee) continue;
      if (figures.has(fee) && amount > (deposit ?? 0)) deposit = amount;
    }
  }
  return deposit === null ? null : deposit / 100;
}

// Saldo antes → después ("$4,739.56 → $1,539.56"): ninguno es el monto. Dos "$"
// en un renglón cubren el caso en que el OCR pierde la flecha.
const BALANCE_CHANGE = /→|->|\$\s*\d[\d.,]*[^$\n]*\$\s*\d/;

export function extractReceiptAmount(text: string): number | null {
  let best: { score: number; value: number } | null = null;
  let previous = "";

  const normalized = text
    .replace(RAISED_CENTS, "$$$1,$2.$3")
    .replace(DOUBLE_SEPARATOR, "$1,$2.$3");
  const deposit = depositBeforeFee(normalized);
  if (deposit !== null) return deposit;

  for (const line of normalized.split("\n")) {
    if (!NOT_THE_AMOUNT.test(line) && !BALANCE_CHANGE.test(line)) {
      // En muchas apps la etiqueta queda en el renglón anterior al monto
      const labeled =
        AMOUNT_LABEL.test(line) ||
        (AMOUNT_LABEL.test(previous) && !NOT_THE_AMOUNT.test(previous));

      for (const [, sign, integer, cents] of line.matchAll(NUMBER)) {
        const value = Number(integer.replaceAll(",", "") + (cents ?? ""));
        // Sin "$", centavos ni separador de miles sólo vale junto a una
        // etiqueta: si no, folios y referencias pasarían por montos. Con cero
        // inicial es una terminación de cuenta ("****0639"), no un monto.
        const looksLikeMoney = !!sign || !!cents || integer.includes(",");
        if (
          !looksLikeMoney &&
          !(labeled && integer.length <= 5 && !integer.startsWith("0"))
        ) {
          continue;
        }
        if (value <= 0 || value >= 1_000_000) continue;

        // Una cifra con forma de dinero siempre gana a un número suelto, aun
        // etiquetado: la batería o la fecha pueden caer junto a "Monto".
        const score =
          (looksLikeMoney ? 8 : 0) +
          (labeled ? 4 : 0) +
          (sign ? 2 : 0) +
          (cents ? 1 : 0);
        // Empate: gana el primero (el monto suele ir arriba)
        if (!best || score > best.score) best = { score, value };
      }
    }
    if (line.trim()) previous = line;
  }

  return best?.value ?? null;
}
