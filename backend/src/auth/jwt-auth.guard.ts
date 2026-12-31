import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import type { AuthJwtUser } from "./current-user.decorator";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthJwtUser }>();
    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException("Autenticação necessária.");
    }
    try {
      const payload = await this.jwtService.verifyAsync<{ sub: string; email: string }>(token);
      request.user = { userId: payload.sub, email: payload.email };
      return true;
    } catch {
      throw new UnauthorizedException("Sessão inválida ou expirada.");
    }
  }

  private extractToken(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      return authHeader.slice(7).trim();
    }
    const cookieToken = (request.cookies as Record<string, string | undefined> | undefined)?.cursoucon_token;
    return cookieToken ?? null;
  }
}
