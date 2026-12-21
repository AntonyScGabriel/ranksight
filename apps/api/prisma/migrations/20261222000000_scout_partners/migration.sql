-- Streamers partenaires : demande d'accord global par message privé Twitch, et jeton Twitch d'envoi (chiffré)
CREATE TYPE "PartnerInviteStatus" AS ENUM ('SENT', 'FAILED', 'ACCEPTED', 'DECLINED');

CREATE TABLE "scout_partner_invites" (
    "id" UUID NOT NULL,
    "broadcaster_id" VARCHAR(40) NOT NULL,
    "login" VARCHAR(100) NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "language" VARCHAR(10),
    "invite_code" VARCHAR(64) NOT NULL,
    "status" "PartnerInviteStatus" NOT NULL,
    "clip_count" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(300),
    "sent_at" TIMESTAMP(3),
    "answered_at" TIMESTAMP(3),
    "imported_clips" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "scout_partner_invites_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "scout_partner_invites_broadcaster_id_key" ON "scout_partner_invites"("broadcaster_id");
CREATE UNIQUE INDEX "scout_partner_invites_invite_code_key" ON "scout_partner_invites"("invite_code");
CREATE INDEX "scout_partner_invites_login_idx" ON "scout_partner_invites"("login");

CREATE TABLE "app_secrets" (
    "key" VARCHAR(60) NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "app_secrets_pkey" PRIMARY KEY ("key")
);
