import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Put,
  Query,
  Request,
  UseGuards
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { AuthGuardWithoutPermission } from "../../common/guard/auth.guard-without-permission";
import { AutoRechargeDto, AutoRechargeSettingsDto, UpdateUserProfileDto } from "./dto/update-user.dto";
import { UserService } from "./user.service";
import { ActivateUserDto, UserDto, UserQueryFilterDto, UserStatusFilter, } from "./dto/user.dto";
import { MyProfileDto } from "./dto/get-user.dto";
import { DeactivateUserDto, ReactivateUserDto } from "./dto/deactivate-user.dto";
@ApiTags("User")
@Controller("user")
export class UserController {
  constructor(private readonly userService: UserService) { }

  @ApiBearerAuth()
  @Get("my-profile")
  @UseGuards(AuthGuardWithoutPermission)
  async myProfile(@Query() user: MyProfileDto) {
    return this.userService.myProfile(user);
  }

  @ApiBearerAuth()
  @Put("update-profile")
  @UseGuards(AuthGuardWithoutPermission)
  async updateProfile(@Request() request: { user: UserDto }, @Body() dto: UpdateUserProfileDto) {
    return this.userService.updateUserProfile(request.user, dto);
  }

  @ApiBearerAuth()
  @Put("enable-auto-recharge")
  @UseGuards(AuthGuardWithoutPermission)
  async enableAutoRecharge(@Request() request: { user: UserDto }, @Body() dto: AutoRechargeDto) {
    return this.userService.enableAutoRecharge(request.user, dto);
  }


  @ApiBearerAuth()
  @Get("get-auto-recharge-info")
  @UseGuards(AuthGuardWithoutPermission)
  async getAutoRechargeInfo(@Request() request: { user: UserDto }) {
    return this.userService.getAutoRechargeInfo(request.user);
  }

  @ApiBearerAuth()
  @Get("users")
  @UseGuards(AuthGuardWithoutPermission)
  async users(@Request() request: { user: UserDto },
    @Query() filter: UserQueryFilterDto) {
    const role = request.user.roleName;
    if (role !== 'Super_Admin') {
      throw new ForbiddenException('You are not authorized to access this resource.');
    }
    return this.userService.getUsers(filter);
  }

  @ApiBearerAuth()
  @Get("admins")
  @UseGuards(AuthGuardWithoutPermission)
  async getAdmins(@Request() request: { user: UserDto }) {
    return this.userService.getAdmins(request.user);
  }

  @ApiBearerAuth()
  @Put('auto-recharge-settings')
  @UseGuards(AuthGuardWithoutPermission)
  async updateAutoRechargeSettings(
    @Request() request: { user: UserDto },
    @Body() dto: AutoRechargeSettingsDto
  ) {
    return this.userService.updateAutoRechargeSettings(request.user, dto);
  }

  @ApiBearerAuth()
  @Get('user-card-info')
  @UseGuards(AuthGuardWithoutPermission)
  async getUserCardInfo(@Request() request: { user: UserDto }) {
    return this.userService.getUserCardInfo(request.user);
  }

  @ApiBearerAuth()
  @Post('deactivate-user')
  @UseGuards(AuthGuardWithoutPermission)
  async deactivateUser(
    @Request() request: { user: UserDto },
    @Query() dto: DeactivateUserDto) {
    const role = request.user.roleName;
    if (role !== "Super_Admin") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.userService.deactivateUser(dto);
  }

  @ApiBearerAuth()
  @Put('reactivate-user')
  @UseGuards(AuthGuardWithoutPermission)
  async reactivateUser(
    @Request() request: { user: UserDto },
    @Query() dto: ReactivateUserDto) {
    const role = request.user.roleName;
    if (role !== "Super_Admin") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.userService.reactivateUser(dto);
  }

  @ApiBearerAuth()
  @Put('activate-user')
  @UseGuards(AuthGuardWithoutPermission)
  async activateUser(
    @Request() request: { user: UserDto },
    @Body() dto: ActivateUserDto,
  ) {

    return this.userService.activateUser(dto);
  }


}
