import type { rooms } from "@/db/schema";

export type RoomType = (typeof rooms.$inferSelect)["type"];

export const ROOM_TYPE_LABELS: Record<RoomType, string> = {
  cabana: "Cabaña",
  habitacion_suite: "Habitación Suite",
  habitacion_deluxe: "Habitación Deluxe",
  habitacion_premium: "Habitación Premium",
  modulo_campismo: "Módulo Campismo",
  modulo_ejecutivo: "Módulo Ejecutivo",
};
