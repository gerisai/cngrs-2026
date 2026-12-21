// Lee la clave de rastreo (SPEI) o el folio de venta (efectivo) del texto OCR
// de un comprobante. Puro, sin dependencias.

// Primero la clave de rastreo: es única en SPEI
const LABELS = [
  /clave\s*(?:de\s*)?rastreo/i,
  /folio\s*(?:de\s*(?:la\s*)?)?venta/i,
];

// Primer dato del renglón con pinta de identificador: al menos 6 caracteres
// (4 de ellos dígitos). Fechas, horas y montos no pasan.
function findId(line: string) {
  return line
    .split(/\s+/)
    .map((word) => word.replace(/^[:#.]+|[.,;]+$/g, ""))
    .find(
      (word) =>
        /^[A-Z0-9-]{6,40}$/i.test(word) &&
        (word.match(/\d/g)?.length ?? 0) >= 4,
    );
}

export function extractReceiptReference(text: string): string | null {
  const lines = text.split("\n").map((line) => line.trim());

  for (const label of LABELS) {
    for (let i = 0; i < lines.length; i++) {
      const match = label.exec(lines[i]);
      if (!match) continue;

      // En el mismo renglón o, según el diseño, en alguno de los siguientes
      let id = findId(lines[i].slice(match.index + match[0].length));
      let next = i + 1;
      for (; !id && next <= i + 3 && next < lines.length; next++) {
        // 18 dígitos es una CLABE, no el identificador
        if (!/^\d{18}$/.test(lines[next])) id = findId(lines[next]);
      }
      if (!id) continue;

      // Las claves largas suelen partirse en dos renglones. Sin unirlas, dos
      // transferencias distintas del mismo banco parecerían duplicadas.
      const rest = lines[next] ?? "";
      if (id.length >= 14 && /^(?=.*\d)[A-Z0-9]{1,12}$/.test(rest)) id += rest;

      return id.replaceAll("-", "").toUpperCase();
    }
  }
  return null;
}
