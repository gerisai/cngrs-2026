"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  DoorOpen,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Lock,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { deleteUser, updateUserDocument } from "@/app/actions/admin";
import { undoCheckIn } from "@/app/actions/scanner";
import { WriteOnly } from "@/components/admin/CanWrite";
import { PasswordResetModal } from "@/components/admin/PasswordResetModal";
import { PeopleTabs } from "@/components/admin/PeopleTabs";
import {
  matchesReceiptFilter,
  RECEIPT_FILTERS,
  ReceiptSummaryBadge,
} from "@/components/admin/ReceiptBadge";
import { AttendeePaymentsSection } from "@/components/admin/users/AttendeePaymentsSection";
import { EditAttendeeModal } from "@/components/admin/users/EditAttendeeModal";
import type { Localities } from "@/components/auth/register/types";
import { DashboardCard } from "@/components/dashboard/DashboardCard";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { InfoItem } from "@/components/ui/InfoItem";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { TeamBadge } from "@/components/ui/TeamBadge";
import { ROOM_TYPE_LABELS, type RoomType } from "@/lib/rooms";
import { TEAM_NAMES, type TeamId } from "@/lib/teams";
import { cn, textKey } from "@/lib/utils";

interface AdminUsersClientProps {
  initialUsers: any[];
  localities: Localities;
}

/** Opciones únicas ordenadas a partir de pares [valor, etiqueta]. */
const toOptions = (entries: [string, string][]) =>
  [...new Map(entries)]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label, "es"));

