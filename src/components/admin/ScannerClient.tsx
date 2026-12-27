"use client";

import {
  CircleAlert,
  CircleCheck,
  CircleX,
  ScanLine,
  Search,
} from "lucide-react";
import type QrScanner from "qr-scanner";
import * as React from "react";
import {
  checkInAttendee,
  type ScanResult,
  scanAttendee,
} from "@/app/actions/scanner";
import { ManualCheckIn } from "@/components/admin/ManualCheckIn";
import { Button } from "@/components/ui/Button";
import { TeamBadge } from "@/components/ui/TeamBadge";
import { TEAM_NAMES } from "@/lib/teams";

type View =
  | { kind: "scanning" }
  | { kind: "checking" }
  | { kind: "manual" }
  | { kind: "error"; message: string }
  | ({ kind: "result" } & ScanResult);

export function ScannerClient() {
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const scannerRef = React.useRef<QrScanner | null>(null);
  const busyRef = React.useRef(false);
  const [view, setView] = React.useState<View>({ kind: "scanning" });

  const register = React.useCallback(
    async (check: () => Promise<ScanResult>) => {
      setView({ kind: "checking" });
      try {
        setView({ kind: "result", ...(await check()) });
      } catch {
        setView({
          kind: "error",
          message: "No se pudo validar el acceso. Revisa la conexión.",
        });
      }
    },
    [],
  );

  const onCode = React.useCallback(
    async (code: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      scannerRef.current?.pause();
      await register(() => scanAttendee(code));
    },
    [register],
  );

  // Mientras se busca a mano la cámara no debe leer códigos
  const openManual = () => {
    busyRef.current = true;
    scannerRef.current?.pause();
    setView({ kind: "manual" });
  };

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const { default: Scanner } = await import("qr-scanner");
      if (cancelled || !videoRef.current) return;
      const scanner = new Scanner(videoRef.current, (r) => onCode(r.data), {
        preferredCamera: "environment",
        highlightScanRegion: true,
        maxScansPerSecond: 5,
      });
      scannerRef.current = scanner;
      try {
        await scanner.start();
      } catch {
        setView({
          kind: "error",
          message:
            "No hay acceso a la cámara. Permite la cámara en el navegador y recarga.",
        });
      }
    })();
    return () => {
      cancelled = true;
      scannerRef.current?.destroy();
    };
  }, [onCode]);

  const next = async () => {
    setView({ kind: "scanning" });
    busyRef.current = false;
    try {
      await scannerRef.current?.start();
    } catch {
      setView({
        kind: "error",
        message:
          "No hay acceso a la cámara. Permite la cámara en el navegador y recarga.",
      });
    }
  };

  const showCamera = view.kind === "scanning" || view.kind === "checking";

  return (
    <div className="max-w-md mx-auto p-4 md:p-8">
      <h1 className="text-2xl font-black uppercase tracking-tighter text-secondary mb-4 flex items-center gap-2">
        <ScanLine className="text-primary" /> Escáner{" "}
        <span className="text-primary">QR</span>
      </h1>

      <div className={showCamera ? "relative" : "hidden"}>
        <video
          ref={videoRef}
          className="w-full aspect-square object-cover rounded-[2rem] bg-black"
          muted
          playsInline
        />
        {view.kind === "checking" && (
          <div className="absolute inset-0 rounded-[2rem] bg-black/60 flex items-center justify-center text-white font-black uppercase tracking-widest text-sm">
            Validando…
          </div>
        )}
        <p className="text-center text-xs font-bold uppercase tracking-widest text-gray-400 mt-4">
          Apunta la cámara al código QR del asistente
        </p>
      </div>

      {view.kind === "manual" && (
        <ManualCheckIn onSelect={(id) => register(() => checkInAttendee(id))} />
      )}

      {view.kind === "error" && (
        <ResultCard tone="error" icon={<CircleX size={48} />} title="Error">
          <p className="text-gray-600">{view.message}</p>
        </ResultCard>
      )}

      {view.kind === "result" && view.status === "ok" && (
        <ResultCard
          tone="ok"
          icon={<CircleCheck size={48} />}
          title="Acceso registrado"
        >
          {view.photoUrl ? (
            <img
              src={view.photoUrl}
              alt={view.name}
              className="w-56 h-56 mx-auto rounded-[2rem] object-cover border-4 border-white shadow-lg"
            />
          ) : (
            <div className="w-56 h-56 mx-auto rounded-[2rem] bg-gray-100 flex items-center justify-center text-gray-400 text-xs font-black uppercase">
              Sin foto
            </div>
          )}
          <p className="text-2xl font-black text-secondary mt-4">{view.name}</p>
          <p className="text-lg font-bold text-gray-500">{view.locality}</p>
          <Assignment {...view} />
        </ResultCard>
      )}

      {view.kind === "result" && view.status === "duplicate" && (
        <ResultCard
          tone="warn"
          icon={<CircleAlert size={48} />}
          title="Ya había hecho check-in"
        >
          <p className="text-lg font-bold text-secondary">{view.name}</p>
          <p className="text-gray-500">
            Registrado el{" "}
            {new Date(view.checkedInAt).toLocaleString("es-MX", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </p>
          <Assignment {...view} />
        </ResultCard>
      )}

      {view.kind === "result" && view.status === "unpaid" && (
        <ResultCard
          tone="error"
          icon={<CircleX size={48} />}
          title="Pago incompleto"
        >
          <p className="text-lg font-bold text-secondary">{view.name}</p>
          <p className="text-gray-600">
            Estatus de pago: {view.paymentStatus}. No se registró el acceso.
          </p>
        </ResultCard>
      )}

      {view.kind === "result" && view.status === "not_found" && (
        <ResultCard
          tone="error"
          icon={<CircleX size={48} />}
          title="Este código no existe"
        >
          <p className="text-gray-600">
            No corresponde a ningún asistente registrado.
          </p>
        </ResultCard>
      )}

      {(view.kind === "scanning" || view.kind === "error") && (
        <Button
          variant="outline"
          className="w-full mt-4 font-black uppercase tracking-widest"
          onClick={openManual}
        >
          <Search size={16} className="mr-2" /> Registrar sin QR
        </Button>
      )}

      {!showCamera && (
        <Button
          variant="primary"
          className="w-full mt-6 font-black uppercase tracking-widest"
          onClick={next}
        >
          {view.kind === "manual" ? "Volver al escáner" : "Escanear siguiente"}
        </Button>
      )}
    </div>
  );
}

function Assignment({
  room,
  team,
  isTeamMonitor,
}: Pick<
  Extract<ScanResult, { status: "ok" }>,
  "room" | "team" | "isTeamMonitor"
>) {
  const label =
    "text-[10px] font-black uppercase tracking-widest text-gray-400";
  return (
    <dl className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-white p-4">
      <div>
        <dt className={label}>Habitación</dt>
        <dd className="mt-1 text-xl font-black text-secondary">
          {room ?? "Sin asignar"}
        </dd>
      </div>
      <div>
        <dt className={label}>Equipo</dt>
        <dd className="mt-1 flex flex-col items-center gap-1 text-xl font-black text-secondary">
          {team ? (
            <>
              <TeamBadge team={team} className="h-16 w-16" />
              {TEAM_NAMES[team]}
              {isTeamMonitor && <span className={label}>Monitor</span>}
            </>
          ) : (
            "Sin asignar"
          )}
        </dd>
      </div>
    </dl>
  );
}

const tones = {
  ok: "bg-green-50 border-green-500 text-green-600",
  warn: "bg-amber-50 border-amber-500 text-amber-600",
  error: "bg-red-50 border-red-500 text-red-600",
};

function ResultCard({
  tone,
  icon,
  title,
  children,
}: {
  tone: keyof typeof tones;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-[2rem] border-4 p-6 text-center ${tones[tone]}`}>
      <div className="flex justify-center mb-2">{icon}</div>
      <h2 className="text-xl font-black uppercase tracking-tight mb-4">
        {title}
      </h2>
      {children}
    </div>
  );
}
