import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { GAME_SLUGS, ScoutExcludeReason, ScoutImportInput, ScoutInviteCode, ScoutStatus } from "@ranksight/shared";
import { z } from "zod";
import { CurrentUser, type AuthUser } from "../../common/decorators/current-user.decorator.js";
import { Public } from "../../common/decorators/public.decorator.js";
import { Roles } from "../../common/decorators/roles.decorator.js";
import { ZodPipe } from "../../common/pipes/zod.pipe.js";
import { ScoutingService } from "./scouting.service.js";

const ListQuery = z.object({ status: ScoutStatus.default("NEW"), game: z.enum(GAME_SLUGS).optional() });
const StatusBody = z.object({
  status: z.enum(["NEW", "CONTACTED", "DECLINED", "DISMISSED"]),
  note: z.string().trim().max(300).optional(),
  /** Exclure aussi l'auteur pour toujours (avec un clip écarté) */
  excludeAuthor: ScoutExcludeReason.optional(),
});

/**
 * Recherche de clips sur Twitch, Reddit et YouTube (administrateurs) : sélection quotidienne, demande d'accord à l'auteur
 * avec un lien d'invitation, suivi des réponses. Les vidéos YouTube publiques peuvent aussi être ajoutées directement
 * (lecteur intégré de YouTube, auteur crédité).
 */
@Controller("admin/scouting")
@Roles("ADMIN")
export class ScoutingAdminController {
  constructor(private readonly scouting: ScoutingService) {}

  @Get()
  overview() {
    return this.scouting.overview();
  }

  @Get("candidates")
  list(@Query(new ZodPipe(ListQuery)) q: z.infer<typeof ListQuery>) {
    return this.scouting.list(q.status, q.game);
  }

  @Post("search")
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 3 } })
  search(@CurrentUser() user: AuthUser) {
    return this.scouting.search(true, user.sub);
  }

  @Post("candidates/:id/message")
  @HttpCode(200)
  message(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.scouting.message(id, user.sub);
  }

  @Post("candidates/:id/status")
  @HttpCode(200)
  status(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(StatusBody)) b: z.infer<typeof StatusBody>) {
    return this.scouting.setStatus(id, b.status, b.note, user.sub, b.excludeAuthor);
  }

  /** Ajout direct d'une vidéo YouTube repérée : rang vérifié, passage choisi, publiée aussitôt */
  @Post("candidates/:id/import")
  @HttpCode(200)
  import(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(ScoutImportInput)) b: ScoutImportInput) {
    return this.scouting.importCandidate(id, b, user.sub);
  }

  @Get("excluded")
  excluded() {
    return this.scouting.excludedAuthors();
  }

  @Delete("excluded/:id")
  @HttpCode(204)
  include(@CurrentUser() user: AuthUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.scouting.removeExclusion(id, user.sub);
  }
}

/** Lien d'invitation ouvert par l'auteur du clip (avant même de se connecter) */
@Controller("scouting/invitations")
@Public()
@Throttle({ default: { ttl: 60_000, limit: 30 } })
export class ScoutingInvitationController {
  constructor(private readonly scouting: ScoutingService) {}

  @Get(":code")
  invitation(@Param("code", new ZodPipe(ScoutInviteCode)) code: string) {
    return this.scouting.invitation(code);
  }
}
