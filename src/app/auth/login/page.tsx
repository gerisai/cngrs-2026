import { redirect } from "next/navigation";
import { getSessionUser } from "@/app/actions/auth";
import { LoginClient } from "@/components/auth/LoginClient";
import { isAdminRole } from "@/lib/roles";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) {
    redirect(isAdminRole(user.role) ? "/admin/dashboard" : "/dashboard");
  }
  return <LoginClient />;
}
