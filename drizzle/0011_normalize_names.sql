-- Nombres escritos con letras "decorativas" (p. ej. 𝐃𝐚𝐧𝐭𝐞): se pasan a letras
-- normales para que se vean igual que los demás y se puedan buscar
UPDATE "users"
SET "first_name" = normalize("first_name", NFKC),
  "last_name" = normalize("last_name", NFKC)
WHERE "first_name" IS NOT NFKC NORMALIZED OR "last_name" IS NOT NFKC NORMALIZED;
