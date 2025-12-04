import { Injectable } from "@nestjs/common";
// import { Prisma, verification_codes } from "@prisma/client";
import { randomBytes } from "crypto";
import { addMinutes } from "date-fns";

import {
  TEMPLATE_TYPE__NEW_USER_CONFIRMATION,
  TEMPLATE_TYPE__USER_RESET_PASSWORD
} from "@/common/constants/template.constants";
import { generateUid } from "@/utils/converter";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { PrismaService } from "nestjs-prisma";
import { CommonService } from "../common/common.service";
import { getBaseTemplate } from "../common/html/template";

@Injectable()
export class VerificationCodeService {
  constructor(
    private prisma: PrismaService,
    private commonService: CommonService,
    @InjectPinoLogger(VerificationCodeService.name)
    private readonly logger: PinoLogger
  ) {}

  // async sendEmailVerification(
  //   agency_id: bigint,
  //   user_id: number,
  //   name: string,
  //   toEmail: string,
  //   type: number = 1
  // ): Promise<verification_codes> {
  //   try {
  //     // await this.prisma.verification_codes.deleteMany({
  //     //   where: { user_id, type }
  //     // });

  //     const otp = await this.generateOTP();

  //     // await this.emailService.createSendQueues({
  //     //   agency_id,
  //     //   user_id: BigInt(user_id),
  //     //   to: toEmail,
  //     //   action: TEMPLATE_TYPE__NEW_USER_CONFIRMATION,
  //     //   credential_type: CredentialType.AGENCY,
  //     //   metadata: {
  //     //     user: {
  //     //       first_name: name || toEmail
  //     //     }
  //     //   }
  //     // });

  //     return await this.addVerificationCode(user_id, otp, type);
  //   } catch (error) {
  //     this.logger.error(
  //       error,
  //       agency_id,
  //       user_id,
  //       name,
  //       toEmail,
  //       "sendEmailVerification"
  //     );
  //     console.log("error", error);
  //   }
  // }

  // async sendForgetPasswordEmail(
  //   agency_id: bigint,
  //   user_id: number,
  //   name: string,
  //   toEmail: string,
  //   type: number = 1
  // ): Promise<verification_codes> {
  //   try {
  //     // await this.prisma.verification_codes.deleteMany({
  //     //   where: { user_id, type }
  //     // });

  //     // const otp = await this.generateOTP();
  //     // const logo = await this.commonService.getLogo(agency_id, user_id);
  //     // const msgBody = await this.getForgetPasswordEmailTemplate(
  //     //   otp,
  //     //   name || toEmail,
  //     //   logo
  //     // );

  //     // await this.emailService.createSendQueues({
  //     //   agency_id,
  //     //   user_id: BigInt(user_id),
  //     //   to: toEmail,
  //     //   action: TEMPLATE_TYPE__USER_RESET_PASSWORD,
  //     //   credential_type: CredentialType.AGENCY,
  //     //   metadata: {
  //     //     subject: "Reset Password",
  //     //     body: msgBody
  //     //   }
  //     // });

  //     // return await this.addVerificationCode(user_id, otp, type);
  //   } catch (error) {
  //     this.logger.error(
  //       error,
  //       agency_id,
  //       user_id,
  //       name,
  //       toEmail,
  //       "sendForgetPasswordEmail"
  //     );
  //     console.log("error", error);
  //   }
  // }

  // async addVerificationCode(
  //   user_id: number,
  //   otp: string,
  //   type: number
  // ): Promise<verification_codes> {
  //   // return await this.prisma.verification_codes.create({
  //   //   data: {
  //   //     uid: generateUid(),
  //   //     user_id,
  //   //     code: otp,
  //   //     type,
  //   //     status: 0,
  //   //     expiry_time: addMinutes(new Date(), 5) // Using date-fns to add 5 minutes
  //   //   }
  //   // });
  // }

  async generateOTP(length: number = 6): Promise<string> {
    const buffer = await randomBytes(Math.ceil(length / 2));
    const OTP = buffer.toString("hex").toUpperCase().slice(0, length);
    return OTP;
  }

  generatePassword(length: number): string {
    const charset =
      "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_-+=";
    const password = [];
    const charsetLength = charset.length;
    for (let i = 0; i < length; i++) {
      const randomIndex = Math.floor(Math.random() * charsetLength);
      password.push(charset[randomIndex]);
    }
    return password.join("").trim();
  }

  // async findOneByWhere(
  //   where: Prisma.verification_codesWhereInput
  // ): Promise<verification_codes | null> {
  //   return this.prisma.verification_codes.findFirst({ where });
  // }

  async getForgetPasswordEmailTemplate(otp, name, logo) {
    const body =
      "<h1>Reset Password</h1>\n" +
      `        <h2>Hello ${name}</h2>\n` +
      "        <p>Please enter the following OTP to reset your password.</p>\n" +
      `        <b> ${otp}</b>\n` +
      "        </div>";
    return getBaseTemplate(body, logo);
  }

  async getVerificationEmailTemplate(otp, name, logo) {
    const body =
      "<h1>Email Confirmation</h1>\n" +
      `        <h2>Hello ${name}</h2>\n` +
      "        <p>Thank you for subscribing. Please enter the following OTP to confirm your email.</p>\n" +
      `        <b> ${otp}</b>\n` +
      "        </div>";
    return getBaseTemplate(body, logo);
  }

  async getRegisterConfirmEmailTemplate(name, logo) {
    const body =
      "<h1>Email Confirmation</h1>\n" +
      `        <h2>Hello ${name}</h2>\n` +
      "        <p>Thank you for registration. Please login your account.</p>\n" +
      "        </div>";
    return getBaseTemplate(body, logo);
  }

  async getUserInvitationEmailTemplate(
    name,
    username,
    password,
    workspaceName,
    logo,
    loginUrl = "https://app.superlocalfans.com/login",
    email = "contract@superlocalfans.com"
  ) {
    if (!password) {
      const body =
        `<h1>You're Invited to ${workspaceName}!</h1>\n` +
        `        <p>Hello, ${name || username}</p>\n` +
        `        <p>You have invited you to join ${workspaceName}.</p>\n` +
        "        <p>Thank you!</p>\n";
      return getBaseTemplate(body, logo);
    }

    const body =
      `<h1>Welcome to ${workspaceName}!</h1>\n` +
      `        <h2>Hello ${username}</h2>\n` +
      `        <p>Your account has been successfully created for ${workspaceName}. Here are your login details:</p>\n` +
      `        <p><b>Username:</b> ${username}</p>\n` +
      `        <p><b>Password:</b> ${password}</p>\n` +
      `        <p>You can log in to ${workspaceName} using the following link:</p>\n` +
      `        <p><a href="${loginUrl}">${loginUrl}</a></p>\n` +
      `        <p>If you have any questions or need assistance, please contact us at ${email}.</p>\n` +
      "        <p>Thank you!</p>\n";
    return getBaseTemplate(body, logo);
  }
}
