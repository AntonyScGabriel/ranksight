import { BadRequestException, ConflictException, Injectable } from "@nestjs/common";
import { CLIP_LINK_PROVIDER_LABEL, asksForRank, clipLinkHasStart, clipLinkKey, clipLinkPageUrl, rankHints, type ClipLinkProvider } from "@ranksight/shared";
import { AuditService } from "../../common/audit/audit.module.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { ClipLinkCheckService } from "./clip-link-check.service.js";

export type LinkClipInput = {
  gameId: string;
  rankId: string;
  provider: ClipLinkProvider;
  videoId: string;
  /** Début du passage joué (YouTube) ; Medal : le clip entier est lu */
  startSec: number;
  durationSec: number;
  difficulty: number;
  inGamePseudo?: string;
  proofUrl?: string;
  creditName?: string;
  creditUrl?: string;
  /** Titre déjà connu (recherche YouTube) ; sinon lu chez le fournisseur */
  title?: string;
  /** Passage d'un épisode « guess the rank » (plusieurs clips) : des rangs dans son titre ne désignent aucun clip */
  episode?: boolean;
};

/**
 * Clip à lien ajouté directement par l'équipe (vidéo publique YouTube ou Medal, sans passer par l'envoi d'un joueur) :
 * lu avec le lecteur intégré du fournisseur, jamais téléchargé ; publié aussitôt ; auteur de la vidéo crédité après la
 * réponse des joueurs. Refusé si la vidéo n'est plus en ligne ou si son titre (affiché par le lecteur) donne le rang.
 * Jamais utilisable pour la promotion sur les réseaux sociaux : seul l'auteur peut donner cet accord.
 */
@Injectable()
export class LinkClipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly links: ClipLinkCheckService,
  ) {}

  async create(actorId: string, b: LinkClipInput) {
    const rank = await this.prisma.rank.findUnique({ where: { id: b.rankId }, include: { game: { include: { ranks: { select: { tier: true, name: true } } } } } });
    if (!rank || rank.gameId !== b.gameId || !rank.game.isActive) throw new BadRequestException("Le rang n'appartient pas à ce jeu.");
    const startSec = clipLinkHasStart(b.provider) ? Math.max(0, Math.floor(b.startSec)) : 0;
    const storageKey = clipLinkKey(b.provider, b.videoId, startSec);
    if (await this.prisma.clip.findUnique({ where: { storageKey }, select: { id: true } })) {
      throw new ConflictException("Ce passage de cette vidéo est déjà dans RankGuess.");
    }
    const info = await this.links.inspect(b.provider, b.videoId);
    if (info.state === "GONE") {
      throw new BadRequestException("Cette vidéo n'est plus disponible : supprimée, privée ou intégration désactivée par son auteur.");
    }
    const title = b.title ?? info.title;
    const hints = title ? rankHints(title, rank.game.ranks.flatMap((r) => [r.tier, r.name])) : [];
    // Émission « guess the rank » dont le titre cite plusieurs rangs (« de Fer à Radiant ») : aucun clip n'est désigné
    const show = b.episode || (!!title && asksForRank(title) && hints.length >= 2);
    const hint = show ? null : hints[0];
    if (hint) {
      throw new BadRequestException(`Le titre de la vidéo (« ${title} ») donne le rang (${hint}) : il s'affiche dans le lecteur. Choisis une autre vidéo.`);
    }
    const pageUrl = clipLinkPageUrl(b.provider, b.videoId);
    const now = new Date();
    const clip = await this.prisma.clip.create({
      data: {
        gameId: b.gameId,
        rankId: b.rankId,
        uploaderId: actorId,
        reviewerId: actorId,
        reviewedAt: now,
        source: "ADMIN",
        status: "APPROVED",
        storageKey,
        linkProvider: b.provider,
        linkVideoId: b.videoId,
        linkStartSec: clipLinkHasStart(b.provider) ? startSec : null,
        linkCheckedAt: info.state === "OK" ? now : null,
        processedAt: now,
        durationSec: b.durationSec,
        difficulty: b.difficulty,
        inGamePseudo: b.inGamePseudo ?? null,
        proofUrl: b.proofUrl ?? pageUrl,
        creditName: (b.creditName ?? info.authorName ?? CLIP_LINK_PROVIDER_LABEL[b.provider]).slice(0, 100),
        creditUrl: (b.creditUrl ?? info.authorUrl ?? pageUrl).slice(0, 300),
        // Aucun accord de l'auteur : vidéo publique lue par le lecteur intégré du fournisseur
        creatorConsent: false,
      },
    });
    await this.audit.log(actorId, "clip.create_link", "clip", clip.id, { provider: b.provider, videoId: b.videoId, startSec });
    return clip;
  }
}
