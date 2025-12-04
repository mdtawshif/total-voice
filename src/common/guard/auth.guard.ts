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

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private jwtService: JwtService,
    private prisma: PrismaService,
    private redisService: RedisService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    console.log("=====================", request);
    const token = this.extractTokenFromHeader(request);

    if (!token) throw new UnauthorizedException();
    let userInfo = null;
    try {
      const decodedToken = await this.jwtService.verifyAsync(token, {
        secret: process.env.JWT_SECRET,
        ignoreExpiration: false
      });

      const hasData = await this.redisService.getUserDataByToken(token);

      if (hasData?.has_package) userInfo = hasData;
      else {
        userInfo = await this.validateUser(token);

        if (userInfo) {
          // const expiryInSeconds = decodedToken?.exp - Math.floor(Date.now() / 1000);
          // console.log("expiryInSeconds", expiryInSeconds);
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
    // it is temporary, will be removed after demo. PROMPT_USER condition
    if (userInfo?.type !== "PROMPT_USER" && !userInfo?.has_package) {
      throw new HttpException(
        {
          message: "PURCHASE_UPDATE_PACKAGE",
          responseCode: 410,
          success: false
        },
        410
      );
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
        // workspace_id: true,
        expires: true
      }
    });

    if (!tokenDoc) return false;

    const user = await this.prisma.employee.findFirst({
      where: {
        id: tokenDoc.user_id,
        status: "ACTIVE"
      },
      select: {
        id: true,
        // uid: true,
        email: true,
        // type: true,
        status: true,
        // agency_id: true,
        // team_id: true,
        // parent_id: true,
        // api_key: true
      }
    });

    // const roles = await this.prisma.roles.findFirst({
    //   where: {
    //     user_id: user.id
    //   },
    //   select: {
    //     module_for: true,
    //     module_id: true,
    //     permission_value: true
    //   }
    // });

    // if (!user) return false;

    // const agencyActive = await this.getAgencyInfo(user.agency_id);

    // if (!agencyActive) return false;

    // const hasPackage = await this.prisma.user_current_packages.findFirst({
    //   where: {
    //     team_id: user?.team_id,
    //     expire_date: { gte: new Date() }
    //   },
    //   select: {
    //     validity: true,
    //     expire_date: true
    //   }
    // });

    return {
      ...user,
      // ...roles,
      // has_package: !!hasPackage,
      // workspace_id: tokenDoc?.workspace_id
    };
  }

  async validateUserWithFeatures(token: string) {
    try {
      const userData = await this.prisma.$queryRaw`  
      SELECT
          u.id,
          u.uid,
          u.email,
          u.status,
          u.agency_id,
          u.team_id,
          MAX(t.workspace_id) AS workspace_id,
          JSON_ARRAYAGG(
              JSON_OBJECT(
                  'service', ub.service,
                  'current_balance', ub.current_balance
              )
          ) AS features
      FROM
          tokens t
      INNER JOIN
          users u ON t.user_id = u.id
      LEFT JOIN
          user_balances ub ON u.team_id = ub.team_id AND ub.status = 'ACTIVE'
      WHERE
          t.token = ${token} AND
          t.type = "ACCESS" AND
          t.blacklisted = false
      GROUP BY
          u.id,
          u.uid,
          u.email,
          u.status,
          u.agency_id,
          u.team_id;
  `;
      return userData && userData[0]?.id ? userData[0] : false;
    } catch (error) {
      console.log("error", error);
      return false;
    }
  }

  // async getAgencyInfo(agencyID: bigint) {
  //   const agencyAdmin = await this.prisma.agency_admins.findFirst({
  //     where: {
  //       id: agencyID
  //     },
  //     select: {
  //       id: true,
  //       agency_id: true,
  //       status: true
  //     }
  //   });

  //   if (!agencyAdmin) {
  //     return false;
  //   }

  //   if (agencyAdmin?.status !== "ACTIVE") {
  //     return false;
  //   }

  //   const agency = await this.prisma.agencies.findFirst({
  //     where: { id: agencyAdmin.agency_id }
  //   });

  //   if (!agency) {
  //     return false;
  //   }

  //   if (agency?.status !== "ACTIVE") {
  //     return false;
  //   }

  //   return true;
  // }
}
