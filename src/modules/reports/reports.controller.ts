import { Body, Controller, ForbiddenException, Get, Post, Query, Request, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiResponse, ApiTags } from "@nestjs/swagger";
import { ReportService } from "./reports.service";
import { AuthGuardWithoutPermission } from "@/common/guard/auth.guard-without-permission";
import { CallReportFilterDto, ContactCallReportsDto, GetCallReportHistoryDto, GetCallReportsDto, GetUserFlowReportFilterDto, GetVirtualNumberCallReportsDto, SendInvoiceDto, UserFlowReportEntryDto, UserReportsDto, VirtualNumberCallReportFilterDto } from "./dto/reports.create.dto";
import { UserDto } from "../user/dto/user.dto";
import { CommonFilterDto } from "../common/dto/common-filter.dto";
import { startOfDay, endOfDay } from 'date-fns';

@Controller("report")
@ApiTags("Reports")
export class ReportController {
    constructor(private readonly reportsService: ReportService) { }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('by-date-range')
    async getByDateRange(
        @Query() dto: GetCallReportsDto,
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.getCallReportSummary(req.user, dto);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('call-report')
    async getCallReport(
        @Query() filter: GetCallReportHistoryDto,
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.getCallReport(req.user, filter);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('contact-call-report')
    async getContactCallReport(
        @Query() filter: ContactCallReportsDto,
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.getContactCallReport(req.user, filter);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Post('call-report-with-filter')
    async getCallReportWithFilter(
        @Body() filter: CallReportFilterDto,
        @Request() req: { user: UserDto },
    ) {
        //const fromDate = startOfDay(new Date(filter.from_date)); // 2025-04-15 00:00:00
        //const toDate = endOfDay(new Date(filter.to_date));       // 2025-04-15 23:59:59
        const fromDate = new Date(filter.from_date);   // 2025-04-15 00:00:00
        const toDate = new Date(filter.to_date);       // 2025-04-15 23:59:59

        return this.reportsService.getCallReportWithFilter(req.user, filter, fromDate, toDate);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('virtualnumber-call-report')
    async virtualNumberReport(
        @Query() dto: GetVirtualNumberCallReportsDto,
        @Query() commonFilter: CommonFilterDto,
        @Request() req: { user: UserDto },
    ) {
        // const fromDate = startOfDay(new Date(dto.from_date)); // 2025-04-15 00:00:00
        // const toDate = endOfDay(new Date(dto.to_date));       // 2025-04-15 23:59:59

        const fromDate = new Date(dto.from_date);   // 2025-04-15 00:00:00
        const toDate = new Date(dto.to_date);       // 2025-04-15 23:59:59
        return this.reportsService.virtualNumberReport(req.user, dto, commonFilter, fromDate, toDate);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Post('virtualnumber-call-reports')
    async virtualNumberReports(
        @Body() filter: VirtualNumberCallReportFilterDto,
        @Request() req: { user: UserDto },
    ) {
        // const fromDate = startOfDay(new Date(filter.from_date)); // 2025-04-15 00:00:00
        // const toDate = endOfDay(new Date(filter.to_date));       // 2025-04-15 23:59:59

        const fromDate = new Date(filter.from_date);   // 2025-04-15 00:00:00
        const toDate = new Date(filter.to_date);       // 2025-04-15 23:59:59
        return this.reportsService.virtualNumberReports(req.user, filter, fromDate, toDate);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('billing-overview')
    async getAccountOverview(
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.getAccountOverview(req.user);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('invoice-list')
    async getInvoiceList(
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.getInvoiceList(req.user);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('summary-report-for-super-admin')
    async getSummaryReportForSuperAdmin(
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.generateSuperAdminReport(req.user);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Post('send-invoice-list-to-email')
    async sendInvoiceListPdfToEmail(
        @Query() dto: SendInvoiceDto,
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.sendInvoiceListPdfToEmail(req.user, dto);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('get-bulk-purchase-report')
    async getBulkPurchaseReport(
        @Query() data: UserReportsDto,
        @Query() dto: CommonFilterDto,
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.getBulkPurchaseReports(req.user, dto, data);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get('user-request-reports')
    async getReports(
        @Query() filters: CommonFilterDto,
        @Request() req: { user: UserDto },
    ) {
        return this.reportsService.getUserReport(req.user, filters);
    }

    @ApiBearerAuth()
    @Get('user-flow-report')
    @UseGuards(AuthGuardWithoutPermission)
    @ApiResponse({ type: UserFlowReportEntryDto, isArray: true })
    async getReport(
        @Query() query: GetUserFlowReportFilterDto,
        @Request() req: { user: UserDto }
    ): Promise<UserFlowReportEntryDto[]> {
        const role = req.user.roleName;
        if (role !== "Super_Admin") {
            throw new ForbiddenException("You are not authorized to access this resource.");
        }
        const { from_date, to_date } = query;
        console.log('query', query);
        const data = await this.reportsService.getUserFlowReport(from_date, to_date);
        return data;
    }

}