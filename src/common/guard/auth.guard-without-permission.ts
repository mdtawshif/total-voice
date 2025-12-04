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
export class AuthGuardWithoutPermission implements CanActivate {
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

      userInfo = await this.validateUser(token);
      if (userInfo) {
         await this.redisService.saveUserDataByToken(token, userInfo);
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
    const tokenDoc = await this.prisma.token.findFirst({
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

    const user = await this.prisma.user.findFirst({
      where: {
        id: tokenDoc.user_id
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        teamId: true,
        parentId: true,
        role: true,
        currentCreditAmount : true,
        status: true,
        roleId: true,
        isEmailVerified: true
      }
    });

    if (!user) return false;

    const userPackageData = await this.prisma.userPackage.findFirst({
      where : {
        userId : user.id
      },
      select: {
        status : true
      }
    });

    const { role, ...rest } = user;

    const result = {
      ...rest,
      packageStatus: userPackageData?.status,
      roleName: role?.name // 💡 Aliased manually here
    };

    return result;
    
  }
}
