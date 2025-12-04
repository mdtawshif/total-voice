/* eslint-disable prettier/prettier */
import { returnSuccess } from "@/common/helpers/response-handler.helper";
import { PrismaService } from "nestjs-prisma";
import {
    BillingPackageRequestDto,
    CreateBillingPackageDto,
    DeleteBillingPackageDto,
    UpdateBillingPackageDto
} from "./dto/create.billing-package";
import { UserDto } from "../user/dto/user.dto";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { RequestStatus, RequestType, UserRequest } from "@prisma/client";

@Injectable()
export class BillingService {
    constructor(private readonly prisma: PrismaService) { }

    /*
    {
      "id": 1,
      "name": "Starter",
      "status": "ACTIVE",
      "cyclePeriod": "MONTH",
      "chargeAmount": "99",
      "costPerVirtualNumber": "0.8",
      "costPerCallMinute": "0.04",
      "allowNegativeBalance": 5,
      "trialFreeCredit": 0,
      "maxUsers": 0,
      "description": null,
      "createdAt": "2025-05-31T04:42:45.207Z",
      "updatedAt": "2025-05-31T04:42:45.207Z"
    }
    */
    async getAllBillingPackages() {
        type BillingPackageWithUsageRaw = {
            id: number;
            name: string;
            status: string;
            cyclePeriod: string;
            chargeAmount: string;            // comes as string from DB
            costPerVirtualNumber: string;    // string
            costPerCallMinute: string;       // string
            allowNegativeBalance: number;
            trialFreeCredit: number;
            maxUsers: number;
            description: string | null;
            usedByActiveUser: number;
        };
        type BillingPackageWithUsage = {
            id: number;
            name: string;
            status: string;
            cyclePeriod: string;
            chargeAmount: number;            // converted to number
            costPerVirtualNumber: number;    // converted to number
            costPerCallMinute: number;       // converted to number
            allowNegativeBalance: number;
            trialFreeCredit: number;
            maxUsers: number;
            description: string | null;
            usedByActiveUser: number;        // 1 or 0 instead of boolean
        };
        const rawPackages: BillingPackageWithUsageRaw[] = await this.prisma.$queryRaw`
            SELECT
                bp.id as id,
                bp.name as name,
                bp.status as status,
                bp.cycle_period as cyclePeriod,
                bp.charge_amount as chargeAmount,
                bp.cost_per_virtual_number as costPerVirtualNumber,
                bp.cost_per_call_minute as costPerCallMinute,
                bp.allow_negative_balance as allowNegativeBalance,
                bp.trial_free_credit as trialFreeCredit,
                bp.max_users as maxUsers,
                bp.description as description,
        
                (
                    SELECT COUNT(DISTINCT u.id)
                    FROM user_packages up
                    JOIN users u ON u.id = up.user_id
                    WHERE up.package_id = bp.id
                    AND up.status = 'ACTIVE'
                    AND u.status = 'ACTIVE'
                ) as usedByActiveUser

                FROM billing_packages bp
                WHERE bp.status != 'DELETED'
            `;
        // Convert strings to numbers
        const packages: BillingPackageWithUsage[] = rawPackages.map(pkg => ({
            ...pkg,
            chargeAmount: parseFloat(pkg.chargeAmount),
            costPerVirtualNumber: parseFloat(pkg.costPerVirtualNumber),
            costPerCallMinute: parseFloat(pkg.costPerCallMinute),
            usedByActiveUser: pkg.usedByActiveUser ?  pkg.usedByActiveUser : 0,  // convert boolean to 1/0 if you want
        }));
        return returnSuccess(200, "SUCCESS", packages);
    }

