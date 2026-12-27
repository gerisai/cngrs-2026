"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import {
  assignRoom,
  type getRoomsBoard,
  setRoomCapacity,
  setRoomRestriction,
} from "@/app/actions/rooms";
import { CanWriteProvider, WriteOnly } from "@/components/admin/CanWrite";
import { MemberManager } from "@/components/admin/MemberManager";
import { RoommateRequests } from "@/components/admin/RoommateRequests";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  fitsRoom,
  isMixedRoom,
  ROOM_RESTRICTION_LABELS,
  ROOM_TYPE_LABELS,
  type RoomRestriction,
} from "@/lib/rooms";
import { cn } from "@/lib/utils";

type Board = Awaited<ReturnType<typeof getRoomsBoard>>;
type Attendee = Board["attendees"][number];

export function AdminRoomsClient({ canAssign, rooms, attendees }: Board) {
  const router = useRouter();
  const [typeFilter, setTypeFilter] = React.useState("");
  const [availability, setAvailability] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [error, setError] = React.useState("");
  const [isSaving, startSaving] = React.useTransition();

  const occupants = new Map<number, Attendee[]>();
  for (const a of attendees) {
    if (a.roomId === null) continue;
    occupants.set(a.roomId, [...(occupants.get(a.roomId) ?? []), a]);
  }
  const countIn = (roomId: number) => occupants.get(roomId)?.length ?? 0;

  const assigned = attendees.filter((a) => a.roomId !== null).length;
  // Solo asistentes con pago completado: el staff y quien no ha liquidado no
  // cuentan como pendientes de habitación
  const unassigned = attendees.filter(
    (a) =>
      a.roomId === null &&
      a.role === "user" &&
      a.registrationStatus === "completado",
  ).length;
  const totalCapacity = rooms.reduce((sum, r) => sum + r.capacity, 0);

  const visibleRooms = rooms.filter((r) => {
    const isFull = countIn(r.id) >= r.capacity;
    return (
      (!typeFilter || r.type === typeFilter) &&
      (!availability || (availability === "full") === isFull)
    );
  });

  // Una sección por tipo; los lugares cuentan aunque el filtro oculte
  // habitaciones
  const sections = Object.entries(ROOM_TYPE_LABELS)
    .map(([type, label]) => {
      const all = rooms.filter((r) => r.type === type);
      return {
        type,
        label,
        visible: visibleRooms.filter((r) => r.type === type),
        taken: all.reduce((sum, r) => sum + countIn(r.id), 0),
        capacity: all.reduce((sum, r) => sum + r.capacity, 0),
      };
    })
    .filter((section) => section.visible.length > 0);

  const selected = rooms.find((r) => r.id === selectedId) ?? null;
  const selectedOccupants = selected ? (occupants.get(selected.id) ?? []) : [];
  const isFull = !!selected && selectedOccupants.length >= selected.capacity;

  // La reserva de la habitación o, sin ella, el sexo de quienes ya están
  const genderOf = (room: Board["rooms"][number]) =>
    room.restriction ??
    occupants.get(room.id)?.find((a) => a.gender !== "Otro")?.gender;

  // El asistente y quienes pidieron quedarse con él
  const partyOf = (a: Attendee) =>
    a.roomGroupId
      ? attendees.filter((o) => o.roomGroupId === a.roomGroupId)
      : [a];

  const openRoom = (id: number | null) => {
    setSelectedId(id);
    setError("");
  };

  const save = (userId: string, roomId: number | null) => {
    setError("");
    startSaving(async () => {
      const result = await assignRoom(userId, roomId);
      if (!result.success) setError(result.error);
      router.refresh();
    });
  };

  const resize = (roomId: number, capacity: number) => {
    setError("");
    startSaving(async () => {
      const result = await setRoomCapacity(roomId, capacity);
      if (!result.success) setError(result.error);
      router.refresh();
    });
  };

  const restrict = (roomId: number, restriction: RoomRestriction | null) => {
    setError("");
    startSaving(async () => {
      const result = await setRoomRestriction(roomId, restriction);
      if (!result.success) setError(result.error);
      router.refresh();
    });
  };

  return (
    <CanWriteProvider value={canAssign}>
      <div className="p-4 sm:p-8 space-y-8">
        <header>
          <p className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-1">
            Hospedaje
          </p>
          <h1 className="text-3xl md:text-4xl font-black text-secondary uppercase tracking-tighter">
            Asignación de <span className="text-primary">Habitaciones</span>
          </h1>
        </header>

        <RoommateRequests
          canAssign={canAssign}
          rooms={rooms}
          attendees={attendees}
        />

        <DashboardCard>
          <div className="mb-8 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Select
                aria-label="Filtrar por tipo"
                options={[
                  { value: "", label: "Todos los tipos" },
                  // Solo los tipos que tienen alguna habitación
                  ...Object.entries(ROOM_TYPE_LABELS)
                    .filter(([value]) => rooms.some((r) => r.type === value))
                    .map(([value, label]) => ({ value, label })),
                ]}
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              />
              <Select
                aria-label="Filtrar por disponibilidad"
                options={[
                  { value: "", label: "Todas" },
                  { value: "open", label: "Con lugar" },
                  { value: "full", label: "Llenas" },
                ]}
                value={availability}
                onChange={(e) => setAvailability(e.target.value)}
              />
            </div>
            <p aria-live="polite" className="text-sm font-bold text-gray-500">
              <span className="text-secondary">{assigned}</span> asignados •{" "}
              <span className="text-secondary">{unassigned}</span> sin
              habitación •{" "}
              <span className="text-secondary">{totalCapacity - assigned}</span>{" "}
              de {totalCapacity} lugares libres
            </p>
          </div>

          <div className="space-y-10">
            {sections.map((section) => (
              <section key={section.type}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-gray-100 pb-2 mb-4">
                  <h2 className="text-xs font-black text-secondary uppercase tracking-widest">
                    {section.label}
                  </h2>
                  <p className="text-xs font-bold text-gray-500">
                    {section.taken} / {section.capacity} lugares ocupados
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {section.visible.map((room) => {
                    const count = countIn(room.id);
                    const gender = genderOf(room);
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => openRoom(room.id)}
                        className="text-left border border-gray-100 rounded-2xl p-5 hover:border-primary/40 hover:shadow-lg transition-all cursor-pointer"
                      >
                        <p className="text-sm font-black text-secondary uppercase">
                          {room.name}
                        </p>
                        <div className="h-2 bg-gray-100 rounded-full overflow-hidden mt-4">
                          <div
                            className={cn(
                              "h-full",
                              count >= room.capacity
                                ? "bg-amber-500"
                                : "bg-primary",
                            )}
                            style={{
                              width: `${Math.min(100, (count / room.capacity) * 100)}%`,
                            }}
                          />
                        </div>
                        <p className="text-xs font-bold text-gray-500 mt-2">
                          {count} / {room.capacity} lugares
                          {isMixedRoom(room.type)
                            ? " • Mixta"
                            : (gender === "M" || gender === "F") &&
                              ` • ${ROOM_RESTRICTION_LABELS[gender]}`}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          {visibleRooms.length === 0 && (
            <p className="text-sm font-bold text-gray-400 text-center py-8">
              No hay habitaciones con esos filtros.
            </p>
          )}
        </DashboardCard>

        <Drawer
          isOpen={!!selected}
          onClose={() => openRoom(null)}
          title={selected?.name}
        >
          {selected && (
            <div className="space-y-8">
              <p className="text-sm font-bold text-gray-500">
                {ROOM_TYPE_LABELS[selected.type]} •{" "}
                <span className="text-secondary">
                  {selectedOccupants.length} / {selected.capacity}
                </span>{" "}
                lugares ocupados
              </p>

              {error && (
                <p
                  role="alert"
                  className="p-3 bg-red-50 border border-red-100 text-red-600 text-xs font-bold rounded-xl"
                >
                  {error}
                </p>
              )}

              <WriteOnly>
                <CapacityField
                  key={`${selected.id}-${selected.capacity}`}
                  capacity={selected.capacity}
                  disabled={isSaving}
                  onSave={(capacity) => resize(selected.id, capacity)}
                />
              </WriteOnly>

              {isMixedRoom(selected.type) ? (
                <p className="text-xs font-bold text-gray-500">
                  Habitación mixta: admite hombres y mujeres.
                </p>
              ) : (
                <Select
                  label="Restricción"
                  options={[
                    { value: "", label: "Según sus ocupantes" },
                    ...Object.entries(ROOM_RESTRICTION_LABELS).map(
                      ([value, label]) => ({ value, label }),
                    ),
                  ]}
                  value={selected.restriction ?? ""}
                  disabled={isSaving || !canAssign}
                  onChange={(e) =>
                    restrict(
                      selected.id,
                      (e.target.value || null) as RoomRestriction | null,
                    )
                  }
                />
              )}

              <MemberManager
                key={selected.id}
                attendees={attendees}
                isMember={(a) => a.roomId === selected.id}
                currentGroup={(a) => rooms.find((r) => r.id === a.roomId)?.name}
                membersTitle="Ocupantes"
                fullMessage={
                  isFull
                    ? "Habitación llena. Quita a alguien para agregar a otra persona."
                    : undefined
                }
                canAdd={(a) => {
                  const genders = selectedOccupants.map((o) => o.gender);
                  return partyOf(a).every((m) =>
                    fitsRoom(m.gender, selected, genders),
                  );
                }}
                detail={(a) => {
                  const others = partyOf(a).filter((m) => m.id !== a.id);
                  if (others.length === 0) return;
                  const names = others
                    .map((m) => `${m.firstName} ${m.lastName}`)
                    .join(", ");
                  return `Va junto con ${names}`;
                }}
                disabled={isSaving}
                onAdd={(userId) => save(userId, selected.id)}
                onRemove={(userId) => save(userId, null)}
              />
            </div>
          )}
        </Drawer>
      </div>
    </CanWriteProvider>
  );
}

// Se vuelve a montar al cambiar la habitación o su capacidad
function CapacityField({
  capacity,
  disabled,
  onSave,
}: {
  capacity: number;
  disabled: boolean;
  onSave: (capacity: number) => void;
}) {
  const [value, setValue] = React.useState(String(capacity));
  return (
    <form
      className="flex items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(Number(value));
      }}
    >
      <Input
        label="Capacidad"
        type="number"
        min={1}
        required
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit" disabled={disabled || Number(value) === capacity}>
        Guardar
      </Button>
    </form>
  );
}
