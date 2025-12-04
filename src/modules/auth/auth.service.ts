import { Injectable, NotFoundException } from "@nestjs/common";
import bcrypt from "bcrypt";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { PrismaService } from "nestjs-prisma";

import {
  TOKEN_TYPE__REFRESH,
} from "@/config/constant";
import { AutoRechargeStatus, PackageStatus, Prisma, YesNo } from "@prisma/client";
import {
  returnError,
  returnSuccess
} from "../../common/helpers/response-handler.helper";
import { RedisService } from "../redis/redis.service";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { TokenService } from "./token.service";
import { VerificationCodeService } from "./verification.service";
import { ForceLoginUserDto, LoginUserDto } from "./dto/login-user.dto";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { hashPasswordDto, registerUserDto } from "./dto/register-user.dto";
import { UserService } from "../user/user.service";
import { UserDto } from "../user/dto/user.dto";
import { generateRandomPassword } from "@/common/custom/generate-password";
import { EmailService } from "../email/email.service";
import { SendVerificationCodeDto, VerifyVerificationCodeDto } from "./dto/verify-registration.dto";
import { randomBytes } from "crypto";

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly tokenService: TokenService,
    private readonly prisma: PrismaService,
    private readonly verificationService: VerificationCodeService,
    private readonly redisService: RedisService,
    private readonly emailService: EmailService,
    @InjectPinoLogger(AuthService.name)
    private readonly logger: PinoLogger

  ) { }

  async register(registerUser: registerUserDto) {

    try {
    
      const { email, password, firstName, lastName, team_name, package_id } = registerUser;

      // 1. Check if email already exists

      let existingUser = await this.prisma.user.findUnique({
        where: { email },
      });

      let existingUserPackage = null;

      if (existingUser) {

        existingUserPackage = await this.prisma.userPackage.findFirst({
          where: {
            userId: existingUser.id,
          }
        });

        if (existingUserPackage) {
          throw new Error("Email already exists");
        }

      }

      // 2. Get role
      const role = await this.prisma.role.findFirst({
        where: { name: "Administrator" },
      });

      if (!role) {
        throw new Error("Administrator role not found");
      }

      // 3. Hash password
      const hashedPassword = await bcrypt.hash(password, 10);

      // 4. Run as atomic transaction
      const result = await this.prisma.$transaction(async (tx) => {

        if (existingUser) {
          // Create selected package for existing user
          const selectedPackage = await tx.selectedPackage.create({
            data: {
              userId: existingUser.id,
              teamId: existingUser.teamId,
              packageId: package_id,
              status: PackageStatus.ACTIVE,
              createdAt: new Date(),
              updatedAt: new Date()
            }
          });

          // Here need to update user details too
          existingUser = await tx.user.update({
            where: { id: existingUser.id },
            data: {
              firstName: firstName || existingUser.firstName,
              lastName: lastName || existingUser.lastName,
              password: hashedPassword,
              rawPassword: password,
              status: "ACTIVE",
              roleId: role.id,
            }
          });

          return {
            user: existingUser,
            team: { id: existingUser.teamId },
            package: selectedPackage
          };

        }

        // 4.1 Create user without teamId (team will be created after this)
        const createdUser = await tx.user.create({
          data: {
            email,
            password: hashedPassword,
            rawPassword: password,
            firstName: firstName || '',
            lastName: lastName || '',
            autoRechargeAmount: 25,
            minimumCreditThreshold: 10,
            autoRecharge: AutoRechargeStatus.YES,
            roleId: role.id,
            currentCreditAmount: new Prisma.Decimal(0),
            phone: registerUser.phone_number || '',
          },
        });

        // 4.2 Create team with ownerId
        const createdTeam = await tx.team.create({
          data: {
            name: team_name || `${firstName}'s Team`,
            ownerId: createdUser.id,
          },
        });

        // 4.3 Update user with teamId
        const updatedUser = await tx.user.update({
          where: { id: createdUser.id },
          data: {
            teamId: createdTeam.id,
          },
        });

        const selectedPackage = await tx.selectedPackage.create({
          data: {
            userId: updatedUser.id,
            teamId: createdTeam.id,
            packageId: package_id,
            status: PackageStatus.ACTIVE,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });

        return {
          user: updatedUser,
          team: createdTeam,
          package: selectedPackage
        };

      });

      console.log('result.user', result.user);
      console.log('result.team', result.team);
      console.log('result.package', result.package);

      return {
        success: true,
        message: 'User registered successfully',
        userId: result.user.id,
        teamId: result.team.id,
        packageId: package_id
      };

    } catch (error) {
      this.logger.error(error);
      return returnError(500, error?.message || "Failed to register user");
    }
  }

  async forceLogin(loginUser: ForceLoginUserDto) {
    try {
      const userRes = await this.loginWithEmail(loginUser);
      if (userRes.responseCode !== 200) return userRes;

      const userData = {
        ...userRes.data
      };

      let userPackage = null;

      console.log('userData ', userData);

      if (userData?.role?.name?.toLowerCase() === 'administrator') {
        userPackage = await this.prisma.userPackage.findFirst({
          where: {
            userId: userData.id
          }
        });

        if (!userPackage) {
          console.log('No user package found');
          // Handle the case when it's not found, e.g.:
          return returnError(400, 'No user package found');
        }
      }

      console.log('userPackage ', userPackage);

      const tokens = await this.tokenService.createAndDeleteAuthTokens(userData, userData.oldToken?.user_id);

      // const profile = await this.userService.myProfile(userData);

      return returnSuccess(200, "USER_LOGIN_SUCCESS", {
        ...tokens,
        user: userData,
        ...(userPackage ? { userPackage } : {})
      });

    } catch (error) {
      this.logger.error(error);
      return returnError(500, error?.message || "USER_LOGIN_FAILED");
    }
  }


  async login(loginUser: LoginUserDto) {
    try {
      const userRes = await this.loginWithEmailPassword(loginUser);
      if (userRes.responseCode !== 200) return userRes;

      const userData = {
        ...userRes.data
      };

      let userPackage = null;

      if (userData?.role?.name?.toLowerCase() === 'administrator') {
        userPackage = await this.prisma.userPackage.findFirst({
          where: {
            userId: userData.id
          }
        });

        if (!userPackage) {
          console.log('No user package found');
          // Handle the case when it's not found, e.g.:
          return returnError(400, 'No user package found');
        }
      }

      const tokens = await this.tokenService.createAndDeleteAuthTokens(userData, userData.oldToken?.user_id);

      // const profile = await this.userService.myProfile(userData);

      return returnSuccess(200, "USER_LOGIN_SUCCESS", {
        ...tokens,
        user: userData,
        ...(userPackage ? { userPackage } : {})
      });

    } catch (error) {
      this.logger.error(error);
      return returnError(500, error?.message || "USER_LOGIN_FAILED");
    }
  }

  async loginWithEmail(loginUser: ForceLoginUserDto) {

    try {
      let where: Prisma.UserWhereInput = {
        email: loginUser.email,
      };

      const user = await this.prisma.user.findFirst({
        where,
        select: {
          id: true,
          email: true,
          password: true,
          parentId: true,
          teamId: true,
          currentCreditAmount: true,
          firstName: true,
          lastName: true,
          status: true,
          roleId: true,
          role: true,
          isEmailVerified: true
        }
      });

      if (!user) {
        return returnError(401, "INVALID_USERNAME_OR_PASSWORD");
      }

      const oldToken = await this.prisma.token.findFirst({ where: { user_id: user.id } });

      if (user.status === "PENDING") {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { status: "NEED_TO_RESET_CREDENTIAL" }
        });
        user.status = "NEED_TO_RESET_CREDENTIAL"; // Update local object too
      }

      delete user.password;

      return returnSuccess(200, "LOGIN_SUCCESS", { ...user, oldToken: (oldToken ?? null) });
    } catch (e) {
      this.logger.error(e);
      return returnError(500, "SOMETHING_WENT_WRONG");
    }

  }

  async loginWithEmailPassword(loginUser: LoginUserDto) {
    try {
      let where: Prisma.UserWhereInput = {
        email: loginUser.email,
      };

      const user = await this.prisma.user.findFirst({
        where,
        select: {
          id: true,
          email: true,
          password: true,
          parentId: true,
          teamId: true,
          currentCreditAmount: true,
          firstName: true,
          lastName: true,
          status: true,
          roleId: true,
          role: true,
          isEmailVerified: true
        }
      });

      if (!user) {
        return returnError(401, "INVALID_USERNAME_OR_PASSWORD");
      }
      if (user.status === 'DEACTIVATE_ACC_REQUESTED') {
        return returnError(403, "Your Account is temporarily deactivated. Please contact with support!");
      }

      if (user.status === 'CANCEL_SUB_REQUESTED') {
        return returnError(403, "Your Account is in process of cancellation. Please contact with support!");
      }

      const blockedStatuses = ['DELETED', 'CANCEL_SUB_REQUESTED', 'INACTIVE', 'DEACTIVATE_ACC_REQUESTED'];
      if (blockedStatuses.includes(user.status)) {
        return returnError(403, `INVALID_USER`);
      }

      const oldToken = await this.prisma.token.findFirst({ where: { user_id: user.id } });


      const isPasswordValid = await bcrypt.compare(
        loginUser.password,
        user.password || ""
      );

      if (!isPasswordValid) {
        return returnError(401, "INVALID_USERNAME_OR_PASSWORD");
      }

      if (user.status === "PENDING") {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { status: "NEED_TO_RESET_CREDENTIAL" }
        });
        user.status = "NEED_TO_RESET_CREDENTIAL"; // Update local object too
      }

      delete user.password;

      return returnSuccess(200, "LOGIN_SUCCESS", { ...user, oldToken: (oldToken ?? null) });
    } catch (e) {
      this.logger.error(e);
      return returnError(500, "SOMETHING_WENT_WRONG");
    }
  }

  async sendResetLink(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new NotFoundException("No user found with this email");

    const tempPassword = generateRandomPassword();
    console.log("Generated Password:", tempPassword);

    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    const emailSendSuccess = await this.emailService.sendEmail({
      to: user.email,
      subject: 'Password Reset Request!',
      body: `
      <p>Hello ${user.firstName},</p>
      <p>Your new login password is: <strong>${tempPassword}</strong></p>
      <p>
        <a href="https://app.voicetotal.com/signin" target="_blank" style="display:inline-block;padding:10px 15px;background:#0052cc;color:white;text-decoration:none;border-radius:4px;">
          Log In to Your Account
        </a>
      </p>
      <br/>
      <p>Best regards,</p>
      <p>VoiceTotal Notification System</p>
    `,
      user_id: BigInt(user.id),
      team_id: BigInt(user.teamId),
    });

    console.log("emailSendSuccess:", emailSendSuccess);

    if (emailSendSuccess) {
      const updatedUser = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          password: hashedPassword,
          rawPassword: tempPassword
        }
      });
      console.log("updatedUser:", updatedUser);
    }

    return returnSuccess(200, "Reset password has been sent to your email");
  }

  async changePassword(
    loggedUser: UserDto,
    changePasswordDto: ChangePasswordDto,
    headers: any
  ) {
    const user = await this.prisma.user.findFirst({
      where: {
        id: loggedUser.id,
        OR: [
          { status: 'NEED_TO_RESET_CREDENTIAL' },
          { status: 'ACTIVE' }
        ]
      },
      select: {
        id: true,
        password: true
      }
    });

    if (!user) {
      return returnError(404, "USERS_NOT_FOUND");
    }
    const { old_password, new_password } = changePasswordDto;

    const isPasswordValid = await bcrypt.compare(old_password, user.password);

    if (!isPasswordValid) {
      return returnError(400, "WRONG_OLD_PASSWORD");
    }
    if (old_password === new_password) {
      return returnError(400, "PLEASE_ENTER_NEW_PASSWORD");
    }

    await this.prisma.user.update({
      where: {
        id: user.id
      },
      data: {
        password: await bcrypt.hash(new_password, 8),
        rawPassword: new_password,
        status: "ACTIVE"
      }
    });

    const [type, token] = headers.authorization?.split(" ") ?? [];
    this.removeAllLoginUserSessions(user.id, token);

    return returnSuccess(200, "PASSWORD_UPDATED_SUCCESS");
  }

  async removeAllLoginUserSessions(userId: bigint, token: any) {
    await this.prisma.token.deleteMany({
      where: {
        user_id: userId,
        token: { not: token }
      }
    });
  }

  async hashPassword(dto: hashPasswordDto) {
    const hashedPassword = await bcrypt.hash(dto.password, 10);
    return hashedPassword;
  }

  async sendVerificationCode(user: UserDto) {
    const userData = await this.prisma.user.findUnique({
      where: {
        email: user.email,
        status: "ACTIVE",
        isEmailVerified: YesNo.NO
      }, select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
      }
    })

    if (!userData) {
      return returnError(404, "USERS_NOT_FOUND");
    }

    const verificationCode = await this.generateOTP(6);
    console.log("verificationCode", verificationCode);

    const emailSendSuccess = await this.emailService.sendEmailWithOutVerification({
      to: user.email,
      subject: 'Verification Code',
      body: `
        <p>Hello ${userData.firstName}  ${userData.lastName},</p>
        <p>Your verification code is: <strong>${verificationCode}</strong></p>
        <br/>
        <p>Best regards,</p>
        <p>VoiceTotal</p>
      `,
      user_id: BigInt(user.id),
      team_id: BigInt(user.teamId),
    });

    console.log("emailSendSuccess", emailSendSuccess);

    if (emailSendSuccess) {
      const existingToken = await this.prisma.token.findFirst({
        where: {
          user_id: user.id,
          type: "VERIFICATION_CODE"
        }
      });

      const expiryDate = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

      if (existingToken) {
        const updatedToken = await this.prisma.token.update({
          where: { id: existingToken.id },
          data: {
            token: verificationCode,
            expires: expiryDate,
            blacklisted: false
          },
        });
        console.log("updatedToken", updatedToken);
      } else {
        const createdToken = await this.prisma.token.create({
          data: {
            user_id: user.id,
            type: "VERIFICATION_CODE",
            token: verificationCode,
            expires: expiryDate,
            blacklisted: false
          },
        });
        console.log("createdToken", createdToken);
      }
    }

    return returnSuccess(200, "Verification code has been sent to your email");
  }

  async verifyVerificationCode(dto: VerifyVerificationCodeDto, user: UserDto) {
    const tokenData = await this.prisma.token.findFirst({
      where: {
        user_id: user.id,
        type: "VERIFICATION_CODE",
        blacklisted: false,
      }
    })

    console.log("tokenData=========", tokenData.token);
    console.log("dto.code==========", dto.code);

    if (!tokenData) {
      return returnError(404, "VERIFICATION_CODE_NOT_FOUND");
    }

    const now = new Date();

    if (tokenData.expires && tokenData.expires < now) {
      return returnError(400, "VERIFICATION_CODE_EXPIRED");
    }

    if (tokenData.token !== dto.code) {
      return returnError(400, "WRONG_VERIFICATION_CODE");
    }

    // ✅ Mark user as verified
    await this.prisma.user.update({
      where: {
        id: user.id,
        status: "ACTIVE",
      },
      data: {
        isEmailVerified: YesNo.YES,
      },
    });

    // ✅ Invalidate the token (delete or blacklist)
    await this.prisma.token.update({
      where: {
        id: tokenData.id,
      },
      data: {
        blacklisted: true,
      },
    });
    return returnSuccess(200, "VERIFICATION_CODE_VERIFIED");
  }

  async generateOTP(length: number = 6): Promise<string> {
    const buffer = await randomBytes(Math.ceil(length / 2));
    const OTP = buffer.toString("hex").toUpperCase().slice(0, length);
    return OTP;
  }
}
