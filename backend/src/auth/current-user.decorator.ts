import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export type AuthJwtUser = {
  userId: string;
  email: string;
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthJwtUser => {
    const request = context.switchToHttp().getRequest<{ user: AuthJwtUser }>();
    return request.user;
  },
);
