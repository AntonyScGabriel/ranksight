-- Recherche de clips sur Twitch et Reddit (API officielles) : clips repérés et passages de la recherche.
-- Un clip repéré n'entre jamais seul dans le jeu : seul son auteur peut le proposer, avec le lien d'invitation.
CREATE TYPE "ScoutSource" AS ENUM ('TWITCH', 'REDDIT');

CREATE TYPE "ScoutStatus" AS ENUM ('NEW', 'CONTACTED', 'SUBMITTED', 'DECLINED', 'DISMISSED');

CREATE TABLE "scout_candidates" (
    "id" UUID NOT NULL,
    "source" "ScoutSource" NOT NULL,
    "external_id" VARCHAR(120) NOT NULL,
    "game_id" UUID NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "author_name" VARCHAR(100) NOT NULL,
    "author_url" VARCHAR(300) NOT NULL,
    "thumbnail_url" VARCHAR(500),
    "language" VARCHAR(10),
    "duration_sec" DOUBLE PRECISION,
    "views" INTEGER NOT NULL DEFAULT 0,
    "published_at" TIMESTAMP(3) NOT NULL,
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rank_hint" VARCHAR(40),
    "shortlisted_on" DATE,
    "status" "ScoutStatus" NOT NULL DEFAULT 'NEW',
    "invite_code" VARCHAR(64),
    "contacted_at" TIMESTAMP(3),
    "answered_at" TIMESTAMP(3),
    "clip_id" UUID,
    "note" VARCHAR(300),
    "found_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "scout_candidates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "scout_runs" (
    "id" UUID NOT NULL,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),
    "found" INTEGER NOT NULL DEFAULT 0,
    "added" INTEGER NOT NULL DEFAULT 0,
    "shortlisted" INTEGER NOT NULL DEFAULT 0,
    "errors" VARCHAR(1000),
    CONSTRAINT "scout_runs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "scout_candidates_invite_code_key" ON "scout_candidates"("invite_code");

CREATE UNIQUE INDEX "scout_candidates_clip_id_key" ON "scout_candidates"("clip_id");

CREATE INDEX "scout_candidates_status_shortlisted_on_idx" ON "scout_candidates"("status", "shortlisted_on");

CREATE UNIQUE INDEX "scout_candidates_source_external_id_key" ON "scout_candidates"("source", "external_id");

CREATE INDEX "scout_runs_started_at_idx" ON "scout_runs"("started_at" DESC);

ALTER TABLE "scout_candidates" ADD CONSTRAINT "scout_candidates_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "games"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "scout_candidates" ADD CONSTRAINT "scout_candidates_clip_id_fkey" FOREIGN KEY ("clip_id") REFERENCES "clips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
