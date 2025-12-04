import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Request,
  UseGuards
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { TeamService } from "./team.service";
import { UserDto } from "../user/dto/user.dto";
import { AuthGuardWithoutPermission } from "@/common/guard/auth.guard-without-permission";
import { AddTeamMemberDto } from "./dto/create-team.dto";
import { AdminTeamMemberQueryDto, BulkMemberAssignVirtualNumbersDto, DeleteTeamMemberDto, EditTeamMemberDto, GetVirtualNumbersQueryDto, MemberAssingVirtualNumberDto, MemberUnAssignVirtualNumberDto } from "./dto/edit-team.dto";
import { YesNo } from "@prisma/client";

@ApiTags("Team")
@Controller("team")
export class TeamController {
  constructor(readonly teamService: TeamService) { }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("members-list")
  async getMyTeamMembers(@Request() req: { user: UserDto }) {
    const user = req.user;
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.teamService.getTeamMembers(req.user);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("admin-members-list")
  async getAdminTeamMembers(@Request() req: { user: UserDto }, @Query() query: AdminTeamMemberQueryDto) {
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.teamService.getAdminTeamMembers(query);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get("member-virtualnumber-list")
  async getTeamMemberVirtualNumbers(
    @Request() req: { user: UserDto },
    @Query() query: GetVirtualNumbersQueryDto) {
    return this.teamService.getTeamMemberVirtualNumbers(req.user, query);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("add-member")
  async addTeamMember(
    @Request() req: { user: UserDto },
    @Body() dto: AddTeamMemberDto
  ) {
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }

    const isValid = req.user.isEmailVerified;
    if (isValid === YesNo.NO) {
      throw new BadRequestException("Please verify your email to add new member.");
    }
    return this.teamService.addMemberUnderUser(req.user, dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Put("edit-member")
  async editTeamMember(
    @Request() req: { user: UserDto },
    @Body() dto: EditTeamMemberDto
  ) {
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.teamService.editMemberUnderUser(req.user, dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Put("member-assign-virtualnumber")
  async memberAssingVirtualNumber(
    @Request() req: { user: UserDto },
    @Body() dto: MemberAssingVirtualNumberDto
  ) {
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.teamService.memberAssingVirtualNumber(req.user, dto);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Put("member-unassign-virtualnumber")
  async memberUnAssignVirtualNumber(
    @Request() req: { user: UserDto },
    @Body() dto: MemberUnAssignVirtualNumberDto
  ) {
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.teamService.memberUnAssignVirtualNumber(req.user, dto);
  }


  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Put("member-assign-virtualnumbers")
  async bulkAssignVirtualNumbers(
    @Request() req: { user: UserDto },
    @Body() dto: BulkMemberAssignVirtualNumbersDto
  ) {
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.teamService.bulkAssignVirtualNumbers(req.user, dto);
  }



  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Delete("delete-member")
  async deleteTeamMember(
    @Request() req: { user: UserDto },
    @Query() query: DeleteTeamMemberDto
  ) {
    const role = req.user.roleName;
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.teamService.teamMemberDelete(req.user, query);
  }
}
