"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { assignRoom, type getRoomsBoard } from "@/app/actions/rooms";
import { MemberManager } from "@/components/admin/MemberManager";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { Drawer } from "@/components/ui/Drawer";
import { Select } from "@/components/ui/Select";
import { ROOM_TYPE_LABELS } from "@/lib/rooms";
import { cn } from "@/lib/utils";

type Board = Awaited<ReturnType<typeof getRoomsBoard>>;
type Attendee = Board["attendees"][number];

export function AdminRoomsClient({ rooms, attendees }: Board) {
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
  const totalCapacity = rooms.reduce((sum, r) => sum + r.capacity, 0);

  const visibleRooms = rooms.filter((r) => {
    const isFull = countIn(r.id) >= r.capacity;
    return (
      (!typeFilter || r.type === typeFilter) &&
      (!availability || (availability === "full") === isFull)
    );
  });

  const selected = rooms.find((r) => r.id === selectedId) ?? null;
  const selectedOccupants = selected ? (occupants.get(selected.id) ?? []) : [];
  const isFull = !!selected && selectedOccupants.length >= selected.capacity;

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

  return (
    <div className="p-4 sm:p-8 space-y-8">
      <header>
        <p className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-1">
          Hospedaje
        </p>
        <h1 className="text-3xl md:text-4xl font-black text-secondary uppercase tracking-tighter">
          Asignación de <span className="text-primary">Habitaciones</span>
        </h1>
      </header>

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
            <span className="text-secondary">
              {attendees.length - assigned}
            </span>{" "}
            sin habitación •{" "}
            <span className="text-secondary">{totalCapacity - assigned}</span>{" "}
            de {totalCapacity} lugares libres
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleRooms.map((room) => {
            const count = countIn(room.id);
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => openRoom(room.id)}
                className="text-left border border-gray-100 rounded-2xl p-5 hover:border-primary/40 hover:shadow-lg transition-all cursor-pointer"
              >
                <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest">
                  {ROOM_TYPE_LABELS[room.type]}
                </p>
                <p className="text-sm font-black text-secondary uppercase mt-1">
                  {room.name}
                </p>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden mt-4">
                  <div
                    className={cn(
                      "h-full",
                      count >= room.capacity ? "bg-amber-500" : "bg-primary",
                    )}
                    style={{
                      width: `${Math.min(100, (count / room.capacity) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-xs font-bold text-gray-500 mt-2">
                  {count} / {room.capacity} lugares
                </p>
              </button>
            );
          })}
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
              disabled={isSaving}
              onAdd={(userId) => save(userId, selected.id)}
              onRemove={(userId) => save(userId, null)}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}