export function AdminUsersClient({
  initialUsers,
  localities,
}: AdminUsersClientProps) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = React.useState("");
  // Se guarda el id (no una copia) para que el expediente se refresque tras router.refresh()
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const selectedUser = initialUsers.find((u) => u.id === selectedId) ?? null;
  const [showEditModal, setShowEditModal] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [showPasswordResetModal, setShowPasswordResetModal] =
    React.useState(false);

  const searchParams = useSearchParams();
  // ?status=parcial (desde el dashboard) abre la lista ya filtrada
  const [statusFilter, setStatusFilter] = React.useState(() => {
    const status = searchParams.get("status") ?? "";
    return ["pendiente", "parcial", "completado"].includes(status)
      ? status
      : "";
  });
  const [stateFilter, setStateFilter] = React.useState("");
  const [localityFilter, setLocalityFilter] = React.useState("");
  const [receiptFilter, setReceiptFilter] = React.useState("");
  const [genderFilter, setGenderFilter] = React.useState("");
  const PAGE_SIZE = 20;
  const [page, setPage] = React.useState(1);

  // Abrir expediente automáticamente si llega ?user=<id> (desde el dashboard)
  React.useEffect(() => {
    const id = searchParams.get("user");
    if (id) {
      const u = initialUsers.find((x) => x.id === id);
      if (u) setSelectedId(u.id);
    }
  }, [searchParams, initialUsers]);

  // Incluye el estado: hay localidades con el mismo nombre en estados distintos
  const localityKey = (u: { state: string; locality: string }) =>
    `${textKey(u.state)}|${textKey(u.locality)}`;
  const stateOptions = toOptions(
    initialUsers.map((u) => [textKey(u.state), u.state.trim()]),
  );
  const localityOptions = toOptions(
    initialUsers
      .filter((u) => !stateFilter || textKey(u.state) === stateFilter)
      .map((u) => [
        localityKey(u),
        stateFilter
          ? u.locality.trim()
          : `${u.locality.trim()} (${u.state.trim()})`,
      ]),
  );

  const filteredUsers = initialUsers.filter(
    (u) =>
      (!statusFilter || u.registrationStatus === statusFilter) &&
      (!genderFilter || u.gender === genderFilter) &&
      (!stateFilter || textKey(u.state) === stateFilter) &&
      (!localityFilter || localityKey(u) === localityFilter) &&
      matchesReceiptFilter(u.payments ?? [], receiptFilter) &&
      (textKey(`${u.firstName} ${u.lastName}`).includes(textKey(searchTerm)) ||
        u.phone.includes(searchTerm)),
  );

  // Solo pagos validados, igual que en el Excel
  const filteredPaid = filteredUsers
    .flatMap((u) => u.payments ?? [])
    .filter((p) => p.status === "completado")
    .reduce((sum, p) => sum + p.amount, 0);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageUsers = filteredUsers.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const goToPage = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Números a mostrar: 1, última, y ±1 alrededor de la actual, con elipsis
  const pageItems: (number | "...")[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1) {
      pageItems.push(p);
    } else if (pageItems[pageItems.length - 1] !== "...") {
      pageItems.push("...");
    }
  }

  const handleExport = async () => {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Asistentes", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    // Datos primero; imágenes/documentos al final
    ws.columns = [
      { header: "Nombre", key: "firstName", width: 18 },
      { header: "Apellido", key: "lastName", width: 18 },
      { header: "Teléfono", key: "phone", width: 16 },
      { header: "Edad", key: "age", width: 8 },
      { header: "Género", key: "gender", width: 12 },
      { header: "Talla", key: "shirtSize", width: 8 },
      { header: "País", key: "country", width: 16 },
      { header: "Estado", key: "state", width: 18 },
      { header: "Localidad", key: "locality", width: 20 },
      { header: "Estatus", key: "status", width: 14 },
      { header: "Equipo", key: "team", width: 16 },
      { header: "Contacto Emergencia", key: "ecName", width: 22 },
      { header: "Tel. Emergencia", key: "ecPhone", width: 16 },
      { header: "Alergias", key: "allergies", width: 20 },
      { header: "Padecimientos", key: "conditions", width: 20 },
      { header: "Medicamentos", key: "medications", width: 20 },
      { header: "Dosis/Frecuencia", key: "dosage", width: 18 },
      { header: "Total Pagado (MXN)", key: "totalPaid", width: 18 },
      { header: "Fecha Registro", key: "createdAt", width: 16 },
      { header: "Foto Perfil (URL)", key: "profileUrl", width: 50 },
      { header: "Documento (URL)", key: "documentUrl", width: 50 },
      { header: "Comprobantes (URL)", key: "proofUrls", width: 50 },
    ];

    const genderLabel = (g: string) =>
      g === "M" ? "Masculino" : g === "F" ? "Femenino" : "Otro";

    for (const u of initialUsers) {
      const payments: {
        status: string;
        amount: number;
        proofUrl: string | null;
      }[] = u.payments ?? [];
      const totalPaid = payments
        .filter((p) => p.status === "completado")
        .reduce((sum, p) => sum + p.amount, 0);
      ws.addRow({
        firstName: u.firstName,
        lastName: u.lastName,
        phone: u.phone,
        age: u.age,
        gender: genderLabel(u.gender),
        shirtSize: u.shirtSize,
        country: u.country,
        state: u.state,
        locality: u.locality,
        status: u.registrationStatus,
        team: u.team ? TEAM_NAMES[u.team as TeamId] : "",
        ecName: u.emergencyContact?.name ?? "",
        ecPhone: u.emergencyContact?.phone ?? "",
        allergies: u.healthInfo?.allergies ?? "",
        conditions: u.healthInfo?.conditions ?? "",
        medications: u.healthInfo?.medications ?? "",
        dosage: u.healthInfo?.dosageFrequency ?? "",
        totalPaid,
        createdAt: new Date(u.createdAt).toLocaleDateString("es-MX"),
        profileUrl: u.profilePhotoUrl ?? "",
        documentUrl: u.documentUrl ?? "",
        // Rechazados no: su comprobante se borra al rechazar
        proofUrls: payments
          .filter((p) => p.proofUrl && p.status !== "rechazado")
          .map((p) => p.proofUrl)
          .join("\n"),
      });
    }

    // Header con estilo (navy de marca + texto blanco)
    const header = ws.getRow(1);
    header.height = 24;
    header.eachCell((cell) => {
      cell.font = {
        name: "Arial",
        bold: true,
        color: { argb: "FFFFFFFF" },
        size: 11,
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF151B2E" },
      };
      cell.alignment = { vertical: "middle", horizontal: "left" };
    });
    ws.autoFilter = { from: "A1", to: { row: 1, column: ws.columns.length } };

    // URLs: ajustar texto para que no se salgan de la celda
    ws.getColumn("profileUrl").alignment = { wrapText: true, vertical: "top" };
    ws.getColumn("documentUrl").alignment = { wrapText: true, vertical: "top" };
    ws.getColumn("proofUrls").alignment = { wrapText: true, vertical: "top" };

    // Zebra + bordes suaves + Arial en datos
    ws.eachRow((row, n) => {
      row.eachCell((cell) => {
        cell.border = {
          bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
        };
        if (n > 1) cell.font = { name: "Arial", size: 10 };
      });
      if (n > 1 && n % 2 === 0) {
        row.eachCell((cell) => {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF3F4F6" },
          };
        });
      }
    });

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "asistentes-cngrs26.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: string) => {
    if (!confirm("¿Seguro que quieres eliminar a este asistente?")) return;
    await deleteUser(id);
    setSelectedId(null);
    router.refresh();
    alert("Usuario eliminado");
  };

  const handleUndoCheckIn = async (id: string) => {
    if (!confirm("¿Deshacer el check-in de este asistente?")) return;
    const result = await undoCheckIn(id);
    if (!result.success) {
      alert(result.error);
      return;
    }
    router.refresh();
  };

  const handleUploadResponsiva = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || !selectedUser) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("documento", file);

    const result = await updateUserDocument(selectedUser.id, formData);
    if (result.success) {
      alert("Carta responsiva subida con éxito.");
      router.refresh();
    } else {
      alert("Error al subir el archivo.");
    }
    setIsUploading(false);
  };

  return (
    <div className="p-4 sm:p-8 space-y-8">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-black text-primary uppercase tracking-[0.3em] mb-1">
            Base de Datos
          </p>
          <h1 className="text-3xl md:text-4xl font-black text-secondary uppercase tracking-tighter">
            Gestión de <span className="text-primary">Asistentes</span>
          </h1>
        </div>
        <Button
          onClick={handleExport}
          className="shrink-0 h-12 font-black uppercase text-xs tracking-widest shadow-lg shadow-primary/20"
        >
          <Download size={18} className="mr-2" /> Descargar Excel
        </Button>
      </header>

      <PeopleTabs active="attendees" />

      <DashboardCard>
        <div className="mb-8 space-y-4">
          <Input
            placeholder="Buscar por nombre o teléfono..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            className="max-w-md"
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            <Select
              aria-label="Filtrar por estatus"
              options={[
                { value: "", label: "Todos los estatus" },
                { value: "pendiente", label: "Pendiente" },
                { value: "parcial", label: "Parcial" },
                { value: "completado", label: "Completado" },
              ]}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Filtrar por género"
              options={[
                { value: "", label: "Todos los géneros" },
                { value: "M", label: "Masculino" },
                { value: "F", label: "Femenino" },
                { value: "Otro", label: "Otro" },
              ]}
              value={genderFilter}
              onChange={(e) => {
                setGenderFilter(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Filtrar por estado"
              options={[
                { value: "", label: "Todos los estados" },
                ...stateOptions,
              ]}
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setLocalityFilter("");
                setPage(1);
              }}
            />
            <Select
              aria-label="Filtrar por localidad"
              options={[
                { value: "", label: "Todas las localidades" },
                ...localityOptions,
              ]}
              value={localityFilter}
              onChange={(e) => {
                setLocalityFilter(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Filtrar por comprobante"
              options={[
                { value: "", label: "Todos los comprobantes" },
                ...RECEIPT_FILTERS,
              ]}
              value={receiptFilter}
              onChange={(e) => {
                setReceiptFilter(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <p aria-live="polite" className="text-sm font-bold text-gray-500">
            <span className="text-secondary">{filteredUsers.length}</span> de{" "}
            {initialUsers.length} asistentes • Total pagado:{" "}
            <span className="text-secondary">
              ${filteredPaid.toLocaleString("es-MX")} MXN
            </span>
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                  Asistente
                </th>
                <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                  Teléfono
                </th>
                <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                  País
                </th>
                <th className="hidden lg:table-cell px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                  Comprobante
                </th>
                <th className="px-6 py-4 text-[10px] font-black text-gray-400 uppercase tracking-widest text-right">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody>
              {pageUsers.map((user) => (
                <tr
                  key={user.id}
                  className="border-b border-gray-50 hover:bg-gray-50/50 transition-colors"
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full overflow-hidden border border-gray-100">
                        {user.profilePhotoUrl ? (
                          <img
                            src={user.profilePhotoUrl}
                            className="w-full h-full object-cover"
                            alt="Profile"
                          />
                        ) : (
                          <div className="bg-gray-100 w-full h-full flex items-center justify-center font-bold text-gray-400">
                            {user.firstName[0]}
                          </div>
                        )}
                      </div>
                      <span className="text-sm font-bold text-secondary uppercase">
                        {user.firstName} {user.lastName}
                      </span>
                      {user.checkedInAt && (
                        <CheckInBadge checkedInAt={user.checkedInAt} />
                      )}
                      {user.team && (
                        <div className="hidden min-[1440px]:flex items-center gap-3">
                          <TeamBadge team={user.team} className="h-8 w-8" />
                          {user.isTeamMonitor && (
                            <span className="text-[9px] font-black uppercase tracking-widest text-primary">
                              Monitor
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-xs font-bold text-gray-500">
                    {user.phone}
                  </td>
                  <td className="px-6 py-4">
                    <span className="text-[10px] font-black text-secondary uppercase tracking-widest bg-gray-100 px-2.5 py-1 rounded-md">
                      {user.country}
                    </span>
                  </td>
                  <td className="hidden lg:table-cell px-6 py-4">
                    <ReceiptSummaryBadge payments={user.payments ?? []} />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedId(user.id)}
                    >
                      <Eye size={18} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-6 pt-6 border-t border-gray-100">
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
            {filteredUsers.length} asistentes • Página {currentPage} de{" "}
            {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => goToPage(currentPage - 1)}
            >
              <ChevronLeft size={16} className="mr-1" /> Anterior
            </Button>
            {pageItems.map((item, i) =>
              item === "..." ? (
                <span
                  key={`gap-${pageItems[i - 1]}`}
                  className="px-1 text-[10px] font-black text-gray-300"
                >
                  …
                </span>
              ) : (
                <Button
                  key={item}
                  variant={item === currentPage ? "primary" : "outline"}
                  size="sm"
                  className="min-w-9 px-0"
                  onClick={() => goToPage(item)}
                >
                  {item}
                </Button>
              ),
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => goToPage(currentPage + 1)}
            >
              Siguiente <ChevronRight size={16} className="ml-1" />
            </Button>
          </div>
        </div>
      </DashboardCard>

      {selectedUser && (
        <EditAttendeeModal
          user={selectedUser}
          localities={localities}
          isOpen={showEditModal}
          onClose={() => setShowEditModal(false)}
          onSaved={() => router.refresh()}
        />
      )}

      {/* USER DETAILS DRAWER */}
      <Drawer
        isOpen={!!selectedUser}
        onClose={() => setSelectedId(null)}
        title={
          <span className="uppercase tracking-tighter">
            Expediente <span className="text-primary">Digital</span>
          </span>
        }
        footer={
          selectedUser && (
            <div className="flex flex-col gap-3">
              <WriteOnly>
                <Button
                  variant="outline"
                  className="w-full rounded-2xl h-12 font-black uppercase text-[10px] tracking-widest transition-all"
                  onClick={() => setShowEditModal(true)}
                >
                  <Pencil size={16} className="mr-2" /> Editar Datos
                </Button>
              </WriteOnly>
              <div className="flex gap-3 w-full">
                <WriteOnly>
                  <Button
                    variant="outline"
                    className="flex-1 border-amber-100 text-amber-600 hover:bg-amber-50 rounded-2xl h-12 font-black uppercase text-[10px] tracking-widest transition-all"
                    onClick={() => setShowPasswordResetModal(true)}
                  >
                    <Lock size={16} className="mr-2" /> Resetear Contraseña
                  </Button>
                </WriteOnly>
                <WriteOnly>
                  <Button
                    variant="outline"
                    className="flex-1 border-red-100 text-red-500 hover:bg-red-50 rounded-2xl h-12 font-black uppercase text-[10px] tracking-widest transition-all"
                    onClick={() => handleDelete(selectedUser.id)}
                  >
                    <Trash2 size={16} className="mr-2" /> Eliminar Asistente
                  </Button>
                </WriteOnly>
                <Button
                  className="flex-[2] rounded-2xl h-12 font-black uppercase text-[10px] tracking-widest shadow-lg shadow-primary/20"
                  onClick={() => setSelectedId(null)}
                >
                  Cerrar Expediente
                </Button>
              </div>
            </div>
          )
        }
      >
        {selectedUser && (
          <div className="space-y-8">
            <div className="flex items-center gap-4 mb-2">
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest leading-none bg-gray-50 px-3 py-1.5 rounded-full border border-gray-100">
                ID: {selectedUser.id.split("-")[0]} • {selectedUser.phone}
              </p>
            </div>

            {/* Header Info: Photo and Status */}
            <div className="flex flex-col gap-6 items-center bg-gray-50 p-8 rounded-[2.5rem] border border-gray-100 shadow-inner">
              <div className="relative group">
                <div className="h-40 w-40 rounded-[2.5rem] overflow-hidden border-4 border-white shadow-2xl bg-white shrink-0">
                  {selectedUser.profilePhotoUrl ? (
                    <img
                      src={selectedUser.profilePhotoUrl}
                      className="w-full h-full object-cover"
                      alt="Perfil"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gray-100 text-4xl font-black text-gray-300">
                      {selectedUser.firstName[0]}
                    </div>
                  )}
                </div>
                <div
                  className={cn(
                    "absolute -bottom-2 -right-2 h-12 w-12 rounded-2xl border-4 border-white shadow-lg flex items-center justify-center",
                    selectedUser.registrationStatus === "completado"
                      ? "bg-green-500"
                      : "bg-amber-500",
                  )}
                >
                  {selectedUser.registrationStatus === "completado" ? (
                    <CheckCircle2 size={24} className="text-white" />
                  ) : (
                    <AlertCircle size={24} className="text-white" />
                  )}
                </div>
              </div>

              {selectedUser.checkedInAt ? (
                <div className="flex flex-col items-center gap-2">
                  <CheckInBadge
                    checkedInAt={selectedUser.checkedInAt}
                    showTime
                  />
                  <WriteOnly>
                    <button
                      type="button"
                      onClick={() => handleUndoCheckIn(selectedUser.id)}
                      className="text-[10px] font-black uppercase tracking-widest text-red-500 hover:underline cursor-pointer"
                    >
                      Deshacer check-in
                    </button>
                  </WriteOnly>
                </div>
              ) : (
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                  Sin check-in
                </p>
              )}

              {selectedUser.team && (
                <div className="flex flex-col items-center gap-2">
                  <TeamBadge team={selectedUser.team} className="h-24 w-24" />
                  <p className="text-[10px] font-black uppercase tracking-widest text-gray-500">
                    Equipo {TEAM_NAMES[selectedUser.team as TeamId]}
                    {selectedUser.isTeamMonitor && " • Monitor"}
                  </p>
                </div>
              )}

              <div className="text-center space-y-2">
                <h3 className="text-3xl font-black text-secondary uppercase tracking-tight">
                  {selectedUser.firstName} {selectedUser.lastName}
                </h3>
                <div className="flex flex-wrap justify-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest px-4 py-1.5 bg-white border border-gray-100 rounded-xl shadow-sm text-gray-500">
                    {selectedUser.age} años
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-widest px-4 py-1.5 bg-white border border-gray-100 rounded-xl shadow-sm text-gray-500">
                    Talla {selectedUser.shirtSize}
                  </span>
                  <span className="text-[10px] font-black uppercase tracking-widest px-4 py-1.5 bg-white border border-gray-100 rounded-xl shadow-sm text-gray-500">
                    {selectedUser.gender === "M"
                      ? "Masculino"
                      : selectedUser.gender === "F"
                        ? "Femenino"
                        : "Otro"}
                  </span>
                </div>
              </div>
            </div>

            {/* Multi-column Info */}
            <div className="grid grid-cols-1 gap-6">
              {/* Contact & Location */}
              <div className="space-y-4">
                <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2">
                  Ubicación y Contacto
                </h4>
                <div className="bg-white border border-gray-100 rounded-[2rem] p-6 grid grid-cols-2 gap-6 shadow-sm">
                  <InfoItem label="País" value={selectedUser.country} />
                  <InfoItem label="Estado / Depto" value={selectedUser.state} />
                  <InfoItem
                    label="Localidad"
                    value={selectedUser.locality}
                    className="col-span-2"
                  />
                </div>
              </div>

              {/* Lodging */}
              <div className="space-y-4">
                <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2">
                  Hospedaje
                </h4>
                <div className="bg-white border border-gray-100 rounded-[2rem] p-6 shadow-sm">
                  <InfoItem
                    label="Habitación"
                    value={selectedUser.room?.name ?? "Sin asignar"}
                    subValue={
                      selectedUser.room &&
                      ROOM_TYPE_LABELS[selectedUser.room.type as RoomType]
                    }
                  />
                </div>
              </div>

              {/* Health & Emergencies */}
              <div className="space-y-4">
                <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2">
                  Salud y Emergencia
                </h4>
                <div className="bg-white border border-gray-100 rounded-[2rem] p-6 space-y-6 shadow-sm">
                  <div className="grid grid-cols-2 gap-6">
                    <InfoItem
                      label="Contacto Emergencia"
                      value={
                        selectedUser.emergencyContact?.name || "No registrado"
                      }
                      subValue={selectedUser.emergencyContact?.phone}
                    />
                    <InfoItem
                      label="Alergias / Padecimientos"
                      value={selectedUser.healthInfo?.allergies || "Ninguna"}
                      subValue={
                        selectedUser.healthInfo?.conditions !== "Ninguna"
                          ? selectedUser.healthInfo?.conditions
                          : undefined
                      }
                    />
                  </div>
                  <InfoItem
                    label="Medicamentos"
                    value={selectedUser.healthInfo?.medications || "Ninguno"}
                  />
                </div>
              </div>
            </div>

            <AttendeePaymentsSection
              userId={selectedUser.id}
              payments={selectedUser.payments ?? []}
              onChanged={() => router.refresh()}
            />

            {/* Documents Section */}
            <div className="space-y-4 pb-4">
              <h4 className="text-[10px] font-black text-primary uppercase tracking-[0.2em] ml-2">
                Documentación Legal
              </h4>
              <div className="grid grid-cols-1 gap-4">
                <div className="bg-gray-50 rounded-[2.5rem] p-2 border border-gray-100 aspect-video relative group overflow-hidden shadow-inner">
                  {selectedUser.documentUrl ? (
                    <>
                      {selectedUser.documentUrl
                        .toLowerCase()
                        .endsWith(".pdf") ? (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-white rounded-[2.2rem]">
                          <FileText size={48} className="text-primary mb-2" />
                          <span className="text-[10px] font-black uppercase text-gray-400 tracking-widest">
                            Ver PDF
                          </span>
                        </div>
                      ) : (
                        <img
                          src={selectedUser.documentUrl}
                          className="w-full h-full object-contain bg-white rounded-[2.2rem]"
                          alt="Documento"
                        />
                      )}
                      <a
                        href={selectedUser.documentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute inset-0 bg-secondary/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all duration-300 backdrop-blur-sm"
                      >
                        <Button
                          variant="primary"
                          size="sm"
                          className="rounded-xl font-black uppercase text-[10px] tracking-widest px-8"
                        >
                          <ExternalLink size={14} className="mr-2" /> Ampliar
                          Identificación
                        </Button>
                      </a>
                    </>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-white rounded-[2.2rem] border-2 border-dashed border-gray-200">
                      <AlertCircle size={40} className="text-gray-200 mb-2" />
                      <span className="text-[10px] font-black uppercase text-gray-300 tracking-widest">
                        Pendiente
                      </span>
                    </div>
                  )}
                </div>

                <WriteOnly>
                  <label
                    className={cn(
                      "w-full flex items-center justify-center gap-4 h-20 bg-white border-2 border-dashed rounded-[2rem] cursor-pointer hover:bg-primary/5 transition-all group",
                      isUploading
                        ? "border-primary animate-pulse"
                        : "border-gray-200 hover:border-primary/30",
                    )}
                  >
                    {isUploading ? (
                      <span className="text-[10px] font-black text-primary uppercase tracking-widest">
                        Subiendo Archivo...
                      </span>
                    ) : (
                      <>
                        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                          <Upload size={20} />
                        </div>
                        <div className="text-left">
                          <p className="text-[10px] font-black text-secondary uppercase tracking-widest">
                            {selectedUser.age < 18
                              ? "Cargar Responsiva"
                              : "Cargar Identificación"}
                          </p>
                          <p className="text-[8px] font-bold text-gray-400 uppercase mt-0.5">
                            Formatos JPG, PNG o PDF
                          </p>
                        </div>
                      </>
                    )}
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={handleUploadResponsiva}
                      disabled={isUploading}
                    />
                  </label>
                </WriteOnly>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      <PasswordResetModal
        person={selectedUser}
        isOpen={showPasswordResetModal}
        onClose={() => setShowPasswordResetModal(false)}
      />
    </div>
  );
}

// Marca a quien ya pasó por el escáner de la entrada. Sin `showTime` es sólo la
// palomita de la lista.
function CheckInBadge({
  checkedInAt,
  showTime = false,
}: {
  checkedInAt: Date | string;
  showTime?: boolean;
}) {
  const time = new Date(checkedInAt).toLocaleString("es-MX", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Mexico_City",
  });
  const label = `Check-in: ${time}`;
  if (!showTime) {
    return (
      <span role="img" aria-label={label} title={label} className="shrink-0">
        <CheckCircle2 size={16} className="text-green-600" />
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 shrink-0 rounded-full bg-green-50 border border-green-200 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-green-700">
      <DoorOpen size={12} aria-hidden="true" /> Check-in • {time}
    </span>
  );
}
