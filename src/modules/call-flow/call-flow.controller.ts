import { BadRequestException, Body, Controller, Delete, Get, Post, Put, Query, Req, Request, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CallFlowService } from "./call-flow.service";
import { AssignVirtualNumberDto, AssignVirtualNumbersDto, CreateCallFlowDto, DeleteCallFlowDto, UpdateCallFlowDto } from "./dto/create-flow.dto";
import { UserDto } from "../user/dto/user.dto";
import { AuthGuardWithoutPermission } from "@/common/guard/auth.guard-without-permission";
import { CallFlowFilterDto, CommonFilterDto } from "../common/dto/common-filter.dto";
import { YesNo } from "@prisma/client";

@Controller("call-flow")
@ApiTags("Call Flow")
export class CallFlowController {
    constructor(
        private readonly callFlowService: CallFlowService
    ) { }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Post("create")
    async createCallFlow(
        @Request() request: { user: UserDto },
        @Body() data: CreateCallFlowDto
    ) {
        const isValid = request.user.isEmailVerified;
        if (isValid === YesNo.NO) {
            throw new BadRequestException("Please verify your email to create call flow.");
        }
        console.log('data :', data);
        return this.callFlowService.createCallFlow(request.user, data);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Put("update")
    async updateCallFlow(
        @Request() request: { user: UserDto },
        @Body() data: UpdateCallFlowDto
    ) {
        const isValid = request.user.isEmailVerified ;
        if (isValid === YesNo.NO) {
            throw new BadRequestException("Please verify your email to update call flow.");
        }
        return this.callFlowService.updateCallFlow(request.user, data);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Put("assign-virtualnumber")
    async addVirtualNumber(
        @Request() request: { user: UserDto },
        @Body() data: AssignVirtualNumberDto
    ) {
        return this.callFlowService.assignVirtualNumber(request.user, data);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Put("assign-virtualnumbers")
    async addMultipleVirtualNumbers(
        @Request() request: { user: UserDto },
        @Body() data: AssignVirtualNumbersDto
    ) {
        return this.callFlowService.assignMultipleVirtualNumbers(request.user, data);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Delete("delete")
    async deleteCallFlow(
        @Request() request: { user: UserDto },
        @Query() data: DeleteCallFlowDto
    ) {
        return this.callFlowService.deleteCallFlow(request.user, data);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('list')
    async listByUser(
        @Query() filter: CallFlowFilterDto,
        @Request() req: { user: UserDto }) {
        return this.callFlowService.listCallFlowsByUser(filter, req.user);
    }


    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('name-id-list')
    async nameAndIdListByUser(
        @Request() req: { user: UserDto }) {
        return this.callFlowService.nameAndIdListByUser(req.user);
    }
}