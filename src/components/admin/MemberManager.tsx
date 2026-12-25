"use client";

import { UserMinus, UserPlus } from "lucide-react";
import * as React from "react";
import { useCanWrite, WriteOnly } from "@/components/admin/CanWrite";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

// Lista de integrantes y buscador para agregar, mover o quitar asistentes.
// Lo comparten las pantallas de habitaciones y de equipos.
export interface Member {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  age: number;
  gender: "M" | "F" | "Otro";
  locality: string;
  registrationStatus: string;
  role?: "admin" | "user" | "superadmin" | "seguridad" | "ponente";
}

const MAX_RESULTS = 20;

const ROLE_LABELS: Partial<Record<NonNullable<Member["role"]>, string>> = {
  seguridad: "Seguridad",
  ponente: "Ponente",
};

const searchKey = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

// Del staff no se guardan edad, localidad ni pagos
const describe = (a: Member) => {
  const gender =
    a.gender === "M" ? "Hombre" : a.gender === "F" ? "Mujer" : "Otro";
  return (
    a.role && a.role !== "user"
      ? [ROLE_LABELS[a.role] ?? "Staff", gender]
      : [`${a.age} años`, gender, a.locality, `Pago ${a.registrationStatus}`]
  ).join(" • ");
};

export function MemberManager<T extends Member>({
  attendees,
  isMember,
  currentGroup,
  membersTitle,
  fullMessage,
  canAdd = () => true,
  detail,
  memberAction,
  featured,
  disabled,
  onAdd,
  onRemove,
}: {
  attendees: T[];
  isMember: (attendee: T) => boolean;
  /** Nombre del grupo en el que ya está, si está en alguno. */
  currentGroup: (attendee: T) => string | undefined;
  membersTitle: string;
  /** Si viene, no se puede agregar a nadie más. */
  fullMessage?: string;
  /** Quienes no cumplan no se ofrecen para agregar. */
  canAdd?: (attendee: T) => boolean;
  /** Aviso extra bajo cada persona. */
  detail?: (attendee: T) => string | undefined;
  /** Botón adicional para cada integrante. */
  memberAction?: (attendee: T) => React.ReactNode;
  /** Integrantes que se muestran aparte, antes que los demás. */
  featured?: {
    title: string;
    emptyMessage: string;
    includes: (attendee: T) => boolean;
  };
  disabled: boolean;
  onAdd: (userId: string) => void;
  onRemove: (userId: string) => void;
}) {
  const [search, setSearch] = React.useState("");
  const canWrite = useCanWrite();

  const members = attendees.filter(isMember);

  // Primero quienes no tienen grupo
  const term = searchKey(search.trim());
  const candidates = attendees
    .filter(
      (a) =>
        !isMember(a) &&
        canAdd(a) &&
        searchKey(
          `${a.firstName} ${a.lastName} ${a.phone} ${a.locality}`,
        ).includes(term),
    )
    .sort((a, b) => Number(!!currentGroup(a)) - Number(!!currentGroup(b)));

  const highlighted = featured ? members.filter(featured.includes) : [];
  const others = members.filter((a) => !highlighted.includes(a));

  const memberRow = (a: T) => (
    <MemberRow key={a.id} attendee={a} note={detail?.(a)}>
      {canWrite && (
        <>
          {memberAction?.(a)}
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onRemove(a.id)}
          >
            <UserMinus size={14} className="mr-1" /> Quitar
          </Button>
        </>
      )}
    </MemberRow>
  );

  return (
    <>
      {featured && (
        <div className="space-y-3">
          <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em]">
            {featured.title}
          </h4>
          {highlighted.length === 0 && (
            <p className="text-xs font-bold text-gray-400">
              {featured.emptyMessage}
            </p>
          )}
          {highlighted.map(memberRow)}
        </div>
      )}

      <div className="space-y-3">
        <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em]">
          {membersTitle}
        </h4>
        {members.length === 0 && (
          <p className="text-xs font-bold text-gray-400">
            Nadie asignado todavía.
          </p>
        )}
        {others.map(memberRow)}
      </div>

      <WriteOnly>
        <div className="space-y-3">
          <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em]">
            Agregar asistente
          </h4>
          {fullMessage ? (
            <p className="text-xs font-bold text-amber-600">{fullMessage}</p>
          ) : (
            <>
              <Input
                aria-label="Buscar asistente"
                placeholder="Buscar por nombre, teléfono o localidad..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {candidates.slice(0, MAX_RESULTS).map((a) => {
                const group = currentGroup(a);
                return (
                  <MemberRow
                    key={a.id}
                    attendee={a}
                    note={[group && `Está en ${group}`, detail?.(a)]
                      .filter(Boolean)
                      .join(" • ")}
                  >
                    <Button
                      variant={group ? "outline" : "primary"}
                      size="sm"
                      disabled={disabled}
                      onClick={() => onAdd(a.id)}
                    >
                      <UserPlus size={14} className="mr-1" />
                      {group ? "Mover" : "Asignar"}
                    </Button>
                  </MemberRow>
                );
              })}
              <p className="text-[10px] font-bold text-gray-400">
                {candidates.length === 0
                  ? "No hay resultados."
                  : candidates.length > MAX_RESULTS &&
                    `Mostrando ${MAX_RESULTS} de ${candidates.length}. Busca para ver a los demás.`}
              </p>
            </>
          )}
        </div>
      </WriteOnly>
    </>
  );
}

function MemberRow({
  attendee,
  note,
  children,
}: {
  attendee: Member;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border border-gray-100 rounded-2xl p-3">
      <div className="min-w-0">
        <p className="text-xs font-bold text-secondary uppercase truncate">
          {attendee.firstName} {attendee.lastName}
        </p>
        <p className="text-[10px] font-medium text-gray-400">
          {describe(attendee)}
        </p>
        {note && <p className="text-[10px] font-bold text-amber-600">{note}</p>}
      </div>
      <div className="shrink-0 flex flex-col gap-1">{children}</div>
    </div>
  );
}
