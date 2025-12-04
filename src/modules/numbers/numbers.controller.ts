import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Post,
  Put,
  Query,
  Request,
  UseGuards
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { NumbersService } from "./numbers.service";
import {
  AddNumbersDto,
  BulkOrderVirtualNumbersDto,
  CallLogDetails,
  DeleteBulkNumberDto,
  DeleteNumberDto,
  FetchCallRecordDto,
  GetCallerInformationDto,
  GetPerformanceReportOfVirtualNumber,
  OrderTnDto,
  SearchNumbersDto,
  UpdateForwardNumberDto,
  UpdateVirtualNumberCallFlowDto,
  UpdateVirtualNumberMonitizationDto,
  VirtualNumberDetailDto
} from "./dto/createNumbers.dto";
import { UserDto } from "../user/dto/user.dto";
import { AuthGuardWithoutPermission } from "@/common/guard/auth.guard-without-permission";
import { CommonFilterDto, VirtualFilterDto } from "../common/dto/common-filter.dto";
import { AssignVirtualNumbersDto, bownloadDto, SaveS3FilePathDto } from "./dto/assignVnToFlow.dto";
import { PackageStatus, YesNo } from "@prisma/client";
import { PrismaService } from "nestjs-prisma";
import { NumbersOrderService } from "./numbers-order.service";

@Controller("virtual-number")
@ApiTags("Virtual Number")
export class NumbersController {
  constructor(private readonly prisma: PrismaService,
    private readonly numberService: NumbersService,
    private readonly numbersOrderService: NumbersOrderService) { }

  @ApiBearerAuth()
  @Get("get-virtual-numbers-by-user")
  @UseGuards(AuthGuardWithoutPermission)
  async getVirtualNumbersByUser(
    @Query() filter: VirtualFilterDto,
    @Request() req: { user: UserDto }
  ) {
    return this.numberService.getVirtualNumbers(req.user, filter);
  }

  @Get("search-numbers")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async searchNumbers(@Query() query: SearchNumbersDto,
    @Request() req: { user: UserDto }) {
    const isValid = req.user.isEmailVerified;
    if (isValid === YesNo.NO) {
      throw new BadRequestException("Please verify your email to search numbers.");
    }
    const credit = req.user.currentCreditAmount;
    console.log('credit', credit);
    // Convert to number safely
    const creditAmount = Number(credit);
    // 🔒 Validate credit balance
    if (!credit || isNaN(creditAmount) || creditAmount <= 0) {
      throw new BadRequestException("Insufficient credit to search numbers.");
    }
    const userPackageStatus = req.user.packageStatus as PackageStatus;
    console.log('userPackageStatus', userPackageStatus);

    if (!userPackageStatus) {
      throw new BadRequestException("Your current plan does not support number search.");
    }

    if (userPackageStatus === PackageStatus.TRIALING) {
      const numberCount = await this.prisma.virtualNumber.count({
        where: { userId: req.user.id }
      });
      console.log('numberCount', numberCount);
      if (numberCount > 1) {
        throw new BadRequestException("Your current plan exceeds the number search limit.");
      }
    }

    return this.numbersOrderService.searchNumbers(query);
  }

  /**
   * Check user have enough credit.
   * @param dto 
   * @param req 
   * @returns 
   */
  @Post("order-number")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async orderVirtualNumber(
    @Body() dto: OrderTnDto,
    @Request() req: { user: UserDto } // Assume a custom decorator to inject logged-in user
  ) {
    const isValid = req.user.isEmailVerified;
    if (isValid === YesNo.NO) {
      throw new BadRequestException("Please verify your email to purchase numbers.");
    }
    const credit = req.user.currentCreditAmount;
    console.log('credit', credit);
    // Convert to number safely
    const creditAmount = Number(credit);
    // 🔒 Validate credit balance
    if (!credit || isNaN(creditAmount) || creditAmount <= 0) {
      throw new BadRequestException("Insufficient credit to search numbers.");
    }

    const userPackageStatus = req.user.packageStatus as PackageStatus;
    console.log('userPackageStatus', userPackageStatus);

    if (!userPackageStatus) {
      throw new BadRequestException("Your current plan does not support number purchase.");
    }

    if (userPackageStatus === PackageStatus.TRIALING) {
      const numberCount = await this.prisma.virtualNumber.count({
        where: { userId: req.user.id }
      });
      console.log('numberCount', numberCount);
      if (numberCount > 1) {
        throw new BadRequestException("Your current plan exceeds the number purchase limit.");
      }
    }

    return this.numbersOrderService.orderVirtualNumber(req.user, dto);
  }

