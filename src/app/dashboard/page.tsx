import { redirect } from "next/navigation";
import { getSettings } from "@/app/actions/admin";
import { getSessionUser } from "@/app/actions/auth";
import { getUpcomingEvents } from "@/app/actions/events";
import { getPinnedNotifications } from "@/app/actions/notifications";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { isAdminRole } from "@/lib/roles";
import { installedWallets } from "@/lib/wallet";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [user, upcomingEvents, config, pinnedNotifs] = await Promise.all([
    getSessionUser(),
    getUpcomingEvents(2),
    getSettings(),
    getPinnedNotifications(),
  ]);

  if (!user) {
    redirect("/auth/login");
  }

  if (isAdminRole(user.role)) {
    redirect("/admin/dashboard");
  }

  const walletInstalled = await installedWallets(user.walletSerial);

  return (
    <DashboardClient
      user={user}
      upcomingEvents={upcomingEvents}
      config={config}
      pinnedNotifications={pinnedNotifs}
      walletEnabled={Boolean(process.env.WALLETWALLET_API_KEY)}
      walletInstalled={walletInstalled}
    />
  );
}
