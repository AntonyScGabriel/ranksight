import { Module } from "@nestjs/common";
import { ClipLinkCheckService } from "./clip-link-check.service.js";
import { LinkClipsService } from "./link-clips.service.js";

/**
 * Clips à lien YouTube / Medal : vérification de disponibilité et ajout direct par l'équipe. Module à part pour être
 * utilisé à la fois par les clips, l'administration et la recherche de clips (sans dépendance circulaire).
 */
@Module({ providers: [ClipLinkCheckService, LinkClipsService], exports: [ClipLinkCheckService, LinkClipsService] })
export class ClipLinksModule {}
