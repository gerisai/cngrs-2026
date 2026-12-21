import { AlertCircle, CheckCircle2, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type ReceiptPayment = {
  amount: number;
  status: string;
  proofUrl: string | null;
  detectedAmount: number | null;
  receiptScannedAt: Date | string | null;
};

type State = "match" | "mismatch" | "unreadable" | "unscanned";

function receiptState(payment: ReceiptPayment): State | null {
  // Sin comprobante, o rechazado (su archivo ya se borró): sin marcador
  if (!payment.proofUrl || payment.status === "rechazado") return null;
  if (!payment.receiptScannedAt) return "unscanned";
  if (payment.detectedAmount === null) return "unreadable";
  // Se compara al mostrar, así sigue vigente si el admin corrige el monto
  return payment.detectedAmount === payment.amount ? "match" : "mismatch";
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

/** Marcador de un pago. */
export function ReceiptBadge({ payment }: { payment: ReceiptPayment }) {
  const state = receiptState(payment);
  if (!state) return null;
  const label = {
    match: "Monto coincide",
    mismatch: `No coincide: comprobante $${payment.detectedAmount?.toLocaleString("es-MX")}`,
    unreadable: "Monto no detectado",
    unscanned: "Sin analizar",
  }[state];
  return <Badge state={state} label={label} />;
}

/** Resumen de todos los comprobantes de un asistente: gana el peor caso. */
export function ReceiptSummaryBadge({
  payments,
}: {
  payments: ReceiptPayment[];
}) {
  const states = payments.map(receiptState);
  const worst = (
    ["mismatch", "unreadable", "unscanned", "match"] as const
  ).find((state) => states.includes(state));
  if (!worst) return <span className="text-gray-300">—</span>;
  const label = {
    match: "Monto coincide",
    mismatch: "Monto no coincide",
    unreadable: "Monto no detectado",
    unscanned: "Sin analizar",
  }[worst];
  return <Badge state={worst} label={label} />;
}
