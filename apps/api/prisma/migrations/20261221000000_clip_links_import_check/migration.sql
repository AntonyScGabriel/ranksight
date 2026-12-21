-- Clips à lien : vérification de disponibilité chez YouTube / Medal (vidéo supprimée, privée ou plus intégrable) et
-- crédit de l'auteur pour les vidéos importées directement par l'équipe. Recherche de clips : source YouTube et statut
-- « importé ». Ajouts uniquement.
ALTER TYPE "ScoutSource" ADD VALUE 'YOUTUBE';
ALTER TYPE "ScoutStatus" ADD VALUE 'IMPORTED';

ALTER TABLE "clips" ADD COLUMN "link_checked_at" TIMESTAMP(3),
ADD COLUMN "link_unavailable_at" TIMESTAMP(3),
ADD COLUMN "credit_name" VARCHAR(100),
ADD COLUMN "credit_url" VARCHAR(300);

CREATE INDEX "clips_link_provider_link_checked_at_idx" ON "clips"("link_provider", "link_checked_at");
