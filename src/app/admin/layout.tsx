import { redirect } from "next/navigation";
import { getSessionUser } from "@/app/actions/auth";
import AdminLayoutClient from "@/components/admin/AdminLayoutClient";
import { canWrite, isAdminRole } from "@/lib/roles";

interface AdminLayoutProps {
  children: React.ReactNode;
}

export default async function AdminLayout({ children }: AdminLayoutProps) {
  // Server-side validation: ensure user is admin
  const user = await getSessionUser();

  if (!user) {
    redirect("/auth/login");
  }

  if (!isAdminRole(user.role)) {
    redirect("/dashboard");
  }

  if (user.passwordResetRequired) {
    redirect("/auth/change-password");
  }

  const writer = canWrite(user.role);

  const navItems = [
    {
      icon: "LayoutDashboard",
      label: "Vista General",
      href: "/admin/dashboard",
    },
    {
      icon: "ScanLine",
      label: "Escáner QR",
      href: "/admin/scanner",
    },
    {
      icon: "Users",
      label: "Asistentes",
      href: "/admin/users",
    },
    {
      icon: "BedDouble",
      label: "Habitaciones",
      href: "/admin/rooms",
    },
    {
      icon: "Shield",
      label: "Equipos",
      href: "/admin/teams",
    },
    {
      icon: "Building2",
      label: "Localidades",
      href: "/admin/localities",
    },
    {
      icon: "CreditCard",
      label: "Pagos Pendientes",
      href: "/admin/payments",
    },
    {
      icon: "Banknote",
      label: "Métodos de Pago",
      href: "/admin/payments-config",
    },
    {
      icon: "MapPin",
      label: "Gestionar Sede",
      href: "/admin/venue",
    },
    {
      icon: "Calendar",
      label: "Gestionar Agenda",
      href: "/admin/agenda",
    },
    {
      icon: "Bell",
      label: "Enviar Avisos",
      href: "/admin/notifications",
    },
    {
      icon: "MessageCircle",
      label: "Soporte",
      href: "/admin/soporte",
    },
  ];

  return (
    <AdminLayoutClient
      canWrite={writer}
      // El escáner registra llegadas: no sirve sin permiso de escritura
      navItems={navItems.filter(
        (item) => writer || item.href !== "/admin/scanner",
      )}
    >
      {children}
    </AdminLayoutClient>
  );
}
