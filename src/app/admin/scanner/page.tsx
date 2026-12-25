import { redirect } from "next/navigation";
import { getSessionUser } from "@/app/actions/auth";
import { ScannerClient } from "@/components/admin/ScannerClient";
import { canWrite } from "@/lib/roles";

export default async function AdminScannerPage() {
  const user = await getSessionUser();
  if (!user || !canWrite(user.role)) redirect("/admin/dashboard");

  return <ScannerClient />;
}
