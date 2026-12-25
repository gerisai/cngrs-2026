"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { type getRoomsBoard, saveRoommateRequest } from "@/app/actions/rooms";
import { useCanWrite, WriteOnly } from "@/components/admin/CanWrite";
import { MemberManager } from "@/components/admin/MemberManager";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { fitsRoom } from "@/lib/rooms";

type Board = Awaited<ReturnType<typeof getRoomsBoard>>;

interface Draft {
  groupId: string | null;
  memberIds: string[];
}

// Peticiones de "estas personas deben quedar en la misma habitación"
export function RoommateRequests({ rooms, attendees }: Board) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [error, setError] = React.useState("");
  const canWrite = useCanWrite();
  const [isSaving, startSaving] = React.useTransition();

  // Sin Map.groupBy: falta en navegadores de hace poco
  const groups = new Map<string, Board["attendees"]>();
  for (const a of attendees) {
    if (a.roomGroupId === null) continue;
    groups.set(a.roomGroupId, [...(groups.get(a.roomGroupId) ?? []), a]);
  }
  const draftMembers = attendees.filter((a) => draft?.memberIds.includes(a.id));

  const status = (members: Board["attendees"]) => {
    const [first] = members;
    if (members.some((m) => m.roomId !== first.roomId)) {
      return { label: "Separados", className: "text-red-600" };
    }
    const room = rooms.find((r) => r.id === first.roomId);
    return room
      ? { label: `Juntos en ${room.name}`, className: "text-primary" }
      : { label: "Sin habitación", className: "text-amber-600" };
  };

  const open = (next: Draft | null) => {
    setDraft(next);
    setError("");
  };

  const save = (memberIds: string[]) => {
    if (!draft) return;
    setError("");
    startSaving(async () => {
      const result = await saveRoommateRequest(draft.groupId, memberIds);
      if (result.success) setDraft(null);
      else setError(result.error);
      router.refresh();
    });
  };

  return (
    <DashboardCard>
      <div className="flex items-center justify-between gap-4 mb-4">
        <h2 className="text-sm font-black text-secondary uppercase">
          Peticiones para quedarse juntos
        </h2>
        <WriteOnly>
          <Button
            size="sm"
            onClick={() => open({ groupId: null, memberIds: [] })}
          >
            <Plus size={14} className="mr-1" /> Nueva petición
          </Button>
        </WriteOnly>
      </div>

      {groups.size === 0 && (
        <p className="text-sm font-bold text-gray-400">
          No hay peticiones registradas.
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {[...groups].map(([groupId, members]) => {
          const { label, className } = status(members);
          return (
            <button
              key={groupId}
              type="button"
              onClick={() =>
                open({ groupId, memberIds: members.map((m) => m.id) })
              }
              className="text-left border border-gray-100 rounded-2xl p-4 hover:border-primary/40 hover:shadow-lg transition-all cursor-pointer"
            >
              <p className="text-xs font-bold text-secondary uppercase">
                {members.map((m) => `${m.firstName} ${m.lastName}`).join(" + ")}
              </p>
              <p className={`text-[10px] font-bold mt-1 ${className}`}>
                {label}
              </p>
            </button>
          );
        })}
      </div>

      <Drawer
        isOpen={!!draft}
        onClose={() => open(null)}
        title={
          !canWrite
            ? "Petición"
            : draft?.groupId
              ? "Editar petición"
              : "Nueva petición"
        }
      >
        {draft && (
          <div className="space-y-8">
            {error && (
              <p
                role="alert"
                className="p-3 bg-red-50 border border-red-100 text-red-600 text-xs font-bold rounded-xl"
              >
                {error}
              </p>
            )}

            <MemberManager
              key={draft.groupId ?? "new"}
              attendees={attendees}
              isMember={(a) => draft.memberIds.includes(a.id)}
              currentGroup={(a) =>
                a.roomGroupId && a.roomGroupId !== draft.groupId
                  ? "otra petición"
                  : undefined
              }
              membersTitle="Deben quedar juntos"
              canAdd={(a) =>
                fitsRoom(
                  a.gender,
                  null,
                  draftMembers.map((m) => m.gender),
                )
              }
              disabled={isSaving}
              onAdd={(id) =>
                setDraft({ ...draft, memberIds: [...draft.memberIds, id] })
              }
              onRemove={(id) =>
                setDraft({
                  ...draft,
                  memberIds: draft.memberIds.filter((m) => m !== id),
                })
              }
            />

            <WriteOnly>
              <div className="flex gap-3">
                <Button
                  disabled={isSaving || draft.memberIds.length < 2}
                  onClick={() => save(draft.memberIds)}
                >
                  Guardar petición
                </Button>
                {draft.groupId && (
                  <Button
                    variant="outline"
                    disabled={isSaving}
                    onClick={() => save([])}
                  >
                    Eliminar
                  </Button>
                )}
              </div>
            </WriteOnly>
          </div>
        )}
      </Drawer>
    </DashboardCard>
  );
}
