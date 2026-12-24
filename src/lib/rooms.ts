import type { rooms } from "@/db/schema";

export type RoomType = (typeof rooms.$inferSelect)["type"];

export type RoomRestriction = NonNullable<
  (typeof rooms.$inferSelect)["restriction"]
>;

export const ROOM_RESTRICTION_LABELS: Record<RoomRestriction, string> = {
  M: "Solo hombres",
  F: "Solo mujeres",
};

type Gender = "M" | "F" | "Otro";

// Hombres y mujeres nunca comparten habitación. Una habitación reservada solo
// admite a ese sexo; sin reserva, lo marcan sus ocupantes.
export function fitsRoom(
  gender: Gender,
  restriction: RoomRestriction | null,
  occupants: Gender[],
) {
  if (restriction) return gender === restriction;
  if (gender === "Otro") return true;
  return !occupants.includes(gender === "M" ? "F" : "M");
}

export const ROOM_TYPE_LABELS: Record<RoomType, string> = {
  cabana: "Cabaña",
  habitacion_suite: "Habitación Suite",
  habitacion_deluxe: "Habitación Deluxe",
  habitacion_premium: "Habitación Premium",
  modulo_campismo: "Módulo Campismo",
  modulo_ejecutivo: "Módulo Ejecutivo",
};
