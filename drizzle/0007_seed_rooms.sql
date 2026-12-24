-- Habitaciones del layout de hospedaje. Las cúpulas no se incluyen.
INSERT INTO "rooms" ("type", "name", "capacity") VALUES
  -- Cada cuarto numerado de las cabañas es para 6 personas (114 en total)
  ('cabana', 'Cabaña 1', 24),
  ('cabana', 'Cabaña 2', 24),
  ('cabana', 'Cabaña 3', 24),
  ('cabana', 'Cabaña 4', 6),
  ('cabana', 'Cabaña 5', 12),
  ('cabana', 'Cabaña 6', 24),
  ('modulo_campismo', 'Universo', 20),
  ('modulo_campismo', 'Galaxia', 20),
  ('modulo_campismo', 'Sol', 20),
  ('modulo_campismo', 'Planeta', 20),
  ('modulo_campismo', 'Luna', 20),
  ('modulo_campismo', 'Estrella', 20),
  ('modulo_campismo', 'Meteoro', 20),
  ('modulo_campismo', 'Cometa', 20),
  ('modulo_ejecutivo', 'Huizache', 20),
  ('modulo_ejecutivo', 'Jaguey', 20),
  ('modulo_ejecutivo', 'Quiote', 20),
  ('modulo_ejecutivo', 'Maguey', 20),
  ('modulo_ejecutivo', 'Penca', 20),
  ('modulo_ejecutivo', 'Agave', 20)
ON CONFLICT ("name") DO NOTHING;
--> statement-breakpoint
-- Hotel: solo se asignan las suites 23 a 30 (cama king más una individual opcional = 3 personas)
INSERT INTO "rooms" ("type", "name", "capacity")
SELECT 'habitacion_suite'::"room_type", 'Habitación Suite ' || n, 3
FROM generate_series(23, 30) AS n
ON CONFLICT ("name") DO NOTHING;
