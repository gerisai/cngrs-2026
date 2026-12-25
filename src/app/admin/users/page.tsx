import { getLocalities, getUsers } from "@/app/actions/admin";
import { getStaff } from "@/app/actions/staff";
import { AdminStaffClient } from "@/components/admin/AdminStaffClient";
import { AdminUsersClient } from "@/components/admin/AdminUsersClient";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  if (view === "staff" || view === "seguridad" || view === "ponentes") {
    // La llave evita que un panel abierto pase de una pestaña a la otra
    return <AdminStaffClient key={view} {...(await getStaff(view))} />;
  }

  const [users, localities] = await Promise.all([getUsers(), getLocalities()]);

  return <AdminUsersClient initialUsers={users} localities={localities} />;
}
