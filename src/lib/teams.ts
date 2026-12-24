// Los equipos son fijos: se guardan como enum en users.team y su pin vive en
// public/teams/<id>.png.
export const TEAM_IDS = [
  "abraham",
  "david",
  "elias",
  "moises",
  "jose",
  "sara",
  "daniel",
  "ruth",
  "esther",
  "pablo",
  "noe",
  "isaac",
] as const;

export type TeamId = (typeof TEAM_IDS)[number];

export const TEAM_NAMES: Record<TeamId, string> = {
  abraham: "Abraham",
  david: "David",
  elias: "Elías",
  moises: "Moisés",
  jose: "José",
  sara: "Sara",
  daniel: "Daniel",
  ruth: "Ruth",
  esther: "Esther",
  pablo: "Pablo",
  noe: "Noé",
  isaac: "Isaac",
};

// Líderes de cada equipo
export const MONITORS_PER_TEAM = 2;
