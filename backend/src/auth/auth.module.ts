import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";

export function resolveJwtSecret(secret: string | undefined, nodeEnv: string | undefined): string {
  const normalizedSecret = secret?.trim();
  const normalizedEnv = (nodeEnv || "").trim();
  if (normalizedSecret) return normalizedSecret;
  if (normalizedEnv === "development" || normalizedEnv === "test") {
    return "cursoucon-local-dev-only-secret";
  }
  throw new Error("JWT_SECRET é obrigatório em ambientes diferentes de development/test.");
}

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = resolveJwtSecret(
          config.get<string>("JWT_SECRET"),
          config.get<string>("NODE_ENV") || process.env.NODE_ENV,
        );
        return {
          secret,
          signOptions: { expiresIn: "7d" as const },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard],
  exports: [JwtModule, JwtAuthGuard],
})
export class AuthModule {}
