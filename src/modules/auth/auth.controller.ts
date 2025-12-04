import {
  Body,
  Controller,
  Post,
  Request,
  UseGuards
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuardWithoutPermission } from "../../common/guard/auth.guard-without-permission";
import { AuthService } from "./auth.service";
import { ChangePasswordDto, ForgotPasswordDto } from "./dto/change-password.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import { hashPasswordDto, registerUserDto } from "./dto/register-user.dto";
import { VerifyVerificationCodeDto } from "./dto/verify-registration.dto";
import { ForceLoginUserDto, LoginUserDto } from "./dto/login-user.dto";
import { UserDto } from "../user/dto/user.dto";
import { TokenService } from "./token.service";

@Controller("auth")
@ApiTags("Auth")
export class CoreController {
  constructor(
    private readonly authService: AuthService,
    private readonly tokenService: TokenService) { }

  @Post("/register")
  register(
    @Body() registerUser: registerUserDto) {
    return this.authService.register(registerUser);
  }

  @Post("/login")
  login(@Body() loginUser: LoginUserDto) {
    return this.authService.login(loginUser);
  }

  @Post("/force-login")
  forceLogin(
    @Body() loginUser: ForceLoginUserDto) {
    return this.authService.forceLogin(loginUser);
  }

  @Post("/generate-access-token-by-refresh-token")
  refreshToken(@Body() refreshToken: RefreshTokenDto) {
    return this.tokenService.generateAccessTokenFromRefreshToken(refreshToken.refresh_token);
  }

  @Post("/change-password")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  changePassword(
    @Body() changePasswordDto: ChangePasswordDto,
    @Request() request: { user: UserDto, headers: any }
  ) {
    return this.authService.changePassword(request.user, changePasswordDto, request.headers);
  }

  @Post("/forgot-password")
  forgotPassword(@Body() forgotDto: ForgotPasswordDto) {
    return this.authService.sendResetLink(forgotDto.email);
  }


  @Post("hash-password")
  hashPassword(@Body() dto: hashPasswordDto) {
    return this.authService.hashPassword(dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("send-verification-code")
  verifyRegistration(
    // @Query() dto: SendVerificationCodeDto,
    @Request() request: { user: UserDto }
  ) {
    return this.authService.sendVerificationCode(request.user);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("verify-verification-code")
  verifyVerificationCode(
    @Body() dto: VerifyVerificationCodeDto,
    @Request() request: { user: UserDto }
  ) {
    return this.authService.verifyVerificationCode(dto, request.user);
  }
}
