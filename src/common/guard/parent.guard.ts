import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from "@nestjs/common";

@Injectable()
export class ParentGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user || user.parent_id !== null) {
      throw new UnauthorizedException("PARENT_PERMISSION_MESSAGE");
    }

    return user;
  }
}