    /*
    {
      "id": 1,
      "name": "Starter",
      "status": "ACTIVE",
      "cyclePeriod": "MONTH",
      "chargeAmount": "99",
      "costPerVirtualNumber": "0.8",
      "costPerCallMinute": "0.04",
      "allowNegativeBalance": 5,
      "trialFreeCredit": 0,
      "maxUsers": 0,
      "description": null,
      "createdAt": "2025-05-31T04:42:45.207Z",
      "updatedAt": "2025-05-31T04:42:45.207Z"
    }
    */
    async getBillingPackages() {
        type BillingPackageWithUsageRaw = {
            id: number;
            name: string;
            status: string;
            cyclePeriod: string;
            chargeAmount: string;            // comes as string from DB
            costPerVirtualNumber: string;    // string
            costPerCallMinute: string;       // string
            allowNegativeBalance: number;
            trialFreeCredit: number;
            maxUsers: number;
            description: string | null;
            usedByActiveUser: boolean;
        };
        type BillingPackageWithUsage = {
            id: number;
            name: string;
            status: string;
            cyclePeriod: string;
            chargeAmount: number;            // converted to number
            costPerVirtualNumber: number;    // converted to number
            costPerCallMinute: number;       // converted to number
            allowNegativeBalance: number;
            trialFreeCredit: number;
            maxUsers: number;
            description: string | null;
            usedByActiveUser: number;        // 1 or 0 instead of boolean
        };
        const rawPackages: BillingPackageWithUsageRaw[] = await this.prisma.$queryRaw`
            SELECT
                bp.id as id,
                bp.name as name,
                bp.status as status,
                bp.cycle_period as cyclePeriod,
                bp.charge_amount as chargeAmount,
                bp.cost_per_virtual_number as costPerVirtualNumber,
                bp.cost_per_call_minute as costPerCallMinute,
                bp.allow_negative_balance as allowNegativeBalance,
                bp.trial_free_credit as trialFreeCredit,
                bp.max_users as maxUsers,
                bp.description as description,
                CASE 
                WHEN EXISTS (
                    SELECT 1
                    FROM user_packages up
                    JOIN users u ON up.user_id = u.id
                    WHERE
                    up.package_id = bp.id
                    AND up.status = 'ACTIVE'
                    AND u.status = 'ACTIVE'
                )
                THEN TRUE ELSE FALSE END AS usedByActiveUser
            FROM billing_packages bp
            WHERE bp.status = 'ACTIVE'
            `;
        // Convert strings to numbers
        const packages: BillingPackageWithUsage[] = rawPackages.map(pkg => ({
            ...pkg,
            chargeAmount: parseFloat(pkg.chargeAmount),
            costPerVirtualNumber: parseFloat(pkg.costPerVirtualNumber),
            costPerCallMinute: parseFloat(pkg.costPerCallMinute),
            usedByActiveUser: pkg.usedByActiveUser ? 1 : 0,  // convert boolean to 1/0 if you want
        }));
        return returnSuccess(200, "SUCCESS", packages);
    }

    async createBillingPackage(user: UserDto, dto: CreateBillingPackageDto) {
        const isSuperAdmin = (user?.roleName ?? "").toLowerCase() === "super_admin";

        if (!isSuperAdmin) {
            throw new ForbiddenException(
                "You are not authorized to view billing packages."
            );
        }

        const existingBillingPackage = await this.prisma.billingPackage.findFirst({
            where: {
                name: dto.name,
                status: "ACTIVE"
            }
        });

        if (existingBillingPackage) {
            throw new Error("Billing Package with this name already exists.");
        }

        const billingPackage = await this.prisma.billingPackage.create({
            data: {
                name: dto.name,
                status: dto.status ?? "ACTIVE",
                cyclePeriod: dto.cyclePeriod,
                chargeAmount: dto.chargeAmount,
                costPerVirtualNumber: dto.costPerVirtualNumber ?? 0,
                costPerCallMinute: dto.costPerCallMinute ?? 0,
                allowNegativeBalance: dto.allowNegativeBalance ?? 0,
                trialFreeCredit: dto.trialFreeCredit ?? 0,
                maxUsers: dto.maxUser ?? 0,
                description: dto.description ?? ""
            }
        });

        return returnSuccess(200, "Billing Package Created Successfully!", {
            billingPackage
        });
    }

