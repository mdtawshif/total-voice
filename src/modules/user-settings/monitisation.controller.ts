import {
  Body,
  Controller,
  Get,
  Post,
  Request,
  UseGuards
} from "@nestjs/common";
import { ApiBearerAuth, ApiBody, ApiTags } from "@nestjs/swagger";
import { MonitisationService } from "./monitisation.service";
import { AuthGuardWithoutPermission } from "@/common/guard/auth.guard-without-permission";
import { UserDto } from "../user/dto/user.dto";
import { UpdateMonetisationDto } from "./dto/update-monitisation.dto";

@Controller("user-settings")
@ApiTags("User Settings")
export class MonitisationController {
  constructor(private readonly monitisationService: MonitisationService) {}

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("get-monetisation")
  async getMonitisationDetails(@Request() req: { user: UserDto }) {
    {
      return this.monitisationService.getMonetisation(req.user);
    }
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("update-monetisation")
  async updateMonetisationDetails(
    @Request() req: { user: UserDto },
    @Body() dto: UpdateMonetisationDto
  ) {
    return this.monitisationService.updateMonetisation(req.user, dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("get-monetisation-for-super-admin")
  async getMonetisationDetailsForSuperAdmin(@Request() req: { user: UserDto }) {
    {
      return this.monitisationService.getMonetisationForSuperAdmin(req.user);
    }
  }
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("update-monetisation-for-super-admin")
  async updateMonetisationDetailsForSuperAdmin(
    @Request() req: { user: UserDto },
    @Body() dto: UpdateMonetisationDto
  ) {
    return this.monitisationService.updateMonetisationForSuperAdmin(req.user, dto);
  }
}
