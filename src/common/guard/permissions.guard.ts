import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PinoLogger } from "nestjs-pino";

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly logger: PinoLogger
  ) {
    this.logger.setContext(PermissionsGuard.name);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    //for parent user all permission are inherited
    if (user && user.parent_id === null) {
      return true;
    }

    if (!user || !user.module_for || !user.permission_value) {
      throw new UnauthorizedException(
        "You are not authorized to access this resource"
      );
    }

    const requiredPermissions = this.reflector.get<{
      module_for: string;
      permission: string;
      requiredPermissionValue: number;
    }>("permissions", context.getHandler());

    if (!requiredPermissions) {
      return true;
    }

    const { module_for, permission, requiredPermissionValue } =
      requiredPermissions;

    if (user.module_for !== module_for) {
      throw new UnauthorizedException(
        "You are not authorized to access this resource"
      );
    }

    const userPermissionValue = user.permission_value[permission];

    if (!userPermissionValue) {
      throw new UnauthorizedException(
        "You are not authorized to access this resource"
      );
    }

    //this check all required permission required in requiredPermissionValue
    //are present in userPermissionValue (7&6)=6 no need to use array comparing
    //if want to compare only one permission then
    // (userPermissionValue & requiredPermissionValue) ===0 detect (7&2 is not 0) but (8&2 is 0)
    if (
      (userPermissionValue & requiredPermissionValue) !==
      requiredPermissionValue
    ) {
      throw new UnauthorizedException(
        "You are not authorized to access this resource"
      );
    }

    return true;
  }
}

//using process
/* @Get("/user")
@UseGuards(AuthGuard, PermissionsGuard)
@PermissionsDecor({
  module_for: "USER",
  permission: "USER",
  requiredPermissionValue: 1
}) */
