import type { AdminStats } from "@/app/actions/admin-stats";
import { DashboardCard } from "@/components/dashboard/DashboardCard";

// Llegadas contra quienes pueden entrar (pago completado)
export function CheckInCard({ checkIn }: { checkIn: AdminStats["checkIn"] }) {
  const { arrived, expected } = checkIn;
  const pct = expected
    ? Math.min(100, Math.round((arrived / expected) * 100))
    : 0;
  return (
    <DashboardCard title="Check-in">
      <div className="space-y-3">
        <div className="flex justify-between items-baseline">
          <p className="text-3xl font-black text-secondary">
            {arrived}
            <span className="text-lg text-gray-400">/{expected}</span>
          </p>
          <p className="text-2xl font-black text-green-600">{pct}%</p>
        </div>
        <div className="h-3 rounded-full bg-gray-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-green-500 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">
          {Math.max(0, expected - arrived)} por llegar
        </p>
      </div>
    </DashboardCard>
  );
}
