import { Module } from "@nestjs/common";
import { ScoutSources } from "./scout-sources.js";
import { ScoutingAdminController, ScoutingInvitationController } from "./scouting.controller.js";
import { ScoutingService } from "./scouting.service.js";

@Module({
  controllers: [ScoutingAdminController, ScoutingInvitationController],
  providers: [ScoutingService, ScoutSources],
  exports: [ScoutingService],
})
export class ScoutingModule {}
