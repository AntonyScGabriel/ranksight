-- Accord de promotion enregistré par un administrateur (fondateur ou administrateur) à partir d'une preuve écrite de
-- l'accord du joueur : origine de chaque accord, date de l'accord du joueur, description et fichier de preuve.
-- Ajouts uniquement : les accords existants sont marqués comme donnés par le joueur (valeur par défaut).
CREATE TYPE "PromoConsentSource" AS ENUM ('PLAYER', 'ADMIN_RECORDED');

ALTER TABLE "promo_consent_events" ADD COLUMN "source" "PromoConsentSource" NOT NULL DEFAULT 'PLAYER',
ADD COLUMN "agreed_at" TIMESTAMP(3),
ADD COLUMN "proof_note" VARCHAR(500);

CREATE TABLE "promo_consent_proofs" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "file_name" VARCHAR(120) NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "data" BYTEA NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_consent_proofs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "promo_consent_proofs_event_id_key" ON "promo_consent_proofs"("event_id");

ALTER TABLE "promo_consent_proofs" ADD CONSTRAINT "promo_consent_proofs_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "promo_consent_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