    async archiveBillingPackage(user: UserDto, dto: BillingPackageRequestDto) {

        const isSuperAdmin = (user?.roleName ?? "").toLowerCase() === "super_admin";

        if (!isSuperAdmin) {
            throw new ForbiddenException(
                "You are not authorized to edit billing packages."
            );
        }

        const existingBillingPackage = await this.prisma.billingPackage.update({
            where: {
                id: dto.id // 👈 your billing package ID here
            },
            data: {
                status: "INACTIVE" // 👈 update status
            }
        });


        if (!existingBillingPackage) {
            throw new Error("Error to update billing package.");
        }

        return returnSuccess(200, "Billing Package Created Successfully!", {
            existingBillingPackage
        });
    }


    async activateBillingPackage(user: UserDto, dto: BillingPackageRequestDto) {

        const isSuperAdmin = (user?.roleName ?? "").toLowerCase() === "super_admin";

        if (!isSuperAdmin) {
            throw new ForbiddenException(
                "You are not authorized to edit billing packages."
            );
        }

        const existingBillingPackage = await this.prisma.billingPackage.update({
            where: {
                id: dto.id // 👈 your billing package ID here
            },
            data: {
                status: "ACTIVE" // 👈 update status
            }
        });


        if (!existingBillingPackage) {
            throw new Error("Error to update billing package.");
        }

        return returnSuccess(200, "Billing Package Created Successfully!", {
            existingBillingPackage
        });
    }

    async upDateBillingPackage(user: UserDto, data: UpdateBillingPackageDto) {
        const isSuperAdmin = (user?.roleName ?? "").toLowerCase() === "super_admin";

        if (!isSuperAdmin) {
            throw new ForbiddenException(
                "You are not authorized to view billing packages."
            );
        }

        const existingBillingPackage = await this.prisma.billingPackage.findFirst({
            where: {
                name: data.name,
                NOT: { id: data.id }
            }
        });

        if (existingBillingPackage) {
            throw new Error("Billing Package with this name already exists.");
        }

        const billingPackageData = await this.prisma.billingPackage.findFirst({
            where: {
                id: data.id
            }
        });

        if (!billingPackageData) {
            throw new Error("Billing Package not found.");
        }

        const billingPackage = await this.prisma.billingPackage.update({
            where: { id: data.id },
            data: {
                name: data.name,
                status: data.status ?? "ACTIVE",
                cyclePeriod: data.cyclePeriod,
                chargeAmount: data.chargeAmount,
                costPerVirtualNumber: data.costPerVirtualNumber ?? 0,
                costPerCallMinute: data.costPerCallMinute ?? 0,
                allowNegativeBalance: data.allowNegativeBalance ?? 0,
                trialFreeCredit: data.trialFreeCredit ?? 0,
                maxUsers: data.maxUser ?? 0,
                description: data.description ?? ""
            }
        });

        return returnSuccess(200, "Billing Package Update Successfully!", {
            billingPackage
        });
    }

    async deleteBillingPackage(user: UserDto, data: DeleteBillingPackageDto) {
        const isSuperAdmin = (user?.roleName ?? "").toLowerCase() === "super_admin";

        if (!isSuperAdmin) {
            throw new ForbiddenException(
                "You are not authorized to view billing packages."
            );
        }

        const billingPackageData = await this.prisma.billingPackage.findFirst({
            where: {
                id: data.id
            }
        });

        if (!billingPackageData) {
            throw new Error("Billing Package not found.");
        }

        const billingPackage = await this.prisma.billingPackage.update({
            where: { id: data.id },
            data: {
                status: "DELETED"
            }
        });

        return returnSuccess(200, "Billing Package Deleted Successfully!", {
            billingPackage
        });
    }

