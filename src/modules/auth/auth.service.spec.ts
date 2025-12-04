import { Test, TestingModule } from "@nestjs/testing";
import { AuthService } from "./auth.service";
import { UserService } from "../user/user.service";
import { TokenService } from "./token.service";
import { PrismaService } from "nestjs-prisma";
import { VerificationCodeService } from "./verification.service";
import { WorkspaceService } from "../workspace/workspace.service";
import { RedisService } from "../redis/redis.service";
import { AgencyService } from "../agency/agency.service";
import {
  returnError,
  returnSuccess
} from "../../common/helpers/response-handler.helper";
import { registerUserDto } from "./dto/register-user.dto";
import { LoggerModule } from "nestjs-pino";
import { logger } from "@/logger/pino.logger";
import { loginUserDto } from "./dto/login-user.dto";
import { VerifyRegistrationDto } from "./dto/verify-registration.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";
import { ResentVerificationCodeDto } from "./dto/resent-verification-code.dto";
import { UserDto } from "./dto/user-request-dto";
import { ChangePasswordDto } from "./dto/change-password.dto";
import * as bcrypt from "bcrypt";
import { AgencyForceLoginDto } from "./dto/agency-force-login.dto";

// jest.mock("bcrypt", () => ({
//   compare: jest.fn(),
//   hash: jest.fn()
// }));

