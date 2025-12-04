import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  UnauthorizedException
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Request } from "express";
import { PrismaService } from "nestjs-prisma";
import { RedisService } from "src/modules/redis/redis.service";

//without subscription plan
@Injectable()
export class SuperAdminGuardWithoutPermission implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
    private redisService: RedisService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const token = this.extractTokenFromHeader(request);
    
    if (!token) throw new UnauthorizedException();

    try {
      await this.jwtService.verifyAsync(token, {
        secret: process.env.JWT_SECRET,
        ignoreExpiration: false
      });

      let userInfo = null;

      const hasData = null;

      if (hasData) userInfo = hasData;
      else {
        userInfo = await this.validateUser(token);
        if (userInfo) {
          await this.redisService.saveUserDataByToken(token, userInfo);
        }
      }

      if (!userInfo) throw Error("Forbidden");

      request["user"] = userInfo;
    } catch (error) {
      const errorObj = {
        message: "Forbidden",
        responseCode: 4001,
        success: false
      };

      if (error.message === "invalid signature") {
        errorObj.responseCode = 4002;
      }

      throw new HttpException(errorObj, 403);
    }
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(" ") ?? [];
    return type === "Bearer" ? token : undefined;
  }

  async validateUser(token: string) {
    const tokenDoc = await this.prisma.tokens.findFirst({
      where: {
        token,
        type: "ACCESS",
        blacklisted: false
      },
      select: {
        user_id: true,
        expires: true
      }
    });

    if (!tokenDoc) return false;

    const user = await this.prisma.super_admin.findFirst({
      where: {
        id: Number(tokenDoc.user_id),
        status: "ACTIVE"
      },
      select: {
        id: true,
        // uid: true,
        email: true,
        status: true,
        // agency_id: true,
        // team_id: true,
        // parent_id: true,
        // api_key: true
      }
    });

    if (!user) return false;

    return {
      ...user,
      // has_package: !!hasPackage,
      // workspace_id: tokenDoc?.workspace_id
    };
  }
}
