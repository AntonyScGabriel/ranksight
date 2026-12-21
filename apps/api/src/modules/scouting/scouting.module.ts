import { Module } from "@nestjs/common";
import { ClipLinksModule } from "../clips/clip-links.module.js";
import { ScoutSources } from "./scout-sources.js";
import { ScoutingAdminController, ScoutingInvitationController } from "./scouting.controller.js";
import { ScoutingService } from "./scouting.service.js";

@Module({
  imports: [ClipLinksModule],
  controllers: [ScoutingAdminController, ScoutingInvitationController],
  providers: [ScoutingService, ScoutSources],
  exports: [ScoutingService],
})
export class ScoutingModule {}