describe("AuthService", () => {
  let service: AuthService;
  let userService: UserService;
  let prismaService: PrismaService;
  let verificationService: VerificationCodeService;
  let workSpaceService: WorkspaceService;
  let redisService: RedisService;
  let agencyService: AgencyService;
  let tokenService: TokenService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: UserService,
          useValue: {
            createFreeUser: jest.fn(),
            myProfile: jest.fn()
          }
        },
        {
          provide: PrismaService,
          useValue: {
            users: {
              findFirst: jest.fn(),
              update: jest.fn()
            },
            tokens: {
              findFirst: jest.fn(),
              delete: jest.fn()
            },
            workspace_users: {
              findFirst: jest.fn(),
              update: jest.fn()
            },
            agencies: {
              findFirst: jest.fn()
            },
            agency_admins: {
              findFirst: jest.fn()
            },
            teams: {
              findFirst: jest.fn()
            },
            verification_codes: {
              findFirst: jest.fn(),
              update: jest.fn()
            },
            user_current_addon_packages: {
              findFirst: jest.fn()
            },
            $transaction: jest.fn()
          }
        },
        {
          provide: VerificationCodeService,
          useValue: {
            sendForgetPasswordEmail: jest.fn()
          } // Mock implementation if needed
        },
        {
          provide: WorkspaceService,
          useValue: {
            getDefaultWorkSpaceByUserId: jest.fn()
          }
        },
        {
          provide: RedisService,
          useValue: {
            deleteUserDataByToken: jest.fn()
          }
        },
        {
          provide: AgencyService,
          useValue: {
            getMyDomain: jest.fn()
          }
        },
        {
          provide: TokenService,
          useValue: {
            createAndDeleteAuthTokens: jest.fn(),
            verifyToken: jest.fn()
          }
        }
      ],
      imports: [
        LoggerModule.forRoot({
          pinoHttp: {
            logger
          }
        })
      ]
    }).compile();

    service = module.get<AuthService>(AuthService);
    userService = module.get<UserService>(UserService);
    prismaService = module.get<PrismaService>(PrismaService);
    verificationService = module.get<VerificationCodeService>(
      VerificationCodeService
    );
    workSpaceService = module.get<WorkspaceService>(WorkspaceService);
    redisService = module.get<RedisService>(RedisService);
    agencyService = module.get<AgencyService>(AgencyService);
    tokenService = module.get<TokenService>(TokenService);
    jest.spyOn(bcrypt, "hash").mockImplementation(() => "hashed_password");
    jest.spyOn(bcrypt, "compare").mockImplementation(() => true);
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.clearAllTimers();
  });

  describe("register", () => {
    it("should successfully register a user", async () => {
      const registerUserDto: registerUserDto = {
        email: "test@example.com",
        password: "password123",
        agency_id: BigInt(1) as any,
        checkAlreadyExist: true
      };
      const mockUser = {
        id: BigInt(1),
        email: "test@example.com",
        agency_id: BigInt(1) as any,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      userService.createFreeUser = jest.fn().mockResolvedValue(mockUser);

      prismaService.$transaction = jest
        .fn()
        .mockImplementation(async (callback) => {
          const mockTransaction = {
            users: {
              create: jest.fn().mockResolvedValue(mockUser)
            }
          };
          return callback(mockTransaction);
        });

      const result = await service.register(registerUserDto);
      expect(result).toEqual(mockUser);
      expect(prismaService.$transaction).toHaveBeenCalled();
      expect(userService.createFreeUser).toHaveBeenCalledWith(
        registerUserDto,
        expect.anything()
      );
    });

    // it('should handle errors during registration', async () => {
    //   const registerUserDto: registerUserDto = {
    //     email: 'test@example.com',
    //     password: 'password123',
    //     agency_id: BigInt(1) as any,
    //     checkAlreadyExist: false
    //   };

    //   prismaService.$transaction = jest.fn().mockImplementation(async () => {
    //     throw new Error('Database Error');
    //   });

    //   const result = await service.register(registerUserDto);

    //   expect(result).toEqual(returnError(500, 'Database Error'));
    //   expect(prismaService.$transaction).toHaveBeenCalled();
    // });
  });

  describe("login", () => {
    it("should successfully login a user", async () => {
      const loginDto: loginUserDto = {
        email: "test@example.com",
        password: "password123",
        agency_id: "1",
        team_uid: "team-uid"
      };

      const mockUserRes = {
        responseCode: 200,
        data: {
          id: 1,
          uid: "user-uid",
          team_id: "team-id",
          email: "test@example.com"
        }
      };

      const mockWorkspace = { id: 1 };
      const mockTokens = {
        access: {
          token: "access-token",
          expires: new Date()
        },
        refresh: {
          token: "refresh-token",
          expires: new Date()
        }
      };
      const mockProfile = {
        data: {
          first_name: "John",
          last_name: "Doe",
          email: "test@example.com"
        }
      };

      jest
        .spyOn(service, "loginWithEmailPassword")
        .mockResolvedValue(mockUserRes);
      jest
        .spyOn(workSpaceService, "getDefaultWorkSpaceByUserId")
        .mockResolvedValue(mockWorkspace);
      jest
        .spyOn(tokenService, "createAndDeleteAuthTokens")
        .mockResolvedValue(mockTokens);
      jest
        .spyOn(userService, "myProfile")
        .mockResolvedValue(mockProfile as any);

      const result = await service.login(loginDto);

      expect(result).toEqual({
        responseCode: 200,
        message: "Successfully login user",
        data: {
          ...mockTokens,
          profile: mockProfile.data
        },
        extraData: undefined,
        success: true
      });
      expect(service.loginWithEmailPassword).toHaveBeenCalledWith(
        loginDto,
        false
      );
      expect(workSpaceService.getDefaultWorkSpaceByUserId).toHaveBeenCalledWith(
        mockUserRes.data.id
      );
      expect(tokenService.createAndDeleteAuthTokens).toHaveBeenCalledWith({
        ...mockUserRes.data,
        workspace_id: mockWorkspace.id
      });
      expect(userService.myProfile).toHaveBeenCalledWith({
        ...mockUserRes.data,
        workspace_id: mockWorkspace.id
      });
    });

    // it('should handle errors during login', async () => {
    //   const loginUserDto: loginUserDto = {
    //     email: 'test@example.com',
    //     password: 'password123',
    //     agency_id: BigInt(1) as any,
    //     team_uid: BigInt(1) as any
    //   };

    //   const userRes = {
    //     responseCode: 200,
    //     data: {
    //       id: BigInt(1),
    //     },
    //   };

    //   workSpaceService.getDefaultWorkSpaceByUserId = jest.fn().mockImplementation(async () => {
    //     throw new Error('Database Error');
    //   });

    //   const result = await service.login(loginUserDto);

    //   expect(result).toEqual(returnError(500, 'Something Went Wrong!'));
    //   expect(workSpaceService.getDefaultWorkSpaceByUserId).toHaveBeenCalledWith(userRes.data.id);
    // });
  });

  describe("refreshToken", () => {
    it("should successfully refresh token", async () => {
      const refreshTokenDto = { refresh_token: "valid-refresh-token" };
      const mockTokenDoc = {
        id: 1,
        user_id: 1,
        workspace_id: 1,
        type: "refresh",
        blacklisted: false
      };
      const mockUser = { id: 1 };
      const mockTokens = {
        access: { token: "new-access-token", expires: new Date() },
        refresh: { token: "new-refresh-token", expires: new Date() }
      };

      jest.spyOn(tokenService, "verifyToken").mockResolvedValue(mockTokenDoc);
      jest
        .spyOn(prismaService.users, "findFirst")
        .mockResolvedValue(mockUser as any);
      jest
        .spyOn(tokenService, "createAndDeleteAuthTokens")
        .mockResolvedValue(mockTokens);

      const result = await service.refreshToken(refreshTokenDto);

      expect(result).toEqual({
        responseCode: 200,
        message: "Successfully refreshed token",
        data: mockTokens,
        extraData: undefined,
        success: true
      });
    });

    it("should return an error if the refresh token is invalid", async () => {
      const refreshTokenDto = { refresh_token: "invalid-refresh-token" };

      jest.spyOn(tokenService, "verifyToken").mockResolvedValue(null);

      const result = await service.refreshToken(refreshTokenDto);

      expect(result).toEqual({
        responseCode: 401,
        message: "Authentication failed!",
        success: false
      });
    });

    it("should return an error if the user is not found", async () => {
      const refreshTokenDto = { refresh_token: "valid-refresh-token" };
      const mockTokenDoc = {
        id: 1,
        user_id: 1,
        workspace_id: 1,
        type: "refresh",
        blacklisted: false
      };

      jest.spyOn(tokenService, "verifyToken").mockResolvedValue(mockTokenDoc);
      jest.spyOn(prismaService.users, "findFirst").mockResolvedValue(null);

      const result = await service.refreshToken(refreshTokenDto);

      expect(result).toEqual({
        responseCode: 401,
        message: "Authentication failed!",
        success: false
      });
    });
  });

  describe("logout", () => {
    it("should successfully logout a user", async () => {
      const logoutDto = {
        access_token: "access-token",
        refresh_token: "refresh-token"
      };

      const mockAccessToken = {
        id: 1,
        token: "access-token",
        type: "access"
      } as any;
      const mockRefreshToken = {
        id: 2,
        token: "refresh-token",
        type: "refresh"
      } as any;

      jest
        .spyOn(prismaService.tokens, "findFirst")
        .mockResolvedValueOnce(mockAccessToken)
        .mockResolvedValueOnce(mockRefreshToken);

      jest
        .spyOn(prismaService.tokens, "delete")
        .mockResolvedValueOnce(mockAccessToken);
      jest
        .spyOn(redisService, "deleteUserDataByToken")
        .mockResolvedValueOnce(mockRefreshToken);

      const result = await service.logout(logoutDto);

      expect(result).toEqual({
        responseCode: 200,
        message: "Successfully logout",
        success: true
      });

      expect(prismaService.tokens.findFirst).toHaveBeenCalledWith({
        where: { token: logoutDto.access_token }
      });
      expect(prismaService.tokens.findFirst).toHaveBeenCalledWith({
        where: { token: logoutDto.refresh_token }
      });
      expect(prismaService.tokens.delete).toHaveBeenCalledWith({
        where: { id: mockAccessToken.id }
      });
      expect(prismaService.tokens.delete).toHaveBeenCalledWith({
        where: { id: mockRefreshToken.id }
      });
    });

    it("should not delete tokens if they are not found", async () => {
      const logoutDto = {
        access_token: "access-token",
        refresh_token: "refresh-token"
      };

      jest
        .spyOn(prismaService.tokens, "findFirst")
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      const result = await service.logout(logoutDto);

      expect(result).toEqual({
        responseCode: 200,
        message: "Successfully logout",
        data: undefined,
        extraData: undefined,
        success: true
      });

      expect(prismaService.tokens.delete).not.toHaveBeenCalled();
    });
  });

  describe("validateUser", () => {
    it("should return user data for a valid token", async () => {
      const token = "valid-token";
      const mockTokenDoc = { user_id: 1 };
      const mockUser = {
        id: 1,
        uid: "user-uid",
        email: "test@example.com"
      } as any;

      jest.spyOn(tokenService, "verifyToken").mockResolvedValue(mockTokenDoc);
      jest.spyOn(prismaService.users, "findFirst").mockResolvedValue(mockUser);

      const result = await service.validateUser(token);

      expect(result).toEqual(mockUser);
    });

    it("should return false for an invalid token", async () => {
      const token = "invalid-token";
      jest.spyOn(tokenService, "verifyToken").mockResolvedValue(null);

      const result = await service.validateUser(token);

      expect(result).toBe(false);
    });
  });

  describe("verifyUserRegistration", () => {
    it("should activate user account successfully", async () => {
      const verifyDto: VerifyRegistrationDto = {
        email: "user@example.com",
        code: "validcode",
        agency_id: "validagencyid",
        team_uid: "validteamuid"
      };

      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: "team1"
      });
      (prismaService.users.findFirst as jest.Mock).mockResolvedValue({
        id: BigInt(1),
        email: "user@example.com",
        status: "INACTIVE"
      });

      (
        prismaService.verification_codes.findFirst as jest.Mock
      ).mockResolvedValue({
        user_id: BigInt(1),
        code: "validcode",
        expiry_time: new Date(Date.now() + 10000), // Valid code
        status: 0
      });

      (prismaService.users.update as jest.Mock).mockResolvedValue({
        id: BigInt(1),
        status: "ACTIVE"
      });

      const result = await service.verifyUserRegistration(verifyDto);

      expect(result).toEqual(
        returnError(200, "Successfully activated your account.  Please log in.")
      );
    });

    it("should return error for invalid email or code", async () => {
      const verifyDto: VerifyRegistrationDto = {
        email: "user@example.com",
        code: "invalidcode",
        agency_id: "validagencyid",
        team_uid: "validteamuid"
      };

      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: "team1"
      });

      (prismaService.users.findFirst as jest.Mock).mockResolvedValue({
        id: BigInt(1),
        email: "user@example.com",
        status: "INACTIVE"
      });

      (
        prismaService.verification_codes.findFirst as jest.Mock
      ).mockResolvedValue(null); // Invalid code

      const result = await service.verifyUserRegistration(verifyDto);

      expect(result).toEqual(returnError(400, "Invalid email or code"));
    });

    it("should return error for expired code", async () => {
      const verifyDto: VerifyRegistrationDto = {
        email: "user@example.com",
        code: "validcode",
        agency_id: "validagencyid",
        team_uid: "validteamuid"
      };

      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: "team1"
      });

      (prismaService.users.findFirst as jest.Mock).mockResolvedValue({
        id: BigInt(1),
        email: "user@example.com",
        status: "INACTIVE"
      });

      (
        prismaService.verification_codes.findFirst as jest.Mock
      ).mockResolvedValue({
        user_id: BigInt(1),
        code: "validcode",
        expiry_time: new Date(Date.now() - 10000), // Expired code
        status: 0
      });

      const result = await service.verifyUserRegistration(verifyDto);

      expect(result).toEqual(
        returnError(400, "Verification code expired. Please resend code!!")
      );
    });

    it("should return message for already activated account", async () => {
      const verifyDto: VerifyRegistrationDto = {
        email: "user@example.com",
        code: "validcode",
        agency_id: "validagencyid",
        team_uid: "validteamuid"
      };

      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: "team1"
      });

      (prismaService.users.findFirst as jest.Mock).mockResolvedValue({
        id: BigInt(1),
        email: "user@example.com",
        status: "ACTIVE" // Already activated
      });

      const result = await service.verifyUserRegistration(verifyDto);

      expect(result).toEqual(
        returnError(
          200,
          "Your account has already been activated. Please log in."
        )
      );
    });
  });

  describe("forgotPassword ", () => {
    it("should send forget password email when user is found", async () => {
      // Mock getUserInfoForAuth to return valid info
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: BigInt(2)
      });

      // Mock prisma.users.findFirst to return a user
      prismaService.users.findFirst = jest.fn().mockResolvedValue({
        id: BigInt(1),
        agency_id: BigInt(1),
        first_name: "John",
        email: "john@example.com"
      });

      // Call the forgetPassword method
      const result = await service.forgetPassword({
        email: "john@example.com",
        team_uid: "team_uid",
        agency_uid: "agency_uid"
      });

      expect(prismaService.users.findFirst).toHaveBeenCalledWith({
        where: {
          email: "john@example.com",
          team_id: BigInt(2),
          agency_id: BigInt(1)
        }
      });

      expect(verificationService.sendForgetPasswordEmail).toHaveBeenCalledWith(
        BigInt(1),
        BigInt(1),
        "John",
        "john@example.com"
      );

      expect(result).toEqual({
        responseCode: 200,
        message:
          "An email has been sent to your Gmail account if it exists. Please check.",
        success: true
      });
    });

    it("should return success message when user is not found", async () => {
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: BigInt(2)
      });

      prismaService.users.findFirst = jest.fn().mockResolvedValue(null); // No user found

      const result = await service.forgetPassword({
        email: "notfound@example.com",
        team_uid: "team_uid",
        agency_uid: "agency_uid"
      });

      expect(result).toEqual({
        responseCode: 200,
        message:
          "An email has been sent to your Gmail account if it exists. Please check.",
        success: true
      });

      expect(
        verificationService.sendForgetPasswordEmail
      ).not.toHaveBeenCalled();
    });

    // it("should handle error properly", async () => {
    //   jest
    //     .spyOn(service, "getUserInfoForAuth")
    //     .mockRejectedValue(new Error("Database error"));

    //   const result = await service.forgetPassword({
    //     email: "error@example.com",
    //     team_uid: "team_uid",
    //     agency_uid: "agency_uid"
    //   });

    //   expect(result).toEqual({
    //     responseCode: 500,
    //     message: "Failed to forget password",
    //     success: false
    //   });
    // });
  });
  describe("verifyForgetPasswordCode", () => {
    it("should return success if the verification code is valid and not expired", async () => {
      // Mock getUserInfoForAuth to return valid info
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: BigInt(2)
      });

      // Mock user retrieval
      prismaService.users.findFirst = jest.fn().mockResolvedValue({
        id: BigInt(1),
        email: "john@example.com"
      });

      // Mock verification code retrieval
      prismaService.verification_codes.findFirst = jest.fn().mockResolvedValue({
        code: "valid_code",
        expiry_time: new Date(Date.now() + 60 * 60 * 1000) // 1 hour in the future
      });

      const result = await service.verifyForgetPasswordCode({
        email: "john@example.com",
        code: "valid_code",
        team_uid: "team_uid",
        agency_uid: "agency_uid",
        agency_id: "agency_id"
      });

      expect(result).toEqual({
        responseCode: 200,
        message: "Verifyed code",
        success: true
      });
    });

    it("should return error if user is not found", async () => {
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: BigInt(2)
      });

      // Mock user retrieval to return null (user not found)
      prismaService.users.findFirst = jest.fn().mockResolvedValue(null);

      const result = await service.verifyForgetPasswordCode({
        email: "notfound@example.com",
        code: "invalid_code",
        team_uid: "team_uid",
        agency_uid: "agency_uid",
        agency_id: "agency_id"
      });

      expect(result).toEqual({
        responseCode: 400,
        message: "Invalid email or code",
        success: false
      });
    });

    it("should return error if verification code is invalid", async () => {
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: BigInt(2)
      });

      // Mock user retrieval
      prismaService.users.findFirst = jest.fn().mockResolvedValue({
        id: BigInt(1),
        email: "john@example.com"
      });

      // Mock verification code retrieval to return null (invalid code)
      prismaService.verification_codes.findFirst = jest
        .fn()
        .mockResolvedValue(null);

      const result = await service.verifyForgetPasswordCode({
        email: "john@example.com",
        code: "invalid_code",
        team_uid: "team_uid",
        agency_uid: "agency_uid",
        agency_id: "agency_id"
      });

      expect(result).toEqual({
        responseCode: 400,
        message: "Invalid email or code",
        success: false
      });
    });

    it("should return error if verification code is expired", async () => {
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: BigInt(2)
      });

      // Mock user retrieval
      prismaService.users.findFirst = jest.fn().mockResolvedValue({
        id: BigInt(1),
        email: "john@example.com"
      });

      // Mock verification code retrieval with expired code
      prismaService.verification_codes.findFirst = jest.fn().mockResolvedValue({
        responseCode: "expired_code",
        expiry_time: new Date(Date.now() - 60 * 60 * 1000) // 1 hour in the past
      });

      const result = await service.verifyForgetPasswordCode({
        email: "john@example.com",
        code: "expired_code",
        team_uid: "team_uid",
        agency_uid: "agency_uid",
        agency_id: "agency_id"
      });

      expect(result).toEqual({
        responseCode: 400,
        message: "Verification code expired. Please resend code!!",
        success: false
      });
    });

    // it("should handle errors and return a 500 status", async () => {
    //   // Simulate an error
    //   jest
    //     .spyOn(service, "getUserInfoForAuth")
    //     .mockRejectedValue(new Error("Database error"));

    //   const result = await service.verifyForgetPasswordCode({
    //     email: "error@example.com",
    //     code: "error_code",
    //     team_uid: "team_uid",
    //     agency_uid: "agency_uid",
    //     agency_id: "agency_id"
    //   });

    //   expect(result).toEqual({
    //     responseCode: 500,
    //     message: "Failed to verify forget password",
    //     success: false
    //   });
    // });
  });
  describe("resetPassword", () => {
    // it('should update the password successfully', async () => {
    //   // Mock getUserInfoForAuth to return valid info
    //   jest.spyOn(service, 'getUserInfoForAuth').mockResolvedValue({
    //     agency_id: BigInt(1),
    //     team_id: BigInt(2),
    //   });

    //   // Mock user retrieval
    //   prismaService.users.findFirst = jest.fn().mockResolvedValue({
    //     id: BigInt(1),
    //     email: 'john@example.com',
    //   });

    //   // Mock verification code retrieval
    //   prismaService.verification_codes.findFirst = jest.fn().mockResolvedValue({
    //     id: BigInt(1),
    //     code: 'valid_code',
    //     status: 0,
    //   });

    //   // Mock password update
    //   prismaService.users.update = jest.fn().mockResolvedValue({
    //     id: BigInt(1),
    //     password: 'hashed_password',
    //   });

    //   // Mock verification code status update
    //   prismaService.verification_codes.update = jest.fn().mockResolvedValue({
    //     id: BigInt(1),
    //     status: 1,
    //   });

    //   const result = await service.resetPassword({
    //     email: 'john@example.com',
    //     code: 'valid_code',
    //     new_password: 'newpassword123',
    //     agency_uid: 'agency_uid',
    //     agency_id: 'agency_id',
    //     team_uid: 'team_uid',
    //   });
    //   console.log("Result", result);
    //   expect(result).toEqual({
    //     responseCode: 200,
    //     message: 'Password updated Successfully!',
    //   });
    // });

    it("should return error for invalid email or code", async () => {
      // Test data
      const resetDto: ResetPasswordDto = {
        email: "user@example.com",
        code: "invalidcode",
        new_password: "newpassword123",
        agency_id: "validagencyid",
        team_uid: "validteamuid",
        agency_uid: "validagencyuid"
      };

      // Mock Prisma service responses
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: "team1"
      });

      (prismaService.users.findFirst as jest.Mock).mockResolvedValue({
        id: BigInt(1),
        email: "user@example.com"
      });

      (
        prismaService.verification_codes.findFirst as jest.Mock
      ).mockResolvedValue(null); // Invalid code

      // Act
      const result = await service.resetPassword(resetDto);

      // Assert
      expect(result).toEqual(returnError(400, "Invalid email or code"));
    });

    it("should return error for non-existent user", async () => {
      // Test data
      const resetDto: ResetPasswordDto = {
        email: "user@example.com",
        code: "validcode",
        new_password: "newpassword123",
        agency_id: "validagencyid",
        team_uid: "validteamuid",
        agency_uid: "validagencyuid"
      };

      // Mock Prisma service responses
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue({
        agency_id: BigInt(1),
        team_id: "team1"
      });

      (prismaService.users.findFirst as jest.Mock).mockResolvedValue(null); // No user found

      // Act
      const result = await service.resetPassword(resetDto);

      // Assert
      expect(result).toEqual(returnError(400, "Invalid email or code"));
    });
  });

  // describe('changePassword', () => {
  //   it('should return 404 if user not found', async () => {
  //     // Mock user not found
  //     prismaService.users.findFirst = jest.fn().mockResolvedValue(null);

  //     const result = await service.changePassword(
  //       ({ id: 1, status: 'ACTIVE' } as unknown) as UserDto,
  //       { old_password: 'oldPass', new_password: 'newPass' } as ChangePasswordDto,
  //     );

  //     expect(result).toEqual({
  //       responseCode: 404,
  //       message: 'User Not found!',
  //       success: false,
  //     });
  //   });

  //   it('should return 400 if old password is invalid', async () => {
  //     // Mock user found with a password
  //     prismaService.users.findFirst = jest.fn().mockResolvedValue({
  //       id: 1,
  //       password: 'userPassword',
  //     });

  //     // Mock bcrypt.compare to return false (invalid old password)
  //     (bcrypt.compare as jest.Mock)= jest.fn().mockResolvedValue(false);

  //     const result = await service.changePassword(
  //       ({ id: 1, status: 'ACTIVE' } as unknown) as UserDto,
  //       { old_password: 'wrongOldPassword', new_password: 'newPass' } as ChangePasswordDto,
  //     );

  //     expect(result).toEqual({
  //       responseCode: 400,
  //       message: 'Wrong old Password!',
  //     });
  //   });

  //   it('should return 400 if old password is the same as new password', async () => {
  //     // Mock user found with a password
  //     prismaService.users.findFirst = jest.fn().mockResolvedValue({
  //       id: 1,
  //       password: 'userPassword',
  //     });

  //     const result = await service.changePassword(
  //       ({ id: 1, status: 'ACTIVE' } as unknown) as UserDto,
  //       { old_password: 'samePassword', new_password: 'samePassword' } as ChangePasswordDto,
  //     );

  //     expect(result).toEqual({
  //       responseCode: 400,
  //       message: 'Please enter new password!',
  //     });
  //   });

  //   it('should update the password successfully', async () => {
  //     // Mock user found with a password
  //     prismaService.users.findFirst = jest.fn().mockResolvedValue({
  //       id: 1,
  //       password: 'userPassword',
  //     });

  //     // Mock bcrypt.compare to return true (valid old password)
  //     (bcrypt.compare as jest.Mock)= jest.fn().mockResolvedValue(true);

  //     // Mock user password update
  //     prismaService.users.update = jest.fn().mockResolvedValue({
  //       id: 1,
  //       password: 'hashed_password',
  //     });

  //     const result = await service.changePassword(
  //       ({ id: 1, status: 'ACTIVE' } as unknown) as UserDto,
  //       { old_password: 'oldPass', new_password: 'newPass' } as ChangePasswordDto,
  //     );

  //     expect(result).toEqual({
  //       responseCode: 200,
  //       message: 'Password updated Successfully!',
  //     });
  //   });
  // });

  describe("resentVerificationCode", () => {
    it("should return success message on successful resend of verification code", async () => {
      const resentVerificationCodeDto: ResentVerificationCodeDto = {
        email: "user@example.com",
        resent_type: "registration",
        agency_uid: "agency-123",
        team_uid: "team-456"
      };

      const mockInfo = {
        agency_id: "agency-123",
        team_id: "team-456"
      } as any;

      const mockUser = {
        id: 1,
        email: resentVerificationCodeDto.email,
        agency_id: mockInfo.agency_id,
        team_id: mockInfo.team_id
      };

      const mockVerifiedCode = {
        id: 1,
        user_id: mockUser.id,
        type: 1,
        status: 0
      };

      // Mock methods
      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue(mockInfo);
      prismaService.users.findFirst = jest.fn().mockResolvedValue(mockUser);
      prismaService.verification_codes.findFirst = jest
        .fn()
        .mockResolvedValue(mockVerifiedCode);
      verificationService.sendEmailVerification = jest
        .fn()
        .mockResolvedValue(mockVerifiedCode);

      // Call the method
      const result = await service.resentVerificationCode(
        resentVerificationCodeDto
      );

      // Expected result
      const expectedResult = returnError(
        200,
        "Resent verfication code successfuly."
      );

      // Check the result
      expect(result).toEqual(expectedResult);
    });

    it("should handle no associated account found", async () => {
      const resentVerificationCodeDto: ResentVerificationCodeDto = {
        email: "user@example.com",
        resent_type: "registration",
        agency_uid: "agency-123",
        team_uid: "team-456"
      };

      const mockInfo = {
        agency_id: "agency-123",
        team_id: "team-456"
      } as any;

      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue(mockInfo);
      prismaService.users.findFirst = jest.fn().mockResolvedValue(null);

      const result = await service.resentVerificationCode(
        resentVerificationCodeDto
      );

      expect(result).toEqual(returnError(400, "No associated account found!"));
    });

    it("should handle invalid resend request", async () => {
      const resentVerificationCodeDto: ResentVerificationCodeDto = {
        email: "user@example.com",
        resent_type: "registration",
        agency_uid: "agency-123",
        team_uid: "team-456"
      };

      const mockInfo = {
        agency_id: "agency-123",
        team_id: "team-456"
      } as any;

      const mockUser = {
        id: 1,
        email: resentVerificationCodeDto.email,
        agency_id: mockInfo.agency_id,
        team_id: mockInfo.team_id
      };

      jest.spyOn(service, "getUserInfoForAuth").mockResolvedValue(mockInfo);
      prismaService.users.findFirst = jest.fn().mockResolvedValue(mockUser);
      prismaService.verification_codes.findFirst = jest
        .fn()
        .mockResolvedValue(null);

      const result = await service.resentVerificationCode(
        resentVerificationCodeDto
      );

      expect(result).toEqual(returnError(400, "Invalid resent request."));
    });
  });

  describe("getAgencyInfo", () => {
    it("should return true if both agency admin and agency are active", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "ACTIVE" };
      const mockAgency = { id: 1, status: "ACTIVE" };

      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);
      prismaService.agencies.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgency);

      const result = await service.getAgencyInfo(BigInt(1));
      expect(result).toBe(true);
    });

    it("should return false if agency admin is not found", async () => {
      prismaService.agency_admins.findFirst = jest.fn().mockResolvedValue(null);

      const result = await service.getAgencyInfo(BigInt(1));
      expect(result).toBe(false);
    });

    it("should return false if agency admin status is not active", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "INACTIVE" };
      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);

      const result = await service.getAgencyInfo(BigInt(1));
      expect(result).toBe(false);
    });

    it("should return false if agency is not found", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "ACTIVE" };
      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);
      prismaService.agencies.findFirst = jest.fn().mockResolvedValue(null);

      const result = await service.getAgencyInfo(BigInt(1));
      expect(result).toBe(false);
    });

    it("should return false if agency status is not active", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "ACTIVE" };
      const mockAgency = { id: 1, status: "INACTIVE" };

      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);
      prismaService.agencies.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgency);

      const result = await service.getAgencyInfo(BigInt(1));
      expect(result).toBe(false);
    });
  });

  describe("getUserInfoForAuth", () => {
    it("should return agency_id and team_id if both agency admin and agency are active", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "ACTIVE" };
      const mockAgency = { id: 1, status: "ACTIVE" };
      const mockTeam = { id: 1 };

      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);
      prismaService.agencies.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgency);
      prismaService.teams.findFirst = jest.fn().mockResolvedValue(mockTeam);

      const result = await service.getUserInfoForAuth("agency-uid", "team-uid");
      expect(result).toEqual({ agency_id: 1, team_id: 1 });
    });

    it("should return 404 if agency admin is not found", async () => {
      prismaService.agency_admins.findFirst = jest.fn().mockResolvedValue(null);

      const result = await service.getUserInfoForAuth("agency-uid");
      expect(result).toEqual(returnError(404, "Agency not found"));
    });

    it("should return 401 if agency admin status is not active", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "INACTIVE" };
      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);

      const result = await service.getUserInfoForAuth("agency-uid");
      expect(result).toEqual(
        returnError(401, "Your Account is Blocked. Please contact support!")
      );
    });

    it("should return 404 if agency is not found", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "ACTIVE" };
      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);
      prismaService.agencies.findFirst = jest.fn().mockResolvedValue(null);

      const result = await service.getUserInfoForAuth("agency-uid");
      expect(result).toEqual(returnError(404, "Agency not found!"));
    });

    it("should return 401 if agency status is not active", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "ACTIVE" };
      const mockAgency = { id: 1, status: "INACTIVE" };
      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);
      prismaService.agencies.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgency);

      const result = await service.getUserInfoForAuth("agency-uid");
      expect(result).toEqual(
        returnError(401, "Your Account is Blocked. Please contact support!")
      );
    });

    it("should return 404 if team is not found", async () => {
      const mockAgencyAdmin = { id: 1, agency_id: 1, status: "ACTIVE" };
      const mockAgency = { id: 1, status: "ACTIVE" };
      prismaService.agency_admins.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgencyAdmin);
      prismaService.agencies.findFirst = jest
        .fn()
        .mockResolvedValue(mockAgency);
      prismaService.teams.findFirst = jest.fn().mockResolvedValue(null);

      const result = await service.getUserInfoForAuth("agency-uid", "team-uid");
      expect(result).toEqual(returnError(404, "Invalid team info!"));
    });
  });

  describe("agencyForcelogin", () => {
    it("should return success when login is successful", async () => {
      const agencyForceLoginDto: AgencyForceLoginDto = {
        api_key: "testApiKey",
        agency_id: 1
      };
      const mockUser = { id: BigInt(1), uid: "testUid", agency_id: BigInt(1) };
      const mockWorkspace = { id: BigInt(1) };
      const mockTokens = {
        access: { token: "accessToken" },
        refresh: { token: "refreshToken" }
      };
      const mockDomain = "custom.domain.com";

      jest
        .spyOn(prismaService.users, "findFirst")
        .mockResolvedValue(mockUser as any);
      jest
        .spyOn(workSpaceService, "getDefaultWorkSpaceByUserId")
        .mockResolvedValue(mockWorkspace);
      jest
        .spyOn(tokenService, "createAndDeleteAuthTokens")
        .mockResolvedValue(mockTokens);
      jest.spyOn(agencyService, "getMyDomain").mockResolvedValue(mockDomain);

      const result = await service.agencyForcelogin(agencyForceLoginDto);

      expect(result).toEqual(
        returnSuccess(200, "success", {
          ...mockTokens,
          custom_domain: mockDomain
        })
      );
    });

    it("should return 400 if user is not found", async () => {
      const agencyForceLoginDto: AgencyForceLoginDto = {
        api_key: "testApiKey",
        agency_id: 1
      };

      jest.spyOn(prismaService.users, "findFirst").mockResolvedValue(null);

      const result = await service.agencyForcelogin(agencyForceLoginDto);

      expect(result).toEqual(returnError(400, "Invalid request."));
    });

    it("should return 400 if workspace is not found", async () => {
      const agencyForceLoginDto: AgencyForceLoginDto = {
        api_key: "testApiKey",
        agency_id: 1
      };
      const mockUser = { id: BigInt(1), uid: "testUid", agency_id: BigInt(1) };

      jest
        .spyOn(prismaService.users, "findFirst")
        .mockResolvedValue(mockUser as any);
      jest
        .spyOn(workSpaceService, "getDefaultWorkSpaceByUserId")
        .mockResolvedValue(null);

      const result = await service.agencyForcelogin(agencyForceLoginDto);

      expect(result).toEqual(returnError(400, "Invalid request."));
    });
  });

  describe("getAccessInfo", () => {
    it("should return success with access info when data is present", async () => {
      const userDto = {
        agency_id: BigInt(1),
        team_id: BigInt(1),
        id: BigInt(1)
      };
      const mockAccessInfo = {
        package_features: "Feature1, Feature2",
        validity: 365,
        is_trial_pack: false,
        trial_period: null,
        expire_date: new Date(),
        package_type: "Standard"
      };

      jest
        .spyOn(prismaService.user_current_addon_packages, "findFirst")
        .mockResolvedValue(mockAccessInfo as any);

      const result = await service.getAccessInfo(userDto);

      expect(result).toEqual(
        returnSuccess(200, "Success", {
          e_loyalty: {
            access: true,
            ...mockAccessInfo
          }
        })
      );
    });

    it("should return success with access false when no data is present", async () => {
      const userDto = {
        agency_id: BigInt(1),
        team_id: BigInt(1),
        id: BigInt(1)
      };

      jest
        .spyOn(prismaService.user_current_addon_packages, "findFirst")
        .mockResolvedValue(null);

      const result = await service.getAccessInfo(userDto);

      expect(result).toEqual(
        returnSuccess(200, "Success", {
          e_loyalty: {
            access: false
          }
        })
      );
    });
  });
});
