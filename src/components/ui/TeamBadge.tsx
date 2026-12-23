import { TEAM_NAMES, type TeamId } from "@/lib/teams";
import { cn } from "@/lib/utils";

export function TeamBadge({
  team,
  className,
}: {
  team: TeamId;
  className?: string;
}) {
  return (
    <img
      src={`/teams/${team}.png`}
      alt={`Equipo ${TEAM_NAMES[team]}`}
      title={`Equipo ${TEAM_NAMES[team]}`}
      className={cn("rounded-full shrink-0 h-10 w-10", className)}
    />
  );
}
