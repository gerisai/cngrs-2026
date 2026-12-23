import { getRoomsBoard } from "@/app/actions/rooms";
import { AdminRoomsClient } from "@/components/admin/AdminRoomsClient";

export const dynamic = "force-dynamic";

export default async function AdminRoomsPage() {
  const { rooms, attendees } = await getRoomsBoard();

  return <AdminRoomsClient rooms={rooms} attendees={attendees} />;
}
