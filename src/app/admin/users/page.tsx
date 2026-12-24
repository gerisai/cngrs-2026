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
  if ((await searchParams).view === "staff") {
    return <AdminStaffClient {...(await getStaff())} />;
  }

  const [users, localities] = await Promise.all([getUsers(), getLocalities()]);

  return <AdminUsersClient initialUsers={users} localities={localities} />;
}
