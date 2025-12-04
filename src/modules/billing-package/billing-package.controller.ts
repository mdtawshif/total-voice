import { Body, Controller, Delete, ForbiddenException, Get, Post, Put, Query, Request, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { UserDto } from "../user/dto/user.dto";
import { PrismaService } from "nestjs-prisma";
import { BillingService } from "./billing-package.service";
import { AuthGuardWithoutPermission } from "@/common/guard/auth.guard-without-permission";
import { BillingPackageRequestDto, CreateBillingPackageDto, DeleteBillingPackageDto, UpdateBillingPackageDto } from "./dto/create.billing-package";

@ApiTags("Billing Package")
@Controller("billing-package")
export class BillingPackageController {

    constructor(
        private readonly billingService: BillingService
    ) { }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Get("/get-all-billing-packages")
    async getAllBillingPackages(@Request() req: { user: UserDto }) {
        const role = req.user.roleName;
        if (role !== "Super_Admin") {
            throw new ForbiddenException("You are not authorized to access this resource.");
        }
        return this.billingService.getAllBillingPackages();
    }

    @Get("/get-billing-packages")
    async getBillingPackages() {
        return this.billingService.getBillingPackages();
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Post("/create-billing-package")
    async createBillingPackage(
        @Request() req: { user: UserDto },
        @Body() dto: CreateBillingPackageDto
    ) {
        return this.billingService.createBillingPackage(req.user, dto);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Put("/archive-billing-package")
    async archiveBillingPackage(
        @Request() req: { user: UserDto },
        @Body() dto: BillingPackageRequestDto
    ) {
        return this.billingService.archiveBillingPackage(req.user, dto);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Put("/activate-billing-package")
    async activateBillingPackage(
        @Request() req: { user: UserDto },
        @Body() dto: BillingPackageRequestDto
    ) {
        return this.billingService.activateBillingPackage(req.user, dto);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Put("/update-billing-package")
    async updateBillingPackage(
        @Request() req: { user: UserDto },
        @Body() dto: UpdateBillingPackageDto
    ) {
        return this.billingService.upDateBillingPackage(req.user, dto);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Delete("/delete-billing-package")
    async deleteBillingPackage(
        @Request() req: { user: UserDto },
        @Query() dto: DeleteBillingPackageDto
    ) {
        return this.billingService.deleteBillingPackage(req.user, dto);
    }

    @ApiBearerAuth()
    @UseGuards(AuthGuardWithoutPermission)
    @Put("update-user-package")
    async updateUserPackage(
        @Request() req: { user: UserDto },
        @Query() dto: BillingPackageRequestDto
    ){
        return this.billingService.updateUserPackage(req.user, dto);
    }
    
}