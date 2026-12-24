import { redirect } from "next/navigation";
import { getSessionUser } from "@/app/actions/auth";
import { isAdminRole } from "@/lib/roles";

export default async function AdminPage() {
  const user = await getSessionUser();

  if (!user) {
    redirect("/auth/login");
  }

  if (!isAdminRole(user.role)) {
    redirect("/dashboard");
  }

  redirect("/admin/dashboard");
}
