"use client";

import {
  ArrowRightLeft,
  Download,
  Eye,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";
import { deleteUser } from "@/app/actions/admin";
import {
  createStaff,
  type getStaff,
  moveStaff,
  type StaffGroup,
  updateStaff,
} from "@/app/actions/staff";
import { PasswordResetModal } from "@/components/admin/PasswordResetModal";
import { PeopleTabs } from "@/components/admin/PeopleTabs";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { InfoItem } from "@/components/ui/InfoItem";
import { Input } from "@/components/ui/Input";
import {
  Modal,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { downloadSheet } from "@/lib/excel";
import { ROOM_TYPE_LABELS } from "@/lib/rooms";
import { textKey } from "@/lib/utils";

type Board = Awaited<ReturnType<typeof getStaff>>;
type Person = Board["staff"][number];

const GROUP_NAMES: Record<StaffGroup, string> = {
  staff: "Staff",
  seguridad: "Seguridad",
  ponentes: "Ponentes",
};

const HEADERS = ["Nombre", "Teléfono", "Habitación"];
const HEADER_CLASS =
  "px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest";
const FOOTER_BUTTON =
  "rounded-2xl h-12 font-black uppercase text-[10px] tracking-widest transition-all";

export function AdminStaffClient({ group, staff, canManage }: Board) {
  const isSecurity = group === "seguridad";
  const isSpeakers = group === "ponentes";
  const groupName = GROUP_NAMES[group];
  const otherGroup: StaffGroup = isSecurity ? "staff" : "seguridad";
  const router = useRouter();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const selected = staff.find((p) => p.id === selectedId) ?? null;
  const [isEditing, setIsEditing] = React.useState(false);
  const [isResetting, setIsResetting] = React.useState(false);
  const [isCreating, setIsCreating] = React.useState(false);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [genderFilter, setGenderFilter] = React.useState("");
  const filteredStaff = staff.filter(
    (p) =>
      (!genderFilter || p.gender === genderFilter) &&
      (textKey(`${p.firstName} ${p.lastName}`).includes(textKey(searchTerm)) ||
        p.phone.includes(searchTerm)),
  );

  // Exporta el grupo completo, sin importar la búsqueda ni los filtros
  const handleExport = () =>
    downloadSheet({
      sheetName: groupName,
      fileName: `${group}-cngrs26.xlsx`,
      columns: [
        { header: "Nombre", key: "firstName", width: 18 },
        { header: "Apellido", key: "lastName", width: 18 },
        { header: "Teléfono", key: "phone", width: 16 },
        { header: "Género", key: "gender", width: 12 },
        { header: "Habitación", key: "room", width: 18 },
        { header: "Tipo de Habitación", key: "roomType", width: 24 },
      ],
      rows: staff.map((p) => ({
        firstName: p.firstName,
        lastName: p.lastName,
        phone: p.phone,
        gender:
          p.gender === "M"
            ? "Masculino"
            : p.gender === "F"
              ? "Femenino"
              : "Otro",
        room: p.room?.name ?? "Sin asignar",
        roomType: p.room ? ROOM_TYPE_LABELS[p.room.type] : "",
      })),
    });

  const handleDelete = async (id: string) => {
    if (!confirm("¿Seguro que quieres eliminar a este miembro?")) return;
    const result = await deleteUser(id);
    if (!result.success) {
      alert(result.error);
      return;
    }
    setSelectedId(null);
    router.refresh();
  };

  const handleMove = async (id: string) => {
    const warning = isSecurity
      ? "¿Pasar a Staff? Podrá hacer cambios en el panel."
      : "¿Pasar a Seguridad? Ya solo podrá consultar el panel.";
    if (!confirm(warning)) return;
    const result = await moveStaff(id, otherGroup);
    if (!result.success) {
      alert(result.error);
      return;
    }
    setSelectedId(null);
    router.refresh();
  };

  return (
    <div className="p-4 sm:p-8 space-y-8">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-1">
            Base de Datos
          </p>
          <h1 className="text-3xl md:text-4xl font-black text-secondary uppercase tracking-tighter">
            {isSpeakers ? "Lista de " : "Equipo de "}
            <span className="text-primary">{groupName}</span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            disabled={staff.length === 0}
            onClick={handleExport}
            className="shrink-0 h-12 font-black uppercase text-xs tracking-widest"
          >
            <Download size={18} className="mr-2" /> Descargar Excel
          </Button>
          {canManage && (
            <Button
              onClick={() => setIsCreating(true)}
              className="shrink-0 h-12 font-black uppercase text-xs tracking-widest shadow-lg shadow-primary/20"
            >
              <Plus size={18} className="mr-2" /> Nuevo Miembro
            </Button>
          )}
        </div>
      </header>

      <PeopleTabs active={group} />

      <DashboardCard>
        <div className="mb-8 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="xl:col-span-2">
              <Input
                aria-label={`Buscar miembros de ${groupName}`}
                placeholder="Buscar por nombre o teléfono..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select
              aria-label="Filtrar por género"
              options={[
                { value: "", label: "Todos los géneros" },
                { value: "M", label: "Masculino" },
                { value: "F", label: "Femenino" },
                { value: "Otro", label: "Otro" },
              ]}
              value={genderFilter}
              onChange={(e) => setGenderFilter(e.target.value)}
            />
          </div>
          <p aria-live="polite" className="text-sm font-bold text-gray-500">
            <span className="text-secondary">{filteredStaff.length}</span> de{" "}
            {staff.length} miembros
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-gray-100">
                {HEADERS.map((header) => (
                  <th key={header} className={HEADER_CLASS}>
                    {header}
                  </th>
                ))}
                <th className={`${HEADER_CLASS} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filteredStaff.map((person) => (
                <tr
                  key={person.id}
                  className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors"
                >
                  <td className="px-6 py-4 text-sm font-bold text-secondary uppercase">
                    {person.firstName} {person.lastName}
                  </td>
                  <td className="px-6 py-4 text-xs font-bold text-gray-500">
                    {person.phone}
                  </td>
                  <td className="px-6 py-4 text-xs font-bold text-gray-500">
                    {person.room?.name ?? "Sin asignar"}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Ver a ${person.firstName}`}
                      onClick={() => setSelectedId(person.id)}
                    >
                      <Eye size={18} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DashboardCard>

      <Drawer
        isOpen={!!selected}
        onClose={() => setSelectedId(null)}
        title={
          <span className="uppercase tracking-tighter">
            Detalles de <span className="text-primary">{groupName}</span>
          </span>
        }
        footer={
          selected && (
            <div className="flex flex-col gap-3">
              {canManage && (
                <Button
                  variant="outline"
                  className={`w-full ${FOOTER_BUTTON}`}
                  onClick={() => setIsEditing(true)}
                >
                  <Pencil size={16} className="mr-2" /> Editar Datos
                </Button>
              )}
              {canManage && !isSpeakers && !selected.isSelf && (
                <Button
                  variant="outline"
                  className={`w-full ${FOOTER_BUTTON}`}
                  onClick={() => handleMove(selected.id)}
                >
                  <ArrowRightLeft size={16} className="mr-2" /> Mover a{" "}
                  {isSecurity ? "Staff" : "Seguridad"}
                </Button>
              )}
              <div className="flex gap-3 w-full">
                {canManage && (
                  <>
                    {!isSpeakers && (
                      <Button
                        variant="outline"
                        className={`flex-1 border-amber-100 text-amber-600 hover:bg-amber-50 ${FOOTER_BUTTON}`}
                        disabled={selected.isSelf}
                        onClick={() => setIsResetting(true)}
                      >
                        <Lock size={16} className="mr-2" /> Resetear Contraseña
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      className={`flex-1 border-red-100 text-red-500 hover:bg-red-50 ${FOOTER_BUTTON}`}
                      disabled={selected.isSelf}
                      onClick={() => handleDelete(selected.id)}
                    >
                      <Trash2 size={16} className="mr-2" /> Eliminar Miembro
                    </Button>
                  </>
                )}
                <Button
                  className={`flex-[2] shadow-lg shadow-primary/20 ${FOOTER_BUTTON}`}
                  onClick={() => setSelectedId(null)}
                >
                  Cerrar Detalles
                </Button>
              </div>
              {canManage && selected.isSelf && (
                <p className="text-[10px] font-bold text-gray-400 text-center">
                  Es tu cuenta: no puedes resetear su contraseña ni eliminarla.
                </p>
              )}
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-8">
            <div className="bg-gray-50 p-8 rounded-[2.5rem] border border-gray-100 shadow-inner text-center">
              <h3 className="text-3xl font-black text-secondary uppercase tracking-tight">
                {selected.firstName} {selected.lastName}
              </h3>
            </div>

            <div className="space-y-4">
              <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2">
                Contacto
              </h4>
              <div className="bg-white border border-gray-100 rounded-[2rem] p-6 shadow-sm">
                <InfoItem label="Teléfono" value={selected.phone} />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2">
                Hospedaje
              </h4>
              <div className="bg-white border border-gray-100 rounded-[2rem] p-6 shadow-sm">
                <InfoItem
                  label="Habitación"
                  value={selected.room?.name ?? "Sin asignar"}
                  subValue={
                    selected.room
                      ? ROOM_TYPE_LABELS[selected.room.type]
                      : undefined
                  }
                />
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {isCreating && (
        <StaffFormModal
          group={group}
          onClose={() => setIsCreating(false)}
          onSaved={() => router.refresh()}
        />
      )}

      {selected && isEditing && (
        <StaffFormModal
          group={group}
          person={selected}
          onClose={() => setIsEditing(false)}
          onSaved={() => router.refresh()}
        />
      )}

      <PasswordResetModal
        person={selected}
        isOpen={isResetting}
        onClose={() => setIsResetting(false)}
      />
    </div>
  );
}

// Se monta al abrir, así el formulario parte de los datos vigentes
function StaffFormModal({
  group,
  person,
  onClose,
  onSaved,
}: {
  /** Grupo en el que se da de alta. */
  group: StaffGroup;
  /** Sin persona, el formulario da de alta a una nueva. */
  person?: Person;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = React.useState({
    firstName: person?.firstName ?? "",
    lastName: person?.lastName ?? "",
    phone: person?.phone ?? "",
    // En un alta se obliga a elegirlo
    gender: (person?.gender ?? "") as "M" | "F",
  });
  const [tempPassword, setTempPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [isSaving, startSaving] = React.useTransition();

  const set = (key: "firstName" | "lastName" | "phone", value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = () => {
    setError("");
    startSaving(async () => {
      if (person) {
        const result = await updateStaff(person.id, form);
        if (!result.success) {
          setError(result.error);
          return;
        }
        onClose();
      } else {
        const result = await createStaff(form, group);
        if (!result.success) {
          setError(result.error);
          return;
        }
        if (group === "ponentes") {
          onSaved();
          onClose();
          return;
        }
        setTempPassword(result.tempPassword);
      }
      onSaved();
    });
  };

  return (
    <Modal isOpen onClose={onClose}>
      <ModalHeader onClose={onClose}>
        <ModalTitle className="text-2xl font-black uppercase tracking-tighter text-center">
          {person ? "Editar " : "Nuevo "}
          <span className="text-primary">{person ? "Datos" : "Miembro"}</span>
        </ModalTitle>
      </ModalHeader>
      {tempPassword ? (
        <>
          <ModalContent className="pt-4 space-y-3">
            <p className="text-sm font-bold text-gray-500">
              Cuenta creada. Comparte esta contraseña temporal de forma segura:
              no se volverá a mostrar y deberá cambiarla al entrar.
            </p>
            <code className="block font-mono text-sm font-bold text-secondary bg-gray-50 rounded-lg px-3 py-2 border border-gray-200">
              {tempPassword}
            </code>
          </ModalContent>
          <ModalFooter>
            <Button
              variant="outline"
              className="flex-1 rounded-xl"
              onClick={() => navigator.clipboard.writeText(tempPassword)}
            >
              Copiar
            </Button>
            <Button className="flex-1 rounded-xl" onClick={onClose}>
              Listo
            </Button>
          </ModalFooter>
        </>
      ) : (
        <>
          <ModalContent className="pt-4 space-y-4">
            {error && (
              <p
                role="alert"
                className="p-3 bg-red-50 border border-red-100 text-red-600 text-xs font-bold rounded-xl"
              >
                {error}
              </p>
            )}
            <Input
              label="Nombre"
              value={form.firstName}
              onChange={(e) => set("firstName", e.target.value)}
            />
            <Input
              label="Apellido"
              value={form.lastName}
              onChange={(e) => set("lastName", e.target.value)}
            />
            <Input
              label="Teléfono"
              type="tel"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
            <Select
              label="Sexo"
              options={[
                { value: "", label: "Selecciona..." },
                { value: "M", label: "Hombre" },
                { value: "F", label: "Mujer" },
              ]}
              value={form.gender}
              onChange={(e) =>
                setForm((f) => ({ ...f, gender: e.target.value as "M" | "F" }))
              }
            />
          </ModalContent>
          <ModalFooter>
            <Button
              variant="outline"
              className="flex-1 rounded-xl"
              disabled={isSaving}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              className="flex-1 rounded-xl"
              disabled={isSaving}
              onClick={save}
            >
              {isSaving ? "Guardando..." : "Guardar"}
            </Button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}
