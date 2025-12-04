import { PrismaService } from "nestjs-prisma";
import { DuplicateUnit, VNStatus } from "@prisma/client";
import { AssignVirtualNumberDto, AssignVirtualNumbersDto, CreateCallFlowDto, DeleteCallFlowDto, ThresholdUnit, UpdateCallFlowDto } from "./dto/create-flow.dto";
import { UserDto } from "../user/dto/user.dto";
import { error } from "console";
import { returnSuccess } from "@/common/helpers/response-handler.helper";
import { ConflictException, HttpException, Injectable, NotFoundException } from "@nestjs/common";
import { CallFlowFilterDto, CommonFilterDto } from "../common/dto/common-filter.dto";
import { prepareCommonQueryParams } from "@/common/helpers/request-handler.helper";
import { formatUSNumber } from "../../utils/formatUSNumber";
import { firstValueFrom } from "rxjs";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class CallFlowService {
    private readonly apiUrl: string;
    constructor(
        private readonly prisma: PrismaService,
        private readonly httpService: HttpService,
        private readonly configService: ConfigService,
    ) {
        this.apiUrl = this.configService.get<string>("BULKVS_API_URL");
    }

    async createCallFlow(user: UserDto, data: CreateCallFlowDto) {

        // console.log("data ===>", data);
        try {
            let isExists = await this.prisma.callFlow.findFirst({
                where: {
                    name: data.name,
                    userId: user.id,
                },
            });

            if (isExists) {
                throw new Error('A call flow with this name already exists for the team.');
            }

            const forwardNumber = formatUSNumber(data.forwardNumber);

            if (!forwardNumber) {
                throw new Error('Invalid ForwardNumber');
            }

            isExists = await this.prisma.callFlow.findFirst({
                where: {
                    userId: user.id,
                    forwardNumber: forwardNumber
                },
            });

            const callFlow = await this.prisma.callFlow.create({
                data: {
                    userId: user.id,
                    teamId: user.teamId,
                    name: data.name,
                    forwardNumber: forwardNumber,
                    maturityThresholdValue: data.maturityThresholdValue,
                    duplicateThresholdValue: data.duplicateThresholdValue,
                    duplicateThresholdUnit: data.duplicateThresholdUnit ? (data.duplicateThresholdUnit as DuplicateUnit) : null,
                    totalCalls: 0,
                    totalRevenue: 0,
                    totalCost: 0,
                    revenue: data.revenue,
                    cost: 0
                },
            });
            const parsedCallFlow = {
                ...callFlow,
                maturityThresholdValue: Number(callFlow.maturityThresholdValue),
                duplicateThresholdValue: callFlow.duplicateThresholdValue ? Number(callFlow.duplicateThresholdValue) : null,
                totalRevenue: Number(callFlow.totalRevenue),
                totalCost: Number(callFlow.totalCost),
                revenue: Number(callFlow.revenue),
                cost: Number(callFlow.cost),
            };
            return returnSuccess(200, 'Call flow created successfully', parsedCallFlow);
        } catch (error) {
            // console.log("Error creating call flow ===>", error);
            throw error;
        }
    }

    async assignMultipleVirtualNumbers(user: UserDto, data: AssignVirtualNumbersDto) {
        const callFlow = await this.prisma.callFlow.findFirst({
            where: { id: data.callFlowId }
        });

        if (!callFlow) {
            throw new NotFoundException("Call flow not found.");
        }

        const results: {
            virtualNumberId: number;
            status: number;
            message: string;
            data?: any;
        }[] = [];

        for (const virtualNumberId of data.virtualNumberIds) {
            try {
                const virtualNumber = await this.prisma.virtualNumber.findUnique({
                    where: { id: virtualNumberId }
                });

                if (!virtualNumber) {
                    results.push({
                        virtualNumberId,
                        status: 404,
                        message: "Virtual number not found"
                    });
                    continue;
                }

                const params = {
                    TN: formatUSNumber(virtualNumber.virtualNumber),
                    "Call Forward": formatUSNumber(callFlow.forwardNumber)
                };

                const response = await firstValueFrom(
                    this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
                        headers: {
                            Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
                            Accept: "application/json"
                        }
                    })
                );

                const updateAPISuccess = response.status >= 200 && response.status < 300;

                if (updateAPISuccess) {
                    const updatedVirtualNumber = await this.prisma.virtualNumber.update({
                        where: { id: virtualNumber.id },
                        data: {
                            forwardNumber: formatUSNumber(callFlow.forwardNumber),
                            callFlowId: callFlow.id
                        }
                    });

                    results.push({
                        virtualNumberId,
                        status: 200,
                        message: "Forward number updated successfully",
                        data: updatedVirtualNumber
                    });
                } else {
                    results.push({
                        virtualNumberId,
                        status: response.status,
                        message: "Failed to update forward number on external API"
                    });
                }

            } catch (error) {
                const errorMessage =
                    error?.response?.data?.message || error?.message || "Unknown error";

                const statusCode = error?.response?.status || 500;

                results.push({
                    virtualNumberId,
                    status: statusCode,
                    message: `Error while updating: ${errorMessage}`
                });
            }
        }

        return {
            status: 207, // Multi-status (partial success/failure)
            message: "Virtual number assignment completed with result summary",
            summary: results
        };
    }


    async assignVirtualNumber(user: UserDto, data: AssignVirtualNumberDto) {
        const callFlow = await this.prisma.callFlow.findFirst({
            where: {
                id: data.callFlowId
            }
        });

        if (!callFlow) {
            throw new NotFoundException('Call flow not found.');
        };

        try {
            const virtualNumber = await this.prisma.virtualNumber.findUnique({
                where: {
                    id: data.virtualNumberId
                }
            });

            if (!virtualNumber) {
                return {
                    status: 404,
                    message: "Virtual number not found.",
                    data: {}
                };
            }

            const params = {
                TN: formatUSNumber(virtualNumber.virtualNumber),
                "Call Forward": formatUSNumber(callFlow.forwardNumber)
            };

            const response = await firstValueFrom(
                this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
                    headers: {
                        Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
                        Accept: "application/json"
                    }
                })
            );

            const updateAPISuccess = response.status >= 200 && response.status < 300;

            if (updateAPISuccess) {

                const updatedVirtualNumber = await this.prisma.virtualNumber.update({
                    where: {
                        id: virtualNumber.id
                    },
                    data: {
                        forwardNumber: formatUSNumber(callFlow.forwardNumber),
                        callFlowId: callFlow.id
                    }
                });

                return {
                    status: 200,
                    message: "Forward number updated successfully.",
                    data: updatedVirtualNumber
                };
            } else {
                return {
                    status: 500,
                    message: "Failed to update forward number on external API.",
                    data: {}
                };
            }
        } catch (error) {
            console.error("Update forward number error:", error);

            const errorMessage =
                error?.response?.data?.message ||
                error?.message ||
                "Unknown error while updating forward number";

            const statusCode = error?.response?.status || 500;

            throw new HttpException(errorMessage, statusCode);
        }


    }

    async updateCallFlow(user: UserDto, data: UpdateCallFlowDto) {
        const callFlow = await this.prisma.callFlow.findFirst({
            where: {
                id: data.id,
                userId: user.id,
            }
        });

        if (!callFlow) {
            throw new NotFoundException('Call flow not found.');
        };

        if (data.name && data.name !== callFlow.name) {
            const duplicate = await this.prisma.callFlow.findFirst({
                where: {
                    userId: user.id,
                    name: data.name,
                },
            });

            if (duplicate) {
                throw new Error('A call flow with this name already exists for the team.');
            }
        }

        // Sanitize input
        let duplicateThresholdUnit: DuplicateUnit | null = null;

        if (data.duplicateThresholdUnit && data.duplicateThresholdUnit !== "") {
            if (
                Object.values(DuplicateUnit).includes(data.duplicateThresholdUnit as DuplicateUnit)
            ) {
                duplicateThresholdUnit = data.duplicateThresholdUnit as DuplicateUnit;
            }
        }

        const forwardNumber = formatUSNumber(data.forwardNumber);

        // ✅ Check if forward number changed
        const hasForwardNumberChanged = forwardNumber && forwardNumber !== formatUSNumber(callFlow.forwardNumber);
        console.log('hasForwardNumberChanged', hasForwardNumberChanged);

        const updated = await this.prisma.callFlow.update({
            where: { id: data.id },
            data: {
                id: data.id,
                name: data.name,
                forwardNumber: forwardNumber,
                revenue: data.revenue,
                maturityThresholdValue: data.maturityThresholdValue,
                duplicateThresholdValue: data.duplicateThresholdValue,
                duplicateThresholdUnit
            }
        });

        const parsedCallFlow = {
            ...updated,
            maturityThresholdValue: Number(updated.maturityThresholdValue),
            duplicateThresholdValue: callFlow.duplicateThresholdValue ? Number(updated.duplicateThresholdValue) : null,
            totalRevenue: Number(updated.totalRevenue),
            totalCost: Number(updated.totalCost),
            revenue: Number(updated.revenue),
            cost: Number(updated.cost),
        };

        if (hasForwardNumberChanged) {
            const virtualNumbers = await this.prisma.virtualNumber.findMany({
                where: {
                    callFlowId: data.id
                }
            });
            for (let virtualNumber of virtualNumbers) {
                const params = {
                    TN: formatUSNumber(virtualNumber.virtualNumber),
                    "Call Forward": forwardNumber
                };

                const response = await firstValueFrom(
                    this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
                        headers: {
                            Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
                            Accept: "application/json"
                        }
                    })
                );

                const updateAPISuccess = response.status >= 200 && response.status < 300;
                const updatedVirtualNumber = await this.prisma.virtualNumber.update({
                    where: {
                        id: virtualNumber.id
                    },
                    data: {
                        forwardNumber: forwardNumber,
                    }
                });
                console.log('updateAPISuccess', updateAPISuccess);
                console.log('updatedVirtualNumber', updatedVirtualNumber);
            }
        }

        return returnSuccess(200, "Call flow updated successfully", parsedCallFlow);
    }

    async deleteCallFlow(user: UserDto, data: DeleteCallFlowDto) {
        const callFlow = await this.prisma.callFlow.findFirst({
            where: {
                id: data.id,
                userId: user.id,
            }
        });

        if (!callFlow) {
            throw new NotFoundException('Call flow not found.');
        };

        await this.prisma.callFlow.delete({
            where: { id: data.id },
        });

        return returnSuccess(200, "Call flow deleted successfully", null);
    }

    async nameAndIdListByUser(user: UserDto) {
        const role = user.roleName;
        let callFlows: { id: number; name: string }[] = [];

        if (role === 'Administrator') {
            // Admin gets their own call flows directly
            callFlows = await this.prisma.$queryRawUnsafe(`
                        SELECT cf.id, cf.name
                        FROM call_flows cf
                        WHERE cf.user_id = ${user.id}
                        `);

        } else if (role === 'Manager') {
            // Manager: fetch distinct call_flows linked to assigned virtual_numbers
            callFlows = await this.prisma.$queryRawUnsafe(`
                        SELECT DISTINCT cf.id, cf.name
                        FROM virtual_number_assignments vna
                        JOIN virtual_numbers vn ON vna.virtual_number_id = vn.id
                        JOIN call_flows cf ON vn.call_flow_id = cf.id
                        WHERE vna.user_id = ${user.id}
                            AND vna.status = 'ACTIVE'
                        `);
        }

        return returnSuccess(200, "Call flows fetched successfully", callFlows);
    }


    async listCallFlowsByUser(filter: CallFlowFilterDto, user: UserDto) {
        const { searchKey, skip, take, page, orderBy, perpage, needPagination } = prepareCommonQueryParams(filter);

        const callFlows = await this.prisma.callFlow.findMany({
            where: {
                userId: user.id,
                ...(searchKey ? { name: { contains: searchKey } } : {}),
            },
            skip,
            take,
            orderBy,
            select: {
                id: true,
                name: true,
                forwardNumber: true,
                revenue: true,
                totalCalls: true,
                totalRevenue: true,
                totalCost: true,
                maturityThresholdValue: true,
                duplicateThresholdValue: true,
                duplicateThresholdUnit: true,
                _count: {
                    select: {
                        virtualNumbers: {
                            where: { status: VNStatus.ACTIVE }
                        },
                    },
                },
            },
        });

        const total = await this.prisma.callFlow.count({
            where: {
                userId: user.id,
                ...(searchKey ? { name: { contains: searchKey } } : {}),
            }
        });

        const durationPerCallFlow = await this.prisma.callLog.groupBy({
            by: ['callFlowId'],
            where: {
                userId: user.id,
                callFlowId: { not: null }, // make sure callFlowId exists
            },
            _sum: {
                callDurationSec: true,
            },
        });

        const durationMap = new Map(
            durationPerCallFlow.map(entry => [
                entry.callFlowId?.toString() ?? '0',
                entry._sum.callDurationSec || 0,
            ])
        );

        const parsedCallFlows = callFlows.map(flow => ({
            ...flow,
            virtualNumberCount: flow._count.virtualNumbers,
            // optionally remove _count if not needed
            _count: undefined,
            revenue: Number(flow.revenue),
            totalRevenue: Number(flow.totalRevenue),
            totalCost: Number(flow.totalCost),
            maturityThresholdValue: Number(flow.maturityThresholdValue),
            duplicateThresholdValue: Number(flow.duplicateThresholdValue),
            callDurationSec: durationMap.get(flow.id.toString()) || 0,

        }));

        return returnSuccess(200, "Call flows fetched successfully", parsedCallFlows, {
            total,
            page: filter.page ?? 1,
            perPage: filter.perPage ?? 10,
            totalPages: Math.ceil(total / (filter.perPage ?? 10)),
        }
        );
    }

}