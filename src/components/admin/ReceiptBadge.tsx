import { AlertCircle, CheckCircle2, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type ReceiptPayment = {
  amount: number;
  status: string;
  proofUrl: string | null;
  detectedAmount: number | null;
  receiptScannedAt: Date | string | null;
  receiptReference: string | null;
  duplicateOf?: string[];
  amountWithFee?: number;
};

type State = "match" | "mismatch" | "unreadable" | "unscanned";

function receiptState(payment: ReceiptPayment): State | null {
  // Sin comprobante, o rechazado (su archivo ya se borró): sin marcador
  if (!payment.proofUrl || payment.status === "rechazado") return null;
  if (!payment.receiptScannedAt) return "unscanned";
  if (payment.detectedAmount === null) return "unreadable";
  // Se compara al mostrar, así sigue vigente si el admin corrige el monto
  // También vale el total con comisión: hay comprobantes por $107 de un pago de $100
  return payment.detectedAmount === payment.amount ||
    payment.detectedAmount === payment.amountWithFee
    ? "match"
    : "mismatch";
}

const STYLES = {
  match: { color: "bg-green-50 text-green-600", Icon: CheckCircle2 },
  mismatch: { color: "bg-red-50 text-red-600", Icon: AlertCircle },
  unreadable: { color: "bg-amber-50 text-amber-600", Icon: HelpCircle },
  unscanned: { color: "bg-gray-100 text-gray-400", Icon: HelpCircle },
};

function Badge({ state, label }: { state: State; label: string }) {
  const { color, Icon } = STYLES[state];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-[9px] font-black uppercase tracking-widest",
        color,
      )}
    >
      <Icon size={12} /> {label}
    </span>
  );
}

function duplicates(payment: ReceiptPayment) {
  return payment.status === "rechazado" ? [] : (payment.duplicateOf ?? []);
}

/** Marcadores de un pago: monto, duplicado e identificador leído. */
export function ReceiptBadge({ payment }: { payment: ReceiptPayment }) {
  const state = receiptState(payment);
  if (!state) return null;
  const label = {
    match:
      payment.detectedAmount === payment.amount
        ? "Monto coincide"
        : `Coincide con comisión: $${payment.detectedAmount?.toLocaleString("es-MX")}`,
    mismatch: `No coincide: comprobante $${payment.detectedAmount?.toLocaleString("es-MX")}`,
    unreadable: "Monto no detectado",
    unscanned: "Sin analizar",
  }[state];
  const others = duplicates(payment);
  return (
    <span className="flex flex-col items-start gap-1">
      <Badge state={state} label={label} />
      {others.length > 0 && (
        <Badge
          state="mismatch"
          label={`Posible duplicado: ${[...new Set(others)].join(", ")}`}
        />
      )}
      {payment.receiptScannedAt && (
        <span className="break-all text-[9px] font-bold text-gray-400">
          {payment.receiptReference
            ? `Clave/folio: ${payment.receiptReference}`
            : "Sin clave/folio detectado"}
        </span>
      )}
    </span>
  );
}

/** Resumen de todos los comprobantes de un asistente: gana el peor caso. */
function receiptSummary(payments: ReceiptPayment[]) {
  const states = payments.map(receiptState);
  const worst = (
    ["mismatch", "unreadable", "unscanned", "match"] as const
  ).find((state) => states.includes(state));
  return {
    worst,
    duplicated: payments.some((p) => duplicates(p).length > 0),
  };
}

export const RECEIPT_FILTERS = [
  { value: "match", label: "Monto coincide" },
  { value: "mismatch", label: "Monto no coincide" },
  { value: "unreadable", label: "Monto no detectado" },
  { value: "unscanned", label: "Sin analizar" },
  { value: "duplicate", label: "Posible duplicado" },
  { value: "none", label: "Sin comprobante" },
];

/** Mismo criterio que el marcador de la lista. */
export function matchesReceiptFilter(
  payments: ReceiptPayment[],
  filter: string,
) {
  if (!filter) return true;
  const { worst, duplicated } = receiptSummary(payments);
  if (filter === "duplicate") return duplicated;
  return (worst ?? "none") === filter;
}

export function ReceiptSummaryBadge({
  payments,
}: {
  payments: ReceiptPayment[];
}) {
  const { worst, duplicated } = receiptSummary(payments);
  if (!worst) return <span className="text-gray-300">—</span>;
  const label = {
    match: "Monto coincide",
    mismatch: "Monto no coincide",
    unreadable: "Monto no detectado",
    unscanned: "Sin analizar",
  }[worst];
  return (
    <span className="flex flex-col items-start gap-1">
      <Badge state={worst} label={label} />
      {duplicated && <Badge state="mismatch" label="Posible duplicado" />}
    </span>
  );
}