  @Post("process-calllog-record")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async processCallLogRecords(
    @Request() req: { user: UserDto }
  ) {
    return this.numberService.processCallLogRecords();
  }

  @Post("process-calllog-data-migration")
  async processCalllogDataMigration() {
    return this.numberService.processCalllogDataMigration();
  }

  @Delete("delete-number")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async deleteNumber(@Request() req: { user: UserDto }, @Query() query: DeleteNumberDto) {
    const role = req.user.roleName;
    console.log('role', role);
    if (role === "Manager") {
      throw new ForbiddenException("You are not authorized to access this resource.");
    }
    return this.numberService.deleteNumber(query, req.user);
  }

  @Delete('bulk-delete')
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async deleteBulkNumbers(@Body() dto: DeleteBulkNumberDto) {
    return this.numberService.deleteNumbersBulk(dto);
  }

  @Get("records")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async getCallRecords(@Query() dto: FetchCallRecordDto) {
    return this.numberService.fetchCallRecord();
  }

  @Post("update-forward-number")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async updateForwardNumber(@Body() dto: UpdateForwardNumberDto) {
    return this.numberService.updateForwardNumber(dto);
  }

  @Post("update-call-flow")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async updateCallFlow(@Body() dto: UpdateVirtualNumberCallFlowDto) {
    return this.numberService.updateCallFlow(dto);
  }

  @Get("get-unassigned-virtual-numbers")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async getUnassignedVirtualNumbers(@Request() req: { user: UserDto }) {
    return this.numberService.getUnassignedVirtualNumbers(req.user);
  }

  @Get("get-untag-callflow-virtual-numbers")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async getUnTagCallFlowVirtualNumbers(@Request() req: { user: UserDto }) {
    return this.numberService.getUnTagCallFlowVirtualNumbers(req.user);
  }

  @Get("get-virtual-number-detail")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async getVirtualNumberDetail(
    @Request() req: { user: UserDto },
    @Query() query: VirtualNumberDetailDto
  ) {
    return this.numberService.getVirtualNumberDetail(req.user, query);
  }

  @Get("get-virtual-number-monitization")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async getVirtualNumberMonitization(
    @Request() req: { user: UserDto },
    @Query() query: VirtualNumberDetailDto
  ) {
    return this.numberService.getVirtualNumberMonitization(req.user, query);
  }

  @Put("update-virtual-number-monitization")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async updateVirtualNumberMonitization(
    @Request() req: { user: UserDto },
    @Body() dto: UpdateVirtualNumberMonitizationDto
  ) {
    return this.numberService.updateVirtualNumberMonitization(dto);
  }

  @Put("virtual-number-auto-recharge")
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  async updateVirtualNumberAutoRecharge(
  ) {
    return this.numberService.virtualNumberAutoRenew();
  }

  @ApiBearerAuth()
  @Get("get-call-log-details")
  @UseGuards(AuthGuardWithoutPermission)
  async getCallLogDetails(
    @Query() dto: CommonFilterDto,
    @Query() CallLogDetails: CallLogDetails
  ) {
    return this.numberService.getCallLogDetails(dto, CallLogDetails);
  }