    async updateUserPackage(user: UserDto, dto: BillingPackageRequestDto) { 
        
        const userPackageData = await this.prisma.userPackage.findFirst({
            where: {
                userId: user.id,
                status: { in: ['ACTIVE', 'TRIALING'] },
            },
            select: {
                packageId: true,
                nextBillingDate: true,
            }
        });

        if (!userPackageData) {
            throw new Error("User Package not found.");
        }

        const scheduleAt = new Date(userPackageData.nextBillingDate);
        scheduleAt.setDate(scheduleAt.getDate() - 1);
        scheduleAt.setHours(23, 40, 0, 0);

        let requestData: UserRequest = null;

        requestData = await this.prisma.userRequest.findFirst({
            where: {
                userId: user.id,
                type: RequestType.ChangePackagePlan,
                status: RequestStatus.QUEUE,
            }
        });

        if (requestData) {

            await this.prisma.userRequest.update({
                where: {
                    id: requestData.id
                },
                data: {
                    requestAt: new Date(),
                    scheduleAt: scheduleAt,
                    requestBody: {
                        packageId: dto.id
                    },
                }
            });

        } else {
            requestData = await this.prisma.userRequest.create({
                data: {
                    userId: user.id,
                    type: RequestType.ChangePackagePlan,
                    requestAt: new Date(),
                    scheduleAt: scheduleAt,
                    requestBody: {
                        packageId: dto.id
                    },
                    status: RequestStatus.QUEUE,
                    message: 'Change package plan request has been queued.'
                }
            });
        }

        if (!requestData) {

            return {
                success: false,
                message: "❌ Oops! An error occurred. Please try again or contact support.",
            };

        }

        return {
            success: true,
            message: "Change package plan request has been queued.",
            requestId: requestData.id,
        };
    }

    async getQueuedRequestsScheduledForToday() {
        const today = new Date();
        const startOfDay = new Date(today.setHours(0, 0, 0, 0));
        const endOfDay = new Date(today.setHours(23, 59, 59, 999));

        const queuedRequests = await this.prisma.userRequest.findMany({
            where: {
                status: RequestStatus.QUEUE,
                scheduleAt: {
                    gte: startOfDay,
                    lte: endOfDay,
                },
            },
            select: {
                id: true,
                userId: true,
                requestBody: true,
                scheduleAt: true,
                requestAt: true,
                message: true,
            },
        });

        const failedRequests: { id: number; error: string }[] = [];
        let successCount = 0;

        for (const request of queuedRequests) {
            try {
                await this.prisma.userRequest.update({
                    where: { id: request.id },
                    data: {
                        status: RequestStatus.PROCESSING,
                        message: 'Processing change package request...',
                    },
                });

                let packageId: number | undefined;
                if (typeof request.requestBody === 'object' && request.requestBody !== null) {
                    packageId = (request.requestBody as any).packageId;
                } else if (typeof request.requestBody === 'string') {
                    const parsed = JSON.parse(request.requestBody);
                    packageId = parsed.packageId;
                }

                if (!packageId) {
                    throw new Error("packageId not found in requestBody.");
                }

                await this.prisma.userPackage.updateMany({
                    where: {
                        userId: request.userId,
                        status: { in: ['ACTIVE', 'TRIALING'] },
                    },
                    data: {
                        packageId: packageId,
                    },
                });

                await this.prisma.userRequest.update({
                    where: { id: request.id },
                    data: {
                        status: RequestStatus.PROCESSED,
                        message: 'Change package plan request has been processed successfully.',
                    },
                });

                successCount++;
            } catch (error: any) {
                console.error(`Failed to process request ${request.id}:`, error);

                await this.prisma.userRequest.update({
                    where: { id: request.id },
                    data: {
                        status: RequestStatus.FAILED,
                        message: `Failed to process request: ${error.message}`,
                    },
                });

                failedRequests.push({
                    id: Number(request.id),
                    error: error.message,
                });
            }
        }

        return {
            success: true,
            total: queuedRequests.length,
            successCount,
            failureCount: failedRequests.length,
            failedRequests,
        };
    }



}
