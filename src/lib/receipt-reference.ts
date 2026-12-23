// Lee la clave de rastreo (SPEI) o el folio de venta (efectivo) del texto OCR
// de un comprobante. Puro, sin dependencias.

// Primero la clave de rastreo: es única en SPEI
const TRACKING_LABEL = /clave\s*(?:de\s*)?rastreo/i;
const SALE_LABEL = /folio\s*(?:de\s*(?:la\s*)?)?venta/i;
// Claves reconocibles por su forma: Spin, o dígitos-letras-dígitos (Santander,
// BanCoppel). Van antes que las etiquetas porque el OCR suele leer en columnas y
// junto a "Clave de rastreo" queda otro dato, como la referencia numérica.
const KNOWN_KEY = /^(SPIN-\d{14}[A-Z0-9]*|\d{8,}[A-Z]{3,}\d{3,})$/i;
// 18 dígitos o más es una CLABE o número de cuenta, no el identificador
const ACCOUNT_NUMBER = /^\d{18,}$/;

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

// Las claves largas suelen partirse en dos renglones. Sin unirlas, dos
// transferencias distintas del mismo banco parecerían duplicadas.
function complete(id: string, rest = "") {
  const wrapped = id.length >= 14 && /^(?=.*\d)[A-Z0-9]{1,12}$/.test(rest);
  return (wrapped ? id + rest : id).replaceAll("-", "").toUpperCase();
}

function findByLabel(lines: string[], label: RegExp) {
  for (let i = 0; i < lines.length; i++) {
    const match = label.exec(lines[i]);
    if (!match) continue;

    // En el mismo renglón o, según el diseño, en alguno de los siguientes
    let id = findId(lines[i].slice(match.index + match[0].length));
    let next = i + 1;
    for (; !id && next <= i + 3 && next < lines.length; next++) {
      if (!ACCOUNT_NUMBER.test(lines[next])) id = findId(lines[next]);
    }
    if (id) return complete(id, lines[next]);
  }
  return null;
}

function findByShape(lines: string[]) {
  for (let i = 0; i < lines.length; i++) {
    const id = lines[i].split(/\s+/).find((word) => KNOWN_KEY.test(word));
    // En columnas, la etiqueta puede quedar entre las dos mitades de la clave
    const rest = TRACKING_LABEL.test(lines[i + 1] ?? "") ? i + 2 : i + 1;
    if (id) return complete(id, lines[rest]);
  }
  return null;
}

export function extractReceiptReference(text: string): string | null {
  const lines = text.split("\n").map((line) => line.trim());
  return (
    findByShape(lines) ??
    findByLabel(lines, TRACKING_LABEL) ??
    findByLabel(lines, SALE_LABEL)
  );
}
