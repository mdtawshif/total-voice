import { HttpModule } from "@nestjs/axios";
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { RedisModule } from "../redis/redis.module";
import { CoreController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard } from "@nestjs/throttler";
import { CommonService } from "../common/common.service";
import { TokenService } from "./token.service";
import { VerificationCodeService } from "./verification.service";
import { UserModule } from "../user/user.module";
import { EmailService } from "../email/email.service";
import { GA4Service } from "../common/ga4.service";

@Module({
  imports: [
    HttpModule,
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET || "test",
      signOptions: { expiresIn: "1h" }
    }),
    RedisModule,
    UserModule
  ],
  exports: [PassportModule],
  controllers: [CoreController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard
    },
    AuthService,
    TokenService,
    VerificationCodeService,
    CommonService,
    GA4Service,
    EmailService
  ]
})
export class AuthModule {}
