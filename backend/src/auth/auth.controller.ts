import { Body, Controller, Get, Post, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { AuthService } from "./auth.service";
import { CurrentUser, type AuthJwtUser } from "./current-user.decorator";
import { LoginDto, RegisterDto } from "./dto/auth.dto";
import { JwtAuthGuard } from "./jwt-auth.guard";

function getCookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  const secureOverride = process.env.COOKIE_SECURE?.trim().toLowerCase();
  const secure = secureOverride === "false" ? false : secureOverride === "true" ? true : isProd;
  const sameSite: "none" | "lax" = secure && isProd ? "none" : "lax";
  return {
    httpOnly: true,
    sameSite,
    secure,
    path: "/",
  };
}

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.register(dto);
    this.setAuthCookie(res, session.accessToken);
    return { user: session.user };
  }

  @Post("login")
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response) {
    const session = await this.authService.login(dto);
    this.setAuthCookie(res, session.accessToken);
    return { user: session.user };
  }

  @Post("logout")
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie("cursoucon_token", getCookieOptions());
    return { ok: true };
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthJwtUser) {
    return this.authService.getMe(user.userId);
  }

  private setAuthCookie(res: Response, token: string): void {
    res.cookie("cursoucon_token", token, {
      ...getCookieOptions(),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }
}
