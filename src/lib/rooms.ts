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

// Las habitaciones de hotel son mixtas
export function isMixedRoom(type: RoomType) {
  return type.startsWith("habitacion_");
}

// Fuera del hotel, hombres y mujeres no comparten habitación: una reservada solo
// admite a ese sexo y, sin reserva, lo marcan sus ocupantes. Sin habitación
// (room null) se revisa que las personas puedan ir juntas.
export function fitsRoom(
  gender: Gender,
  room: { type: RoomType; restriction: RoomRestriction | null } | null,
  occupants: Gender[],
) {
  if (room && isMixedRoom(room.type)) return true;
  const restriction = room?.restriction;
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
