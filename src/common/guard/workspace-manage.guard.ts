import { UserDto } from "@/modules/auth/dto/user-request-dto";
import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable
} from "@nestjs/common";
import { PrismaService } from "nestjs-prisma";

@Injectable()
export class WorkspaceManageGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    const hasAccess = await this.hasAccessForWorkspace({
      ...user,
      workspace_id: user.workspace_id
    });

    if (!hasAccess) {
      throw new HttpException(
        {
          message: "WORKSPACE_MANAGE_PERMISSION_MESSAGE",
          responseCode: 4002,
          success: false
        },
        403
      );
    }
    return user;
  }

  async hasAccessForWorkspace(user: UserDto) {
    if (!user) return false;

    if (!user.parent_id) return { module_for: "ALL" };

    const workspace_users = await this.prisma.workspace_users.findFirst({
      where: {
        agency_id: user.agency_id,
        team_id: user.team_id,
        user_id: user.id,
        workspace_id: user.workspace_id
      },
      select: {
        id: true
      }
    });

    if (!workspace_users) return false;

    const workspace_permission =
      await this.prisma.workspace_users_permissions.findFirst({
        where: {
          workspace_user_id: workspace_users.id
        },
        select: {
          id: true,
          module_for: true
        }
      });

    if (!workspace_permission) return false;
    if (workspace_permission?.module_for !== "ALL") return false;
    return { module_for: workspace_permission.module_for };
  }
}
