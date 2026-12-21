-- Parrainage : parrain du joueur (lien /r/<pseudo>), date du lien et date de la récompense. Ajouts uniquement.
ALTER TABLE "users" ADD COLUMN "referred_by_id" UUID,
ADD COLUMN "referred_at" TIMESTAMP(3),
ADD COLUMN "referral_rewarded_at" TIMESTAMP(3);

CREATE INDEX "users_referred_by_id_referral_rewarded_at_idx" ON "users"("referred_by_id", "referral_rewarded_at");

ALTER TABLE "users" ADD CONSTRAINT "users_referred_by_id_fkey" FOREIGN KEY ("referred_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
