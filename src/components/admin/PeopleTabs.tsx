import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "attendees", label: "Asistentes", href: "/admin/users" },
  { id: "staff", label: "Staff", href: "/admin/users?view=staff" },
  { id: "seguridad", label: "Seguridad", href: "/admin/users?view=seguridad" },
  { id: "ponentes", label: "Ponentes", href: "/admin/users?view=ponentes" },
] as const;

export function PeopleTabs({
  active,
}: {
  active: (typeof TABS)[number]["id"];
}) {
  return (
    <nav className="flex gap-2">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={tab.id === active ? "page" : undefined}
          className={cn(
            "rounded-xl px-5 py-2.5 text-xs font-black uppercase tracking-widest transition-colors",
            tab.id === active
              ? "bg-primary text-white"
              : "bg-gray-100 text-gray-500 hover:text-secondary",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
