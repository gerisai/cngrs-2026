import { getTeamsBoard } from "@/app/actions/teams";
import { AdminTeamsClient } from "@/components/admin/AdminTeamsClient";

export const dynamic = "force-dynamic";

export default async function AdminTeamsPage() {
  return <AdminTeamsClient attendees={await getTeamsBoard()} />;
}
