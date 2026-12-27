"use client";

import * as React from "react";
import { searchAttendees } from "@/app/actions/scanner";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

type Attendee = Awaited<ReturnType<typeof searchAttendees>>[number];

export function ManualCheckIn({
  onSelect,
}: {
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<Attendee[] | null>(null);
  const [isSearching, setIsSearching] = React.useState(false);
  const [error, setError] = React.useState("");

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSearching(true);
    setError("");
    try {
      setResults(await searchAttendees(query));
    } catch {
      setResults(null);
      setError("No se pudo buscar. Revisa la conexión.");
    }
    setIsSearching(false);
  };

  const select = (attendee: Attendee) => {
    const name = `${attendee.firstName} ${attendee.lastName}`.trim();
    if (confirm(`¿Registrar la entrada de ${name}?`)) onSelect(attendee.id);
  };

  return (
    <div className="space-y-4">
      <form onSubmit={search} className="flex items-end gap-2">
        <Input
          label="Nombre o teléfono (mínimo 3 caracteres)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          minLength={3}
          required
          autoFocus
        />
        <Button type="submit" disabled={isSearching}>
          {isSearching ? "Buscando…" : "Buscar"}
        </Button>
      </form>

      {error && <p className="text-sm font-bold text-red-500">{error}</p>}
      {results?.length === 0 && (
        <p className="text-center text-sm font-bold text-gray-400">
          No se encontró a nadie.
        </p>
      )}

      <ul className="space-y-2">
        {results?.map((a) => (
          <li
            key={a.id}
            className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3"
          >
            {a.profilePhotoUrl ? (
              <img
                src={a.profilePhotoUrl}
                alt=""
                className="h-16 w-16 shrink-0 rounded-xl object-cover"
              />
            ) : (
              <div className="h-16 w-16 shrink-0 rounded-xl bg-gray-100" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black uppercase text-secondary">
                {a.firstName} {a.lastName}
              </p>
              <p className="text-xs font-bold text-gray-500">
                {a.locality} • {a.phone}
              </p>
            </div>
            {a.checkedInAt ? (
              <span className="text-[10px] font-black uppercase tracking-widest text-green-600">
                Ya entró
              </span>
            ) : a.registrationStatus !== "completado" ? (
              <span className="text-[10px] font-black uppercase tracking-widest text-red-500">
                Pago {a.registrationStatus}
              </span>
            ) : (
              <Button size="sm" onClick={() => select(a)}>
                Registrar
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