  @ApiBearerAuth()
  @Get("get-performance-report-of-virtual-number")
  @UseGuards(AuthGuardWithoutPermission)
  async getPerformanceReportOfVirtualNumber
    (
      @Query() dto: GetPerformanceReportOfVirtualNumber,
      @Request() req: { user: UserDto }
    ) {
    return this.numberService.getPerformanceReportOfVirtualNumber(dto, req.user);
  }

  @ApiBearerAuth()
  @Post("virtualNumberAutoRecharge")
  @UseGuards(AuthGuardWithoutPermission)
  async virtualNumberAutoRecharge(
    @Body() dto: UpdateVirtualNumberMonitizationDto
  ) {
    return this.numberService.virtualNumberAutoRenew();
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get('name-id-list')
  async nameAndIdListByUser(
    @Request() req: { user: UserDto }) {
    return this.numberService.nameAndIdListByUser(req.user);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Get('top-revenue-generated-numbers')
  async topRevenueGeneratedNumbers(
    @Request() req: { user: UserDto }
  ) {
    return this.numberService.topRevenueGeneratedNumbers(req.user);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post('bulk-assign-virtual-numbers-to-call-flow')
  async topRevenueReceivedNumbers(
    @Request() req: { user: UserDto },
    @Body() dto: AssignVirtualNumbersDto
  ) {
    return this.numberService.submitBulkAssignVirtualNumbersRequest(req.user, dto);
  }

  /**
   * Check user have enough credit. and user status
   * @param req 
   * @param dto 
   * @returns 
   */
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("bulk-virtual-number-purchase-request")
  async bulkVirtualNumberPurchaseRequest(
    @Request() req: { user: UserDto },
    @Body() dto: BulkOrderVirtualNumbersDto
  ) {
    const isValid = req.user.isEmailVerified;
    if (isValid === YesNo.NO) {
      throw new BadRequestException("Please verify your email to try bulk purchase.");
    }
    const credit = req.user.currentCreditAmount;
    console.log('credit', credit);
    // Convert to number safely
    const creditAmount = Number(credit);
    // 🔒 Validate credit balance
    if (!credit || isNaN(creditAmount) || creditAmount <= 0) {
      throw new BadRequestException("Insufficient credit to number bulk purchase.");
    }
    const userPackageStatus = req.user.packageStatus as PackageStatus;
    console.log('userPackageStatus', userPackageStatus);
    if (!userPackageStatus || userPackageStatus !== PackageStatus.ACTIVE) {
      throw new BadRequestException("Your current plan does not support number bulk purchase.");
    }
    return this.numbersOrderService.createBulkOrderRequest(req.user, dto);
  }

  /**
   * Check user have enough credit. and user status
   * @param dto 
   * @param req 
   * @returns 
   */
  @ApiBearerAuth()
  @UseGuards(AuthGuardWithoutPermission)
  @Post("s3/save-file-path")
  async saveFilePathToUserRequest(
    @Body() dto: SaveS3FilePathDto,
    @Request() req: { user: UserDto }
  ) {
    const isValid = req.user.isEmailVerified;
    if (isValid === YesNo.NO) {
      throw new BadRequestException("Please verify your email to purchase numbers through file upload.");
    }
    const credit = req.user.currentCreditAmount;
    console.log('credit', credit);
    // Convert to number safely
    const creditAmount = Number(credit);
    // 🔒 Validate credit balance
    if (!credit || isNaN(creditAmount) || creditAmount <= 0) {
      throw new BadRequestException("You do not have enough credit to complete the bulk purchase using a file.");
    }

    const userPackageStatus = req.user.packageStatus as PackageStatus;
    console.log('userPackageStatus', userPackageStatus);

    if (!userPackageStatus || userPackageStatus !== PackageStatus.ACTIVE) {
      throw new BadRequestException("Your current plan does not support number bulk purchase using a file.");
    }
    return this.numbersOrderService.createFileBulkOrderRequest(dto, req.user);
  }

}
