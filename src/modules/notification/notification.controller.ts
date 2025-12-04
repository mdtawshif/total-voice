import { Body, Controller, Get, Post, Req, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import { UserDto } from '../user/dto/user.dto';
import { AuthGuardWithoutPermission } from '@/common/guard/auth.guard-without-permission';
import { SendPaymentRenewalNotificationDto, SettingItemDto, UpdateUserSettingsDto } from './dto/create-notification.dto';
import { NotificationService } from './notification.service';

@ApiTags("Nofication")
@Controller('notification')
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService
  ) { }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post('settings')
  @ApiBody({ type: SettingItemDto, isArray: true }) // 👈 This is the key!
  async updateSettings(
    @Body() dto: SettingItemDto[],
    @Request() request: { user: UserDto },
  ) {
    return this.notificationService.createOrUpdateUserSettings(request.user, dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get('settings')
  async getSettings(@Request() request: { user: UserDto }) {
    return this.notificationService.getUserSettings(request.user);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("send-payment-renewal-notification")
  async sendPaymentRenewalNotification(@Request() request: { user: SendPaymentRenewalNotificationDto }) {
    return this.notificationService.getAndSendNotificationPaymentRenewal(request.user);
  }

  // getCallWeeklyReport
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("call-weekly-report")
  async getCallWeeklyReport(@Request() request: { user: UserDto }) {
    return this.notificationService.getCallWeeklyReport(request.user);
  }

  // getCallMonthlyReport
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("call-monthly-report")
  async getCallMonthlyReport(@Request() request: { user: UserDto }) {
    return this.notificationService.getCallMonthlyReport(request.user);
  }


  // getWeeklyProfitReport
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("weekly-profit-report")
  async getWeeklyProfitReport(@Request() request: { user: UserDto }) {
    return this.notificationService.getWeeklyProfitReport(request.user);
  }

  // getMonthlyProfitReport
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("monthly-profit-report")
  async getMonthlyProfitReport(@Request() request: { user: UserDto }) {
    return this.notificationService.getMonthlyProfitReport(request.user);
  }
}
