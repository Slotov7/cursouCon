import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { DiscursivesModule } from "./discursives/discursives.module";
import { FlashcardsModule } from "./flashcards/flashcards.module";
import { HealthController } from "./health.controller";
import { KeepAliveService } from "./keep-alive.service";
import { MaterialsModule } from "./materials/materials.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ProgressModule } from "./progress/progress.module";
import { QuestionsModule } from "./questions/questions.module";
import { SimulationsModule } from "./simulations/simulations.module";
import { StudiesModule } from "./studies/studies.module";
import { StudyPlansModule } from "./study-plans/study-plans.module";
import { WorkspacesModule } from "./workspaces/workspaces.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    WorkspacesModule,
    StudyPlansModule,
    StudiesModule,
    QuestionsModule,
    SimulationsModule,
    FlashcardsModule,
    DiscursivesModule,
    MaterialsModule,
    ProgressModule,
  ],
  controllers: [HealthController],
  providers: [KeepAliveService],
})
export class AppModule {}
