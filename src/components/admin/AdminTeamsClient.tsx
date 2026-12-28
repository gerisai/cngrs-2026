"use client";

import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import {
  assignTeam,
  type getTeamsBoard,
  setTeamMonitor,
} from "@/app/actions/teams";
import { MemberManager } from "@/components/admin/MemberManager";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { TeamBadge } from "@/components/ui/TeamBadge";
import { downloadSheet } from "@/lib/excel";
import {
  MONITORS_PER_TEAM,
  TEAM_IDS,
  TEAM_NAMES,
  type TeamId,
} from "@/lib/teams";

type Attendee = Awaited<ReturnType<typeof getTeamsBoard>>[number];

export function AdminTeamsClient({ attendees }: { attendees: Attendee[] }) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<TeamId | null>(null);
  const [error, setError] = React.useState("");
  const [isSaving, startSaving] = React.useTransition();

  const assigned = attendees.filter((a) => a.team !== null).length;

  const openTeam = (team: TeamId | null) => {
    setSelected(team);
    setError("");
  };

  const save = (userId: string, team: TeamId | null) => {
    setError("");
    startSaving(async () => {
      const result = await assignTeam(userId, team);
      if (!result.success) setError(result.error);
      router.refresh();
    });
  };

  const toggleMonitor = (attendee: Attendee) => {
    setError("");
    startSaving(async () => {
      const result = await setTeamMonitor(attendee.id, !attendee.isTeamMonitor);
      if (!result.success) setError(result.error);
      router.refresh();
    });
  };

  const monitorsOf = (team: TeamId) =>
    attendees.filter((a) => a.team === team && a.isTeamMonitor).length;

  // Monitores primero; el resto conserva el orden por nombre
  const exportTeam = (team: TeamId) =>
    downloadSheet({
      sheetName: TEAM_NAMES[team],
      fileName: `equipo-${team}-cngrs26.xlsx`,
      columns: [
        { header: "Nombre", key: "firstName", width: 18 },
        { header: "Apellido", key: "lastName", width: 18 },
        { header: "Rol", key: "role", width: 12 },
        { header: "Teléfono", key: "phone", width: 16 },
        { header: "Edad", key: "age", width: 8 },
        { header: "Género", key: "gender", width: 12 },
        { header: "Localidad", key: "locality", width: 20 },
        { header: "Estatus", key: "status", width: 14 },
      ],
      rows: attendees
        .filter((a) => a.team === team)
        .sort((a, b) => Number(b.isTeamMonitor) - Number(a.isTeamMonitor))
        .map((a) => ({
          firstName: a.firstName,
          lastName: a.lastName,
          role: a.isTeamMonitor ? "Monitor" : "Integrante",
          phone: a.phone,
          age: a.age,
          gender:
            a.gender === "M"
              ? "Masculino"
              : a.gender === "F"
                ? "Femenino"
                : "Otro",
          locality: a.locality,
          status: a.registrationStatus,
        })),
    });

  return (
    <div className="p-4 sm:p-8 space-y-8">
      <header>
        <p className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-1">
          Dinámicas
        </p>
        <h1 className="text-3xl md:text-4xl font-black text-secondary uppercase tracking-tighter">
          Asignación de <span className="text-primary">Equipos</span>
        </h1>
      </header>

      <DashboardCard>
        <p aria-live="polite" className="mb-8 text-sm font-bold text-gray-500">
          <span className="text-secondary">{assigned}</span> asignados •{" "}
          <span className="text-secondary">{attendees.length - assigned}</span>{" "}
          sin equipo
        </p>

        <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {TEAM_IDS.map((team) => {
            const members = attendees.filter((a) => a.team === team);
            const men = members.filter((a) => a.gender === "M").length;
            const women = members.filter((a) => a.gender === "F").length;
            return (
              <button
                key={team}
                type="button"
                onClick={() => openTeam(team)}
                className="flex flex-col items-center text-center border border-gray-100 rounded-2xl p-5 hover:border-primary/40 hover:shadow-lg transition-all cursor-pointer"
              >
                <TeamBadge team={team} className="h-24 w-24" />
                <p className="text-sm font-black text-secondary uppercase mt-3">
                  {TEAM_NAMES[team]}
                </p>
                <p className="text-xs font-bold text-gray-500 mt-1">
                  {members.length} integrantes
                </p>
                <p className="text-[10px] font-bold text-gray-400">
                  {men} hombres • {women} mujeres
                </p>
                <p
                  className={`text-[10px] font-bold mt-1 ${monitorsOf(team) < MONITORS_PER_TEAM ? "text-amber-600" : "text-primary"}`}
                >
                  {monitorsOf(team)} / {MONITORS_PER_TEAM} monitores
                </p>
              </button>
            );
          })}
        </div>
      </DashboardCard>

      <Drawer
        isOpen={!!selected}
        onClose={() => openTeam(null)}
        title={selected && `Equipo ${TEAM_NAMES[selected]}`}
      >
        {selected && (
          <div className="space-y-8">
            <TeamBadge team={selected} className="h-40 w-40 mx-auto" />

            <Button
              variant="outline"
              size="sm"
              className="w-full"
              disabled={!attendees.some((a) => a.team === selected)}
              onClick={() => exportTeam(selected)}
            >
              <Download size={18} className="mr-2" /> Descargar Excel
            </Button>

            {error && (
              <p
                role="alert"
                className="p-3 bg-red-50 border border-red-100 text-red-600 text-xs font-bold rounded-xl"
              >
                {error}
              </p>
            )}

            <MemberManager
              key={selected}
              attendees={attendees}
              isMember={(a) => a.team === selected}
              currentGroup={(a) => (a.team ? TEAM_NAMES[a.team] : undefined)}
              membersTitle="Integrantes"
              featured={{
                title: "Monitores",
                emptyMessage: "Sin monitores todavía.",
                includes: (a) => a.isTeamMonitor,
              }}
              memberAction={(a) => (
                <Button
                  variant={a.isTeamMonitor ? "outline" : "primary"}
                  size="sm"
                  disabled={
                    isSaving ||
                    (!a.isTeamMonitor &&
                      monitorsOf(selected) >= MONITORS_PER_TEAM)
                  }
                  onClick={() => toggleMonitor(a)}
                >
                  {a.isTeamMonitor ? "Quitar monitor" : "Hacer monitor"}
                </Button>
              )}
              disabled={isSaving}
              onAdd={(userId) => save(userId, selected)}
              onRemove={(userId) => save(userId, null)}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}
