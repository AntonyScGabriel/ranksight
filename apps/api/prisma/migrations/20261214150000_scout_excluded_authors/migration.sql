-- Recherche de clips : auteurs exclus pour toujours (caméra sur leurs clips, créateurs connus) et identifiant d'auteur
-- des clips repérés (dernier élément de l'adresse de la chaîne ou du profil, en minuscules). Ajouts uniquement.
CREATE TYPE "ScoutExcludeReason" AS ENUM ('CAMERA', 'KNOWN', 'OTHER');

ALTER TABLE "scout_candidates" ADD COLUMN "author_key" VARCHAR(100);

UPDATE "scout_candidates" SET "author_key" = left(lower(regexp_replace("author_url", '^.*/', '')), 100);

CREATE INDEX "scout_candidates_source_author_key_idx" ON "scout_candidates"("source", "author_key");

CREATE TABLE "scout_excluded_authors" (
    "id" UUID NOT NULL,
    "source" "ScoutSource" NOT NULL,
    "author_key" VARCHAR(100) NOT NULL,
    "author_name" VARCHAR(100) NOT NULL,
    "reason" "ScoutExcludeReason" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "scout_excluded_authors_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "scout_excluded_authors_source_author_key_key" ON "scout_excluded_authors"("source", "author_key");
