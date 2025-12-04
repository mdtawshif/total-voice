import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException
} from "@nestjs/common";
import {
  AddNumbersDto,
  BulkOrderVirtualNumbersDto,
  CallLogDetails,
  DeleteBulkNumberDto,
  DeleteNumberDto,
  FetchCallRecordDto,
  GetCallerInformationDto,
  GetPerformanceReportOfVirtualNumber,
  NumberPurchaseResponseDto,
  OrderTnDto,
  SearchNumbersDto,
  SetCallForwardingDto,
  UpdateForwardNumberDto,
  UpdateVirtualNumberCallFlowDto,
  UpdateVirtualNumberMonitizationDto,
  VirtualNumberDetailDto
} from "./dto/createNumbers.dto";
import { PrismaService } from "nestjs-prisma";
import { UserDto } from "../user/dto/user.dto";
import { returnSuccess, returnError } from "@/common/helpers/response-handler.helper";
import { prepareCommonQueryParams } from "@/common/helpers/request-handler.helper";
import { CommonFilterDto, VirtualFilterDto } from "../common/dto/common-filter.dto";
import { firstValueFrom } from "rxjs";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";
import { BillingPackage, CallFlow, CallLog, CallStatus, PackageStatus, RequestLogStatus, RequestStatus, RequestType, TransactionFor, TransactionType, User, UserRequest, UserRequestLog, VirtualNumber, VNStatus, YesNo } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { formatUSNumber } from "../../utils/formatUSNumber";
import { isDuplicateCall } from "../../utils/call-utility";
import { EmailService } from "../email/email.service";
import { MonitisationService } from "../user-settings/monitisation.service";
import { differenceInMonths } from "date-fns";
import { Decimal } from "@prisma/client/runtime/library";
import parseAreaCode, { isTollFreeAreaCode, TollFreeAreaCode } from "@/common/helpers/parse-area-code.helper";
import { AssignVirtualNumbersDto, SaveS3FilePathDto } from "./dto/assignVnToFlow.dto";
import * as https from "https";
import axios, { AxiosResponse } from "axios";
import { parse } from 'csv-parse/sync';
import { zonedTimeToUtc } from 'date-fns-tz';
import { error } from "console";


type MonetisationSettings = {
  id: bigint;
  userId?: bigint;
  teamId?: bigint | null;
  settingKey: string;
  settingValue: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};
@Injectable()
export class NumbersService {
  private readonly apiUrl: string;
  private readonly logger = new Logger(NumbersService.name);
  private readonly apiKey = 'AIzaSyDJL6z_5SBcdg7iBLrG8Mb1Aet3wnSTp6M';
  private readonly baseUrl = 'https://maps.googleapis.com/maps/api/geocode/json';
  constructor(
    private readonly prisma: PrismaService,
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
    private readonly monitisationService: MonitisationService,

  ) {
    this.apiUrl = this.configService.get<string>("BULKVS_API_URL");
  }

  async getVirtualNumbers(user: UserDto, filter: VirtualFilterDto) {
    const { searchKey, skip, take, orderBy, needPagination } =
      prepareCommonQueryParams(filter);

    const orderKey = Object.keys(orderBy)[0];
    const orderDirection = Object.values(orderBy)[0];

    let whereClauses = [`vn.user_id = ?`, `vn.status = 'ACTIVE'`];
    const params: any[] = [user.id];

    if (searchKey) {
      whereClauses.push(`
          (LOWER(vn.campaign_name) LIKE LOWER(CONCAT('%', ?, '%')) 
          OR LOWER(vn.virtual_number) LIKE LOWER(CONCAT('%', ?, '%')))
        `);
      params.push(searchKey, searchKey);
    }

    if (filter.callFlowId) {
      whereClauses.push(`vn.call_flow_id = ?`);
      params.push(filter.callFlowId);
    }

    if (filter.campaignName) {
      whereClauses.push(`vn.campaign_name = ?`);
      params.push(filter.campaignName);
    }

    // 🔢 Count query (for pagination)
    const countQuery = `
        SELECT COUNT(*) AS total
        FROM virtual_numbers vn
        LEFT JOIN call_flows cf ON vn.call_flow_id = cf.id
        WHERE ${whereClauses.join(" AND ")}
      `;

    // 🧠 Clone only the filters (not pagination params)
    const countParams = [...params];

    // 📦 Main query
    const dataQuery = `
        SELECT
          vn.id,
          vn.campaign_name,
          vn.forward_number,
          vn.call_flow_id,
          vn.virtual_number,
          vn.last_call_received,
          vn.unrent_status,
          vn.status,
          vn.total_calls,
          vn.total_revenue,
          cf.name AS call_flow_name
        FROM virtual_numbers vn
        LEFT JOIN call_flows cf ON vn.call_flow_id = cf.id
        WHERE ${whereClauses.join(" AND ")}
        ORDER BY vn.${orderKey} ${orderDirection}
        ${needPagination ? `LIMIT ? OFFSET ?` : ""}
      `;

    if (needPagination) {
      params.push(take, skip);
    }

    // 🧨 Run both queries
    const [results, countResult] = await Promise.all([
      this.prisma.$queryRawUnsafe(dataQuery, ...params),
      this.prisma.$queryRawUnsafe(countQuery, ...countParams),
    ]);

    const total = Number(countResult[0]?.total ?? 0);

    // Transform results to ensure numeric fields are numbers
    const transformedResults = (results as any).map((item: any) => ({
      ...item,
      id: Number(item.id), // Convert id to integer
      call_flow_id: item.call_flow_id ? Number(item.call_flow_id) : null, // Handle nullable field
      total_calls: Number(item.total_calls), // Convert total_calls to integer
      total_revenue: Number(item.total_revenue) // Convert total_revenue to float for decimal support
    }));

    return returnSuccess(
      200,
      "Virtual numbers fetched successfully",
      transformedResults,
      {
        total,
        page: filter.page ?? 1,
        perPage: filter.perPage ?? 10,
        totalPages: Math.ceil(total / (filter.perPage ?? 10)),
      }
    );
  }

  async searchNumbers(dto: SearchNumbersDto): Promise<any> {
    const { areaCode, local, tollfree, exchangeCode, limit } = dto;

    const superadmin = await this.prisma.user.findFirst({
      where: {
        role: {
          name: 'Super_Admin',
        },
      },
      select: {
        id: true,
        email: true, // or any field you need
      },
    });

    const ownedVirtualNumbers = await this.prisma.virtualNumber.findMany({
      where: {
        userId: superadmin.id,
        areaCode: areaCode,
        status: 'ACTIVE',
        unrentStatus: 'NO'
      },
      select: {
        id: true,
        virtualNumber: true,
        campaignName: true,
        areaCode: true
      },
      take: limit ? +limit : 10,
    });

    console.log("ownedVirtualNumbers===========>", ownedVirtualNumbers);

    if (ownedVirtualNumbers.length > 0) {
      return ownedVirtualNumbers;
    }

    // If no match found, query external BulkVS API --------
    const params: Record<string, any> = {
      Npa: areaCode,
      NLimit: limit ? +limit : 10,
      Lca: local
    };

    if (exchangeCode) {
      params["Nxx"] = exchangeCode;
    }

    try {
      const response = await firstValueFrom(
        this.httpService.get(`${this.apiUrl}/orderTn`, {
          headers: {
            Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
            Accept: "application/json"
          },
          params
        })
      );

      return response.data;
    } catch (error) {
      throw new HttpException(
        error.response?.data || "API request failed",
        error.response?.status || 500
      );
    }
  }

  // services/virtual-number.service.ts
  async orderVirtualNumber(user: UserDto, dto: OrderTnDto) {
    try {
      let forwardNumber: string | null = null;
      let callFlowId: bigint | null = null;

      if (dto.call_flow_id) {
        const callFlow = await this.prisma.callFlow.findUnique({
          where: { id: BigInt(dto.call_flow_id) },
        });
        if (!callFlow) {
          throw new HttpException("Invalid call_flow_id", 400);
        }
        if (!callFlow.forwardNumber) {
          throw new HttpException("Invalid forward number found in call flow", 400);
        }

        forwardNumber = callFlow.forwardNumber;
        callFlowId = callFlow.id;
      } else if (dto.forward_number) {
        forwardNumber = formatUSNumber(dto.forward_number);
        callFlowId = null;
      } else {
        throw new HttpException(
          "Either forward_number or call_flow_id must be provided",
          400
        );
      }

      const userPackageData = await this.prisma.userPackage.findFirst({
        where: { userId: user.id },
      });

      const billingPackageData = await this.prisma.billingPackage.findFirst({
        where: { id: userPackageData.packageId },
      });

      const cost = billingPackageData.costPerVirtualNumber;
      const virtualNumber = formatUSNumber(dto.virtual_number);
      const areaCode = parseAreaCode(virtualNumber) as TollFreeAreaCode;

      if (!areaCode) {
        throw new HttpException("Invalid area code", 400);
      }

      if (areaCode === "800") {
        throw new HttpException("Area code 800 is not allowed", 400);
      }

      let costToDeduct = cost;
      const tollFreeAreaCode = isTollFreeAreaCode(areaCode);

      if (areaCode && tollFreeAreaCode) {
        await this.prisma.globalUserSetting.upsert({
          where: { settingKey: 'tollFreeVirtualNumber' },
          update: { settingValue: '1', updatedAt: new Date() },
          create: {
            settingKey: 'tollFreeVirtualNumber',
            settingValue: '1',
            status: 'ACTIVE',
          },
        });
        costToDeduct = new Prisma.Decimal(1);
      }

      // Check if superadmin owns this number
      const superadmin = await this.prisma.user.findFirst({
        where: {
          role: {
            name: 'Super_Admin',
          },
        },
        select: { id: true },
      });

      const ownedVirtualNumbers = await this.prisma.virtualNumber.findMany({
        where: {
          userId: superadmin.id,
          areaCode: areaCode,
          status: 'ACTIVE',
          unrentStatus: YesNo.NO,
        },
        select: {
          id: true,
          virtualNumber: true,
        },
      });

      const matchedSuperadminNumber = ownedVirtualNumbers.find(
        (vn) => formatUSNumber(vn.virtualNumber) === virtualNumber
      );

      const monetisationResponse = await this.monitisationService.getMonetisation(user);
      const monetisation: MonetisationSettings[] = monetisationResponse.data;

      let revenue_amount = 0;
      let maturity_threshold_value: number | null = null;
      for (const setting of monetisation) {
        if (setting.settingKey === "revenue_amount" && setting.settingValue) {
          revenue_amount = parseFloat(setting.settingValue);
        } else if (
          setting.settingKey === "maturity_threshold_value" &&
          setting.settingValue
        ) {
          maturity_threshold_value = parseFloat(setting.settingValue);
        }
      }

      if (matchedSuperadminNumber) {

        if (forwardNumber) {
          await this.setCallForwarding({
            tn: formatUSNumber(virtualNumber),
            forwardNumber: formatUSNumber(forwardNumber),
          });
        }

        const reassignedVirtualNumber = await this.prisma.virtualNumber.update({
          where: { id: matchedSuperadminNumber.id },
          data: {
            userId: user.id,
            teamId: user.teamId,
            callFlowId: callFlowId || null,
            campaignName: dto.campaign_name,
            forwardNumber: forwardNumber,
            nextBillingAt: new Date(Date.now() + 29 * 24 * 60 * 60 * 1000),
            status: 'ACTIVE',
            unrentStatus: YesNo.NO,
            revenue: revenue_amount,
            maturityThresholdValue: maturity_threshold_value,
          },
        });

        if (costToDeduct && costToDeduct.toNumber() > 0) {
          await this.prisma.user.update({
            where: { id: user.parentId || user.id },
            data: {
              currentCreditAmount: {
                decrement: costToDeduct,
              },
            },
          });

          await this.prisma.userTransaction.create({
            data: {
              userId: user.id,
              teamId: user.teamId,
              packageId: billingPackageData.id,
              amount: costToDeduct,
              transactionType: 'OUT',
              transactionFor: TransactionFor.VirtualNumberPurchase,
            },
          });
        }

        return reassignedVirtualNumber;
      }

      // Fallback to BulkVS if no superadmin number matched
      const params = {
        TN: virtualNumber,
        Sms: true,
        Mms: false,
        "Call Forward": forwardNumber,
      };

      const response = await firstValueFrom(
        this.httpService.post(`${this.apiUrl}/orderTn`, params, {
          headers: {
            Authorization: `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`,
            Accept: "application/json",
          },
        })
      );

      if (response.status >= 200 && response.status < 300) {
        const data = response.data;

        if (forwardNumber) {
          await this.setCallForwarding({
            tn: virtualNumber,
            forwardNumber: forwardNumber,
          });
        }

        const thirtyDaysFromNow = new Date();
        thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);

        const newVirtualNumber = await this.prisma.virtualNumber.create({
          data: {
            userId: user.id,
            teamId: user.teamId,
            callFlowId: callFlowId || null,
            campaignName: dto.campaign_name,
            forwardNumber: forwardNumber,
            virtualNumber: virtualNumber,
            areaCode: areaCode,
            nextBillingAt: thirtyDaysFromNow,
            sid: data["ReferenceID"],
            status: "ACTIVE",
            unrentStatus: YesNo.NO,
            revenue: revenue_amount,
            maturityThresholdValue: maturity_threshold_value,
          },
        });

        if (costToDeduct && costToDeduct.toNumber() > 0) {
          await this.prisma.user.update({
            where: { id: user.parentId || user.id },
            data: {
              currentCreditAmount: {
                decrement: costToDeduct,
              },
            },
          });

          await this.prisma.userTransaction.create({
            data: {
              userId: user.id,
              teamId: user.teamId,
              packageId: billingPackageData.id,
              amount: costToDeduct,
              transactionType: "OUT",
              transactionFor: TransactionFor.VirtualNumberPurchase,
            },
          });
        }

        return newVirtualNumber;
      }

      throw new HttpException(
        response.data?.Description || "Failed to order virtual number",
        response.status
      );
    } catch (error) {
      const statusCode = error?.response?.status || 500;
      const data = error?.response?.data;

      const message =
        data?.Description ||
        data?.message ||
        error?.message ||
        "Virtual number ordering failed";

      throw new HttpException(message, statusCode);
    }
  }


  async setCallForwarding(dto: SetCallForwardingDto) {
    const params = {
      TN: formatUSNumber(dto.tn),
      "Call Forward": formatUSNumber(dto.forwardNumber)
    };

    try {
      const response = await firstValueFrom(
        this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
          headers: {
            Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
            Accept: "application/json"
          }
        })
      );
      return response.status >= 200 && response.status < 300;
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.message ||
        "Forward number error";

      const statusCode = error?.response?.status || 500;

      throw new HttpException(errorMessage, statusCode);
    }
  }

  async deleteNumber(dto: DeleteNumberDto, user: UserDto): Promise<any> {

    const apiUrl = this.configService.get<string>("BULKVS_API_URL");
    const token = this.configService.get<string>("BULKVS_API_TOKEN");
    const url = `${apiUrl}/tnRecord?Number=${formatUSNumber(dto.telephoneNumber)}`;

    console.log('url', url);

    try {
      // Check for SUPER_ADMIN
      const isSuperAdminExists = await this.prisma.user.findFirst({
        where: {
          role: {
            name: 'SUPER_ADMIN',
          },
        },
      });

      if (!isSuperAdminExists) {
        return returnError(400, 'Super Admin Not Found');
      }

      const isExists = await this.prisma.virtualNumber.findFirst({
        where: {
          virtualNumber: dto.telephoneNumber
        }
      });

      console.log('isExists', isExists);

      const monthsActive = differenceInMonths(new Date(), new Date(isExists.createdAt));

      console.log('monthsActive', monthsActive);

      console.log('monthsActive', typeof monthsActive);

      if (!isExists) {
        return returnError(400, 'VirtualNumber Not Found');
      }

      let deleteFromBulkVS = false;

      try {

        const params = {
          TN: formatUSNumber(dto.telephoneNumber),
          "Call Forward": null
        };
        console.log('params : ', params);

        const response = await firstValueFrom(
          this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
            headers: {
              Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
              Accept: "application/json"
            }
          })
        );

        console.log('response', response);
        deleteFromBulkVS = response.status >= 200 && response.status < 300;
        console.log('deleteFromBulkVS', deleteFromBulkVS);

      } catch (error) {
        console.log("============,", error);
        return returnError(400, error);
      }

      if (!deleteFromBulkVS) {
        return returnError(400, 'VirtualNumber Not Found In BulkVS');
      }

      const updateVirtualNumber = await this.prisma.virtualNumber.update({
        where: {
          id: isExists.id,
        },
        data: {
          userId: isSuperAdminExists.id,
          teamId: isSuperAdminExists.teamId,
          callFlowId: null,
          forwardNumber: null,
          campaignName: "",
          maturityThresholdValue: 0,
          duplicateThresholdValue: 0,
          totalCalls: 0,
          totalRevenue: 0,
          totalCost: 0,
          revenue: 0,
          cost: 0
        },
      });

      console.log('updateVirtualNumber', updateVirtualNumber);

      console.log('monthsActive <= 6', monthsActive <= 6);

      if (monthsActive <= 6) {
        // 1. Fetch active user package
        const userPackage = await this.prisma.userPackage.findFirst({
          where: {
            userId: isExists.userId,
            status: { in: ['TRIALING', 'ACTIVE'] }
          },
          orderBy: { createdAt: 'desc' },
        });

        console.log("userPackage===============", userPackage);
        const packageId = userPackage.packageId;
        console.log("packageId===============", packageId);

        // Deduct 0.50 from user's credit
        const updateUserData = await this.prisma.user.update({
          where: {
            id: isExists.userId,
          },
          data: {
            currentCreditAmount: {
              decrement: new Decimal(0.5),
            },
          },
        });
        console.log("updateUserData=========", updateUserData)
        const userTransaction = await this.prisma.userTransaction.create({
          data: {
            userId: updateUserData.id,
            teamId: updateUserData.teamId,
            packageId: packageId, // replace with your system default or look it up
            amount: new Decimal(0.5),
            transactionType: TransactionType.OUT,
            transactionFor: 'VirtualNumberDelete',
          },
        });

        console.log("userTransaction=========", userTransaction)
      }

      return returnSuccess(200, 'VirtualNumber Deleted Successfully');

    } catch (error) {
      console.log("============,", error);
      return returnError(400, error);
    }

  }

  async deleteNumbersBulk(dto: DeleteBulkNumberDto): Promise<any[]> {
    const apiUrl = this.configService.get<string>("BULKVS_API_URL");
    const token = this.configService.get<string>("BULKVS_API_TOKEN");

    // Fetch SUPER_ADMIN once
    const superAdmin = await this.prisma.user.findFirst({
      where: { role: { name: "SUPER_ADMIN" } },
    });

    if (!superAdmin) {
      throw new error(400, "Super Admin Not Found");
    }

    const deleteResults = await Promise.all(
      dto.telephoneNumbers.map(async (number) => {
        const url = `${apiUrl}/tnRecord?Number=${formatUSNumber(number)}`;
        try {

          const params = {
            TN: formatUSNumber(number),
            "Call Forward": null
          };
          console.log('params : ', params);

          const response = await firstValueFrom(
            this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
              headers: {
                Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
                Accept: "application/json"
              }
            })
          );

          const isExists = await this.prisma.virtualNumber.findFirst({
            where: { virtualNumber: number }
          });

          if (!isExists) {
            throw new Error("Number not found in DB");
          }

          await this.prisma.virtualNumber.update({
            where: { id: isExists.id },
            data: {
              userId: superAdmin.id,
              teamId: superAdmin.teamId,
              callFlowId: null,
              forwardNumber: null,
              campaignName: "",
              maturityThresholdValue: 0,
              duplicateThresholdValue: 0,
              totalCalls: 0,
              totalRevenue: 0,
              totalCost: 0,
              revenue: 0,
              cost: 0

            }
          });

          const monthsActive = differenceInMonths(new Date(), isExists.createdAt);

          if (monthsActive <= 6) {
            // 1. Fetch active user package
            const userPackage = await this.prisma.userPackage.findFirst({
              where: {
                userId: isExists.userId,
                status: 'ACTIVE',
              },
              orderBy: { createdAt: 'desc' },
            });

            const packageId = userPackage?.packageId;

            // Deduct 0.50 from user balance
            await this.prisma.user.update({
              where: { id: isExists.userId },
              data: {
                currentCreditAmount: {
                  decrement: new Decimal(0.5),
                },
              },
            });

            // Log the deduction as a transaction
            await this.prisma.userTransaction.create({
              data: {
                userId: isExists.userId,
                teamId: isExists.teamId,
                packageId: packageId, // Replace with actual user's package if available
                amount: new Decimal(0.5),
                transactionType: TransactionType.IN,
                transactionFor: TransactionFor.VirtualNumberDelete,
              },
            });
          }

          return {
            number,
            status: "success",
            externalResponse: response.data
          };
        } catch (error) {
          return {
            number,
            status: "failed",
            error: error?.response?.data?.message || error.message
          };
        }
      })
    );

    return deleteResults;
  }

  async fetchCallRecord(): Promise<boolean | null> {

    // Utility function to get yesterday's start and end timestamps
    function getYesterdayTimestamps() {
      const now = new Date();

      const startOfToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
      );

      const startOfYesterday = new Date(startOfToday);
      startOfYesterday.setDate(startOfYesterday.getDate() - 1);

      const endOfYesterday = new Date(startOfToday);
      endOfYesterday.setMilliseconds(-1);

      return {
        start: Math.floor(startOfYesterday.getTime() / 1000),
        end: Math.floor(endOfYesterday.getTime() / 1000)
      };
    }

    function getYesterdayStartToNowTimestamps() {
      const now = new Date();

      const startOfYesterday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - 1 // this sets to yesterday at 00:00:00
      );

      return {
        start: Math.floor(startOfYesterday.getTime() / 1000),
        end: Math.floor(now.getTime() / 1000)
      };
    }


    // Utility function to get timestamps for the last 1 hour
    function getLastHourTimestamps() {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000); // 1 hour in ms

      return {
        start: Math.floor(oneHourAgo.getTime() / 1000),
        end: Math.floor(now.getTime() / 1000),
      };
    }

    const { start, end } = getYesterdayStartToNowTimestamps();

    const params = {
      Type: "all",
      Start: start,
      End: end
    };

    console.log('start', start);
    console.log('end', end);

    try {

      console.log('apiUrl', `${this.apiUrl}`);

      console.log('BULKVS_API_TOKEN', `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`);

      const response = await firstValueFrom(
        this.httpService.get(`${this.apiUrl}/voice`, {
          headers: {
            Authorization: `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`,
            Accept: "application/json"
          },
          params
        })
      );

      const records = response.data;

      console.log('response.status', response.status);

      if (Array.isArray(records) && records.length > 0) {
        await this.storeCallRecords(records); // Call the insert method here
      }

      return true;
    } catch (error) {
      this.logger.error(
        "Error fetching voice call records",
        error?.response?.data || error.message
      );

      return null;
    }
  }

  async storeCallRecords(data: any[]): Promise<void> {
    if (!Array.isArray(data) || data.length === 0) return;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0); // Normalize to midnight
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    // 1. Check if daily_report_status already exists for this date
    const existingStatus = await this.prisma.dailyCallLogPullStatus.findFirst({
      where: { date: startOfYesterday }
    });

    if (!existingStatus) {
      await this.prisma.dailyCallLogPullStatus.create({
        data: { date: startOfYesterday, status: "INCOMPLETE" }
      });
    }

    console.log('data.length', data.length);

    for (const record of data) {
      try {
        /**
         * {
            "callStart": "2021-08-02 10:37:10",
            "durationSecs": "920",
            "callSource": "13109060901",
            "callDestination": "18005551212",
            "callID": "558ae204-ae542e95-e729bcde@0.0.0.0",
            "perMinute": "0.00",
            "amount": "0.00",
            "callType": "8YY",
            "RemoteIP": "192.168.1.102",
            "trunkGroup": "Primary",
            "tag": "CustomerA"
          }
         * 
         */
        /*
        const prismaCallLogData = {
          callStart: new Date(callLogJson.callStart),
          callDurationSec: parseInt(callLogJson.durationSecs),
          callerSource: callLogJson.callSource,
          callDestination: callLogJson.callDestination,
          callId: callLogJson.callID,
          perMinute: callLogJson.perMinute,
          amount: new Prisma.Decimal(callLogJson.amount),
          callType: callLogJson.callType,
          remoteIp: callLogJson.RemoteIP,
          trunkGroup: callLogJson.trunkGroup,
          callFlowId: 1, // replace with actual FK
          callDate: new Date(callLogJson.callStart),
        };
        */

        const existing = await this.prisma.callLog.findUnique({
          where: { callId: record.callID },
        });

        if (existing) {
          //this.logger.warn(`Call log already exists for callId: ${record.callID}`);
          continue; // or update it, or ignore it
        }

        const estTimeZone = 'America/New_York'; // Covers both EST and EDT

        const callStartUTC = zonedTimeToUtc(record.callStart, estTimeZone); // Converts to UTC

        const callLogCreated = await this.prisma.callLog.create({
          data: {
            callStart: callStartUTC,
            callDurationSec: parseFloat(record.durationSecs),
            callerSource: record.callSource,
            callDestination: formatUSNumber(record.callDestination),
            callId: record.callID,
            perMinute: record.perMinute,
            amount: new Prisma.Decimal(record.amount),
            callType: record.callType,
            remoteIp: record.RemoteIP,
            trunkGroup: record.trunkGroup,
            status: CallStatus.PENDING,
            callDate: callStartUTC
          }
        });

        console.log('callLogCreated', callLogCreated.id);

      } catch (error) {
        this.logger.error(`Failed to insert call log: ${error?.message}`, JSON.stringify(record));
        this.logger.error({
          message: "Failed to insert call log",
          record,
          error: error?.message,
        });
      }
    }
  }

  async updateCallFlow(dto: UpdateVirtualNumberCallFlowDto) {
    if (!dto.virtualNumberId || !dto.callFlowId) {
      return {
        status: 400,
        message: "virtualNumberId and callFlowId are required.",
        data: {}
      };
    }

    try {

      let assignment = false;

      const callFlow = await this.prisma.callFlow.findFirst({
        where: {
          id: dto.callFlowId
        }
      });

      if (callFlow && callFlow.forwardNumber) {
        const virtualNumber = await this.prisma.virtualNumber.findFirst({
          where: {
            id: dto.virtualNumberId
          }
        });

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

        const updateAPISuccess =
          response.status >= 200 && response.status < 300;

        const updateDBSuccess = await this.prisma.virtualNumber.update({
          where: {
            id: dto.virtualNumberId
          },
          data: {
            callFlowId: dto.callFlowId,
            campaignName: dto.campaignName,
            forwardNumber: formatUSNumber(callFlow.forwardNumber)
          }
        });
        assignment = true;
      }

      return {
        status: 200,
        message: "Successfully updated call flow.",
        data: assignment
      };
    } catch (error) {
      console.error("Error updating call flow:", error);

      return {
        status: 500,
        message: "Failed to update call flow.",
        data: {}
      };
    }
  }

  async updateForwardNumber(dto: UpdateForwardNumberDto) {
    if (!dto.virtualNumberId) {
      return {
        status: 400,
        message: "virtualNumberId is required.",
        data: {}
      };
    }

    if (!dto.virtualNumber || !dto.forwardNumber) {
      return {
        status: 400,
        message: "virtualNumber and forwardNumber are required.",
        data: {}
      };
    }

    try {
      const virtualNumber = await this.prisma.virtualNumber.findUnique({
        where: {
          id: dto.virtualNumberId
        }
      });

      if (!virtualNumber) {
        return {
          status: 404,
          message: "Virtual number not found.",
          data: {}
        };
      }

      if (dto.forwardNumber === virtualNumber.forwardNumber) {
        return {
          status: 200,
          message: "Forward number is already up-to-date.",
          data: virtualNumber
        };
      }

      const params = {
        TN: formatUSNumber(dto.virtualNumber),
        "Call Forward": formatUSNumber(dto.forwardNumber)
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
            id: dto.virtualNumberId
          },
          data: {
            forwardNumber: formatUSNumber(dto.forwardNumber),
            campaignName: dto.campaignName,
            callFlowId: null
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

  async getUnTagCallFlowVirtualNumbers(dto: UserDto) {
    try {
      const unassignedVirtualNumbers = await this.prisma.virtualNumber.findMany(
        {
          where: {
            //callFlowId: null,
            teamId: dto.teamId,
            status: "ACTIVE"
          }
        }
      );
      return {
        status: 200,
        message: "Data fetched successfully.",
        data: unassignedVirtualNumbers
      };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.message ||
        "Forward number error";

      const statusCode = error?.response?.status || 500;

      throw new HttpException(errorMessage, statusCode);
    }
  }

  async getVirtualNumberMonitization(
    user: UserDto,
    dto: VirtualNumberDetailDto
  ) {

    const virtualNumber = await this.prisma.virtualNumber.findFirst({
      where: {
        id: dto.virtualNumberId,
      },
      select: {
        id: true,
        revenue: true,
        maturityThresholdValue: true,
        duplicateThresholdValue: true
      },
    });

    if (!virtualNumber) {
      return {
        status: 404,
        message: "Virtual number not found.",
        data: null,
      };
    }

    // Now manually alias the fields
    const result = virtualNumber
      ? {
        id: virtualNumber.id,
        revenue_amount: virtualNumber.revenue,
        maturity_threshold_value: virtualNumber.maturityThresholdValue,
        duplicateThresholdValue: virtualNumber.duplicateThresholdValue,
      }
      : null;

    return {
      status: 200,
      message: "Virtual number fetched successfully.",
      data: {
        ...result,
        revenue: Number(result.revenue_amount),
        duplicateThresholdValue: result.duplicateThresholdValue
          ? Number(result.duplicateThresholdValue)
          : null,
        maturityThresholdValue: result.maturity_threshold_value
          ? Number(result.maturity_threshold_value)
          : null
      }
    };
  }

  async updateVirtualNumberMonitization(
    dto: UpdateVirtualNumberMonitizationDto
  ) {
    try {
      const result = await this.prisma.virtualNumber.update({
        where: { id: dto.virtualNumberId }, // 👈 your virtual number's id
        data: {
          maturityThresholdValue: new Prisma.Decimal(dto.maturityThresholdValue),
          revenue: new Prisma.Decimal(dto.revenue)
        }
      });
      return {
        status: 200,
        message: "Virtual number update successfully.",
        data: {
          ...result,
          revenue: Number(result.revenue),
          duplicateThresholdValue: result.duplicateThresholdValue
            ? Number(result.duplicateThresholdValue)
            : null,
          maturityThresholdValue: result.maturityThresholdValue
            ? Number(result.maturityThresholdValue)
            : null
        }
      };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.message ||
        "Forward number error";

      const statusCode = error?.response?.status || 500;

      throw new HttpException(errorMessage, statusCode);
    }
  }

  async getVirtualNumberDetail(user: UserDto, dto: VirtualNumberDetailDto) {
    const result = await this.prisma.$queryRawUnsafe<any[]>(`
      SELECT 
        vn.id AS id,
        vn.user_id AS userId,
        vn.team_id AS teamId,
        vn.call_flow_id AS callFlowId,
        vn.forward_number AS forwardNumber,
        vn.campaign_name AS campaignName,
        vn.virtual_number AS virtualNumber,
        vn.sid AS sid,
        vn.status AS status,
        vn.last_call_received AS lastCallReceived,
        vn.unrent_status AS unrentStatus,
        vn.purchase_request_id AS purchaseRequestId,
        vn.created_at AS createdAt,
        vn.updated_at AS updatedAt,
        vn.cost AS cost,
        vn.duplicate_threshold_unit AS duplicateThresholdUnit,
        vn.duplicate_threshold_value AS duplicateThresholdValue,
        vn.maturity_threshold_value AS maturityThresholdValue,
        vn.revenue AS revenue,
        vn.total_calls AS totalCalls,
        vn.total_cost AS totalCost,
        vn.total_revenue AS totalRevenue,
        cf.name AS callFlowName
      FROM virtual_numbers vn
      LEFT JOIN call_flows cf ON vn.call_flow_id = cf.id
      WHERE vn.id = ${dto.virtualNumberId}
    `);

    if (!result.length) {
      throw new NotFoundException(
        `Virtual number with ID ${dto.virtualNumberId} not found`
      );
    }

    const data = result[0];

    return {
      status: 200,
      message: "Virtual number fetched successfully.",
      data: {
        ...data,
        userId: Number(data.userId),
        teamId: Number(data.teamId),
        callFlowId: Number(data.callFlowId),
        cost: Number(data.cost),
        revenue: Number(data.revenue),
        totalCost: Number(data.totalCost),
        totalRevenue: Number(data.totalRevenue),
        duplicateThresholdValue: data.duplicateThresholdValue
          ? Number(data.duplicateThresholdValue)
          : null,
        maturityThresholdValue: data.maturityThresholdValue
          ? Number(data.maturityThresholdValue)
          : null,
        totalCalls: Number(data.totalCalls)
      }
    };
  }

  async getUnassignedVirtualNumbers(dto: UserDto) {
    try {
      // Step 1: Get all assigned virtual_number_ids
      const assignedVirtualNumberIds =
        await this.prisma.virtualNumberAssignment.findMany({
          where: {
            teamId: dto.teamId
          },
          select: {
            virtualNumberId: true
          }
        });

      // Step 2: Extract just the IDs
      const assignedIds = assignedVirtualNumberIds.map(
        (v) => v.virtualNumberId
      );

      // Step 3: Find virtual_numbers not in those IDs
      const unassignedVirtualNumbers = await this.prisma.virtualNumber.findMany(
        {
          where: {
            teamId: dto.teamId,
            status: "ACTIVE",
            id: {
              notIn: assignedIds
            }
          }
        }
      );

      return {
        status: 200,
        message: "Data fetched successfully.",
        data: unassignedVirtualNumbers
      };
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.message ||
        "Forward number error";

      const statusCode = error?.response?.status || 500;

      throw new HttpException(errorMessage, statusCode);
    }
  }

  async checkIsDuplicate(call: CallLog, virtualNumberDetails: VirtualNumber, callFlowDetails: CallFlow): Promise<boolean> {

    let isDuplicate = false;  // or however you calculate it
    const imediateDuplicateCall = await this.prisma.callLog.findFirst({
      where: {
        callerSource: call.callerSource,
        callDestination: formatUSNumber(call.callDestination),
        id: { not: call.id },
        status: CallStatus.PROCESSED
      },
      orderBy: {
        callStart: "desc" // or 'asc' if you want oldest first
      }
    });

    const duplicateThresholdUnit =
      callFlowDetails?.duplicateThresholdUnit?.trim()
        ? callFlowDetails.duplicateThresholdUnit
        : virtualNumberDetails.duplicateThresholdUnit;

    const duplicateThresholdValue =
      callFlowDetails?.duplicateThresholdValue?.toNumber() > 0
        ? callFlowDetails.duplicateThresholdValue.toNumber()
        : virtualNumberDetails?.duplicateThresholdValue?.toNumber() > 0
          ? virtualNumberDetails.duplicateThresholdValue.toNumber()
          : null;
    console.log('duplicateThresholdValue: ', duplicateThresholdValue);
    console.log('duplicateThresholdUnit: ', duplicateThresholdUnit);
    console.log('imediateDuplicateCall: ', imediateDuplicateCall);
    if (imediateDuplicateCall && imediateDuplicateCall.callStart) {
      isDuplicate = isDuplicateCall(
        call.callStart,
        imediateDuplicateCall.callStart,
        duplicateThresholdUnit,
        duplicateThresholdValue
      );
    }
    return isDuplicate;

  }

  async checkIsMatured(call: CallLog, virtualNumberDetails: VirtualNumber, callFlowDetails: CallFlow): Promise<boolean> {
    let isMatured = false;
    const maturityThresholdValue =
      callFlowDetails?.maturityThresholdValue?.toNumber() > 0
        ? callFlowDetails.maturityThresholdValue.toNumber()
        : virtualNumberDetails?.maturityThresholdValue?.toNumber() > 0
          ? virtualNumberDetails.maturityThresholdValue.toNumber()
          : null;
    console.log('maturityThresholdValue ', maturityThresholdValue);
    const maturityValue = Number(maturityThresholdValue);
    console.log('maturityValue ', maturityValue);
    if (call.callDurationSec >= maturityValue) {
      isMatured = true;  // or however you calculate it
    }
    return isMatured;
  }

  async calculateCallCost(call: CallLog, billingPackageData: BillingPackage): Promise<number> {
    const callDurationMin = call.callDurationSec / 60;
    console.log('callDurationMin', callDurationMin);
    console.log('costPerCallMinute', billingPackageData.costPerCallMinute);

    const costPerMinute = billingPackageData.costPerCallMinute.toNumber();
    const rawCost = callDurationMin * costPerMinute;

    // Convert to cents, ceil, then back to dollars
    const callCostRaw = Math.ceil(rawCost * 100) / 100;

    const callCost = parseFloat(callCostRaw.toFixed(2));

    console.log('callCost', callCost);

    return callCost;
  }

  async processCallLog(call: CallLog, virtualNumberDetails: VirtualNumber) {

    const { id, callStart, callDurationSec, callerSource, callDestination, callType } =
      call;

    if (!virtualNumberDetails) {
      await this.prisma.callLog.update({
        where: { id },
        data: {
          status: CallStatus.INVALID,
          note: 'Skip if no virtual number found'
        }
      });
      return;
    }

    //console.log('virtualNumberDetails', virtualNumberDetails);

    const userData = await this.prisma.user.findFirst({
      where: {
        id: virtualNumberDetails.userId
      }
    });

    // Skip if no userData found
    if (!userData) {
      await this.prisma.callLog.update({
        where: { id },
        data: {
          status: CallStatus.INVALID,
          note: 'Skip if no userData found'
        }
      });
      return;
    }

    //console.log('userData', userData);

    const userPackageData = await this.prisma.userPackage.findFirst({
      where: {
        userId: userData.id
      }
    });

    // Skip if no userPackageData found
    if (!userPackageData) {
      await this.prisma.callLog.update({
        where: { id },
        data: {
          status: CallStatus.INVALID,
          note: 'Skip if no userPackageData found'
        }
      });
      return;
    }

    //console.log('userPackageData', userPackageData);

    const billingPackageData = await this.prisma.billingPackage.findFirst({
      where: {
        id: userPackageData.packageId
      }
    });

    // Skip if no billingPackageData found
    if (!billingPackageData) {
      await this.prisma.callLog.update({
        where: { id },
        data: {
          status: CallStatus.INVALID,
          note: 'Skip if no billingPackageData found'
        }
      });
      return;
    }

    //console.log('billingPackageData', billingPackageData);

    const callFlowDetails = await this.prisma.callFlow.findFirst({
      where: {
        userId: userData.id,
        forwardNumber: virtualNumberDetails.forwardNumber
      }
    });

    console.log('callFlowDetails', callFlowDetails);

    const callerSourceNumber = formatUSNumber(callerSource);

    console.log('callerSourceNumber ', callerSourceNumber);

    console.log('callerSource ', callerSource);

    let contactId: bigint = null;

    if (callerSourceNumber) {

      const callerDetails = await this.prisma.contact.findFirst({
        where: {
          number: callerSourceNumber,
          userId: virtualNumberDetails.userId
        }
      });

      if (callerDetails) {
        contactId = callerDetails.id;
      } else {
        const newContact = await this.prisma.contact.create({
          data: {
            number: formatUSNumber(callerSource),
            firstName: "Unknown",
            lastName: "Unknown",
            userId: virtualNumberDetails.userId,
            teamId: virtualNumberDetails.teamId,
            referredVirtualNumber: formatUSNumber(callDestination),
            log: {}
          },
          select: { id: true }
        });
        contactId = newContact.id;
      }
    }

    const callCost = await this.calculateCallCost(call, billingPackageData);

    console.log('callCost', callCost);

    const isDuplicate = await this.checkIsDuplicate(call, virtualNumberDetails, callFlowDetails);

    console.log('isDuplicate', isDuplicate);

    const isMatured = await this.checkIsMatured(call, virtualNumberDetails, callFlowDetails);

    console.log('isMatured', isMatured);

    const userDataUpdate = await this.prisma.user.update({
      where: { id: userData.id },
      data: {
        currentCreditAmount: {
          decrement: callCost // this is the magic Prisma way to subtract
        }
      }
    });

    // insert user transaction
    const userTransactionData = await this.prisma.userTransaction.create({
      data: {
        userId: virtualNumberDetails.userId,
        teamId: virtualNumberDetails.teamId, // optional, only if teamId exists
        packageId: billingPackageData.id, // the active package user is using
        callLogId: call.id,
        amount: callCost, // must be a number or Decimal
        transactionType: "OUT",
        transactionFor: TransactionFor.Call
      }
    });

    console.log('userTransactionData', userTransactionData);

    const revenueValue =
      callFlowDetails?.revenue?.toNumber() > 0
        ? callFlowDetails.revenue.toNumber()
        : virtualNumberDetails?.revenue?.toNumber() > 0
          ? virtualNumberDetails.revenue.toNumber()
          : null;

    console.log('revenueValue ', revenueValue);

    console.log('isDuplicate ', isDuplicate);
    // Convert to number safely
    const revenueValueInNumber = Number(revenueValue);
    console.log('revenueValueInNumber ', revenueValueInNumber);

    const updateDataForCallFow: any = {
      totalCalls: { increment: 1 },
      totalCost: { increment: callCost }
    };

    if (isMatured && !isDuplicate) {
      updateDataForCallFow.totalRevenue = { increment: revenueValueInNumber };
    }

    // Update CallFlow
    if (callFlowDetails) {

      await this.prisma.callFlow.update({
        where: {
          id: callFlowDetails.id
        },
        data: updateDataForCallFow
      });

    }

    // ✅ Extend updateData into a new object with additional fields
    const extendedUpdateDataForVirtualNumber = {
      ...updateDataForCallFow,
      lastCallReceived: callStart
    };

    // Update Virtual Number
    await this.prisma.virtualNumber.update({
      where: {
        id: virtualNumberDetails.id
      },
      data: extendedUpdateDataForVirtualNumber
    });

    // Base data
    const baseUpdateDataForCallLog: any = {
      userId: virtualNumberDetails.userId,
      contactId: contactId,
      teamId: virtualNumberDetails.teamId,
      virtualNumberId: virtualNumberDetails.id,
      callFlowId: virtualNumberDetails.callFlowId,
      callCost: callCost,
      status: "PROCESSED",
      forwardNumber: formatUSNumber(
        callFlowDetails?.forwardNumber ?? virtualNumberDetails.forwardNumber
      )
    };

    // Conditionally add isDuplicate and isMatured
    if (isDuplicate) {
      baseUpdateDataForCallLog.isDuplicate = "YES";
    }

    if (isMatured) {
      baseUpdateDataForCallLog.isMatured = "YES";
    }

    if (isMatured && !isDuplicate) {
      baseUpdateDataForCallLog.revenue = revenueValueInNumber
    }

    await this.prisma.callLog.update({
      where: {
        id: id
      },
      data: baseUpdateDataForCallLog
    });

  }

  async processInBoundCallLogRecord(call: CallLog) {

    const formatGivenUSNumber = formatUSNumber(call.callDestination);
    // Fetch virtual number
    const virtualNumberDetails = await this.prisma.virtualNumber.findFirst({
      where: {
        virtualNumber: formatGivenUSNumber
      }
    });

    this.processCallLog(call, virtualNumberDetails);

  }

  async processOutBoundCallLogRecord(call: CallLog) {

    const { id, callStart, callDurationSec, callerSource, callDestination, callType } =
      call;
    const formatGivenUSNumber = formatUSNumber(call.callDestination);
    // Fetch virtual number
    const virtualNumberDetails = await this.prisma.virtualNumber.findFirst({
      where: {
        forwardNumber: formatGivenUSNumber
      }
    });

    this.processCallLog(call, virtualNumberDetails);

  }

  async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async processCalllogDataMigration() {

    type MissMatchCallLogData = {
      callLogId: number;          // bigint unsigned → map to number (if values can exceed JS safe int, use bigint)
      callLogUserId: number;
      callLogTeamId: number | null;
      callDestination: string | null;

      contactId: number;
      contactUserId: number;
      contactNumber: string;
      contactFirstName: string | null;
      contactLastName: string | null;
    };

    // Pull everything needed in one go (add LIMIT/OFFSET if the dataset is huge)
    const rows = await this.prisma.$queryRaw<MissMatchCallLogData[]>`
    SELECT
      cl.id                 AS callLogId,
      cl.user_id            AS callLogUserId,
      cl.team_id            AS callLogTeamId,
      cl.call_destination   AS callDestination,

      c.id                  AS contactId,
      c.user_id             AS contactUserId,
      c.number              AS contactNumber,
      c.first_name          AS contactFirstName,
      c.last_name           AS contactLastName
    FROM call_logs cl
    JOIN contacts c ON cl.contact_id = c.id
    WHERE cl.status = 'PROCESSED'
      AND cl.user_id <> c.user_id limit 100
  `;

    console.log('rows.length', rows.length);

    for (const row of rows) {

      const {
        callLogId,
        callLogUserId,
        callLogTeamId,
        callDestination,

        contactId,
        contactUserId,
        contactNumber,
        contactFirstName,
        contactLastName
      } = row;

      console.log('Processing callLogId:', callLogId);
      // console.log('Processing contactId:', contactId);
      // console.log('Processing callLogUserId:', callLogUserId);
      // console.log('Processing contactUserId:', contactUserId);
      // console.log('Processing contactNumber:', contactNumber);
      // console.log('Processing contactFirstName:', contactFirstName);
      // console.log('Processing contactLastName:', contactLastName);
      // console.log('Processing callDestination:', callDestination);
      // console.log('Processing callLogTeamId:', callLogTeamId);

      try {

        // phone normalization
        const referredVirtualNumber =
          formatUSNumber(callDestination) ?? callDestination ?? null;

        console.log('referredVirtualNumber:', referredVirtualNumber);

        // 1. If no matching contact, create a new one and update call_log
        // Atomic: create contact + update call log
        const result = await this.prisma.$transaction(async (tx) => {
          const newContact = await tx.contact.create({
            data: {
              userId: callLogUserId,
              teamId: callLogTeamId, // can be null
              number: contactNumber,
              referredVirtualNumber, // can be null
              status: 'ACTIVE', // enum: 'ACTIVE' | 'INACTIVE' | 'DELETED' | 'TRIALING'
              firstName: contactFirstName ?? 'Unknown',
              lastName: contactLastName ?? 'Unknown',
              log: {}, // or leave undefined to keep it NULL
            },
            select: { id: true },
          });

          const updated = await tx.callLog.update({
            where: { id: callLogId },
            data: { contactId: newContact.id },
            select: { id: true },
          });

          return { newContactId: newContact.id, updatedId: updated.id };

        });

        console.log(`Created new contact ID ${result.newContactId} and updated call log ID ${callLogId}`);

      } catch (err) {
        console.error(
          `Failed callLogId=${callLogId}:`,
          (err as Error).message || err,
        );
      }

    }

  }

  async processCallLogRecords() {

    let processingSet = new Set<string>();

    while (true) {

      const pendingCalls = await this.prisma.callLog.findMany({
        where: {
          status: "PENDING"
        },
        take: 10 // 🔥 Limits to 10 records
      });

      console.log("Pending calls ===>", pendingCalls.length);

      if (pendingCalls.length === 0) { break; }

      for (const call of pendingCalls) {

        const { id, callerSource, callDestination } =
          call;
        const lockKey = `${callerSource}-${callDestination}`;
        console.log('lockKey: ', lockKey);
        // ✅ Check if this pair is already being processed
        if (processingSet.has(lockKey)) {
          console.log(`Skipped ${lockKey}, already processing`);
          continue;
        }
        // ✅ Lock the combination
        processingSet.add(lockKey);

        try {
          // ✅ Sleep before each call (optional) 
          await this.sleep(1000);
          const updatedCallLogData = await this.prisma.callLog.update({
            where: { id },
            data: {
              status: CallStatus.PROCESSING
            }
          });
          this.processCallLogRecordInBatch([call]);

          // ✅ Sleep after each call (optional)
          await this.sleep(1000);

        } catch (err) {
          console.error(`Failed to process call ID ${id}`, err);
          // Optionally revert status or mark as ERROR
        } finally {
          // ✅ Unlock the combination
          processingSet.delete(lockKey);
        }

      }

    }

  }

  async processCallLogRecordInBatch(callLogs: CallLog[]) {

    for (const call of callLogs) {

      const { id, callType } =
        call;

      console.log("callType ===>", callType);

      if (callType === 'outbound' || callType === '8YY') {
        this.processOutBoundCallLogRecord(call);
      } else if (callType === 'inbound') {
        this.processInBoundCallLogRecord(call);
      } else {
        await this.prisma.callLog.update({
          where: { id },
          data: {
            status: CallStatus.INVALID,
            note: 'Invalid callType'
          }
        });
      }

    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0); // Normalize to midnight
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    // 1. Check if daily_report_status already exists for this date
    const updateStatus = await this.prisma.dailyCallLogPullStatus.updateMany({
      where: { date: startOfYesterday },
      data: {
        status: "COMPLETE"
      }
    });

  }

  async virtualNumberAutoRenew() {
    // Fixed date handling — avoid mutating the same date object
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const warningDate = new Date();
    const warningEnd = new Date();
    warningEnd.setUTCDate(warningEnd.getUTCDate() + 2);

    console.log("warningStart", warningDate);
    console.log("warningEnd", warningEnd);

    // Fetch virtual numbers with nextBillingAt on warning day
    const warningVirtualNumbers = await this.prisma.virtualNumber.findMany({
      where: {
        status: "ACTIVE",
        nextBillingAt: {
          gte: warningDate,
          lte: warningEnd,
        },
      },
      include: {
        user: true,
      },
    });

    console.log("warningVirtualNumbers", warningVirtualNumbers);

    // Group by user for warning email
    const warningMap = new Map<bigint, Array<{ numberId: number; nextBillingAt: Date }>>();

    for (const vn of warningVirtualNumbers) {
      if (!vn.userId) continue;
      const arr = warningMap.get(vn.userId) || [];
      arr.push({ numberId: Number(vn.id), nextBillingAt: vn.nextBillingAt });
      warningMap.set(vn.userId, arr);
    }

    // Send warning email per user
    for (const [userId, numbers] of warningMap.entries()) {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user || !user.email) continue;

      const subject = "Upcoming Virtual Number Renewal Reminder";
      const numberList = numbers
        .map(n => `- Virtual Number ID: ${n.numberId}, Renewal Date: ${n.nextBillingAt.toDateString()}`)
        .join("\n");
      const fullName = `${user.firstName} ${user.lastName || ""}`.trim();

      const body = `
            Hello ${fullName || "User"},

            This is a friendly reminder that the following virtual number(s) are due for renewal in 2 days:

            ${numberList}

            Please ensure you have sufficient credit in your account to avoid service interruption.

            <br/>
            <p>Best regards,</p>
            <p>VoiceTotal Notification System</p>

            `;

      try {
        await this.emailService.sendEmail({
          to: user.email,
          subject,
          body,
          user_id: BigInt(user.id),
          team_id: user.teamId ? BigInt(user.teamId) : undefined,
        });
      } catch (error) {
        this.logger.error(`Failed to send renewal warning email to user ${userId}`, error);
      }
    }

    // Fetch active virtual numbers due for renewal today
    const virtualNumbers = await this.prisma.virtualNumber.findMany({
      where: {
        status: "ACTIVE",
        nextBillingAt: {
          gte: startOfToday,
          lte: endOfToday,
        },
      },
    });

    // Map to accumulate renewal stats per user
    type RenewalStats = { count: number; totalCost: number };
    const userRenewalStats = new Map<bigint, RenewalStats>();

    for (const virtualNumber of virtualNumbers) {
      try {
        // Fetch user info
        const user = await this.prisma.user.findUnique({ where: { id: virtualNumber.userId } });
        if (!user) {
          console.error(`User with ID ${virtualNumber.userId} not found`);
          continue;
        }

        const userPackageData = await this.prisma.userPackage.findFirst({
          where: {
            userId: user.id,
            status: PackageStatus.ACTIVE
          }
        });

        if (!userPackageData) {
          console.error(`User with ID userPackageData not found`);
          continue;
        }

        const billingPackageData = await this.prisma.billingPackage.findFirst({
          where: {
            id: userPackageData.packageId
          }
        });

        if (!billingPackageData) {
          console.error(`User with ID billingPackageData not found`);
          continue;
        }

        // Determine if number is toll-free
        const areaCode = parseAreaCode(virtualNumber.virtualNumber);
        const isTollFree = areaCode ? isTollFreeAreaCode(areaCode as TollFreeAreaCode) : false;

        let renewalCost = billingPackageData.costPerVirtualNumber.toNumber();

        if (isTollFree) {

          renewalCost = 1.5;

          const tollfreeRenewCost = await this.prisma.globalUserSetting.findFirst({
            where: {
              settingKey: 'tollFreeNumberRenew'
            }
          });

          if (tollfreeRenewCost) {
            const rawValue = tollfreeRenewCost.settingValue?.trim();
            const value = rawValue ? Number(rawValue) : NaN;
            renewalCost = !rawValue || isNaN(value) ? 1.5 : value;
          } else {
            const tollfreeRenewCostData = await this.prisma.globalUserSetting.create({
              data: {
                settingKey: 'tollFreeNumberRenew',
                settingValue: '1.5',
                status: 'ACTIVE'
              }
            });
            console.log('tollfreeRenewCostData', tollfreeRenewCostData);
          }

        }

        // Decrement user's currentCreditAmount by costPerVirtualNumber
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            currentCreditAmount: {
              decrement: renewalCost,
            },
          },
        });

        // Update nextBillingAt to 29 days later
        const nextBillingDate = new Date();
        nextBillingDate.setDate(nextBillingDate.getDate() + 29);

        await this.prisma.virtualNumber.update({
          where: { id: virtualNumber.id },
          data: {
            nextBillingAt: nextBillingDate,
          },
        });

        // Create userTransaction record
        await this.prisma.userTransaction.create({
          data: {
            userId: virtualNumber.userId,
            teamId: virtualNumber.teamId,
            packageId: BigInt(billingPackageData.id), // Ensure Prisma supports BigInt here
            amount: renewalCost,
            transactionType: "OUT",
            transactionFor: "VirtualNumberRenew", // Adjust enum/string if needed
          },
        });

        // Accumulate stats per user
        const stats = userRenewalStats.get(virtualNumber.userId) || { count: 0, totalCost: 0 };
        stats.count += 1;
        stats.totalCost += renewalCost;
        userRenewalStats.set(virtualNumber.userId, stats);

      } catch (error) {
        console.error(`Error processing virtual number ${virtualNumber.id}:`, error);
      }
    }

    // After processing all renewals, send email notifications to each user
    for (const [userId, stats] of userRenewalStats.entries()) {
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user || !user.email) {
        console.warn(`Skipping email notification: No user or email for userId ${userId}`);
        continue;
      }

      const fullName = `${user.firstName} ${user.lastName || ""}`.trim();

      const subject = 'Your Virtual Numbers Have Been Renewed';
      const body = `
          Hello ${fullName || 'User'},

          This is a confirmation that your virtual numbers have been successfully renewed.

          Total renewed numbers: ${stats.count}
          Total cost deducted: $${stats.totalCost.toFixed(2)}

          Thank you for your continued trust.

          <br/>
          <p>Best regards,</p>
          <p>VoiceTotal Notification System</p>

          `;

      try {
        await this.emailService.sendEmail({
          to: user.email,
          subject,
          body,
          user_id: BigInt(user.id),
          team_id: user.teamId ? BigInt(user.teamId) : undefined,
        });
      } catch (emailError) {
        this.logger.error(`Failed to send renewal email to user ${userId}`, emailError);
      }
    }
  }

  async getCallLogDetails(dto: CommonFilterDto, CallLogDetails: CallLogDetails) {
    const { searchKey, skip, take, orderBy, needPagination } = prepareCommonQueryParams(dto);

    const orderKey = Object.keys(orderBy)[0];
    const orderDirection = Object.values(orderBy)[0];

    // Log input parameters for debugging
    // console.log('Input CallLogDetails:', CallLogDetails);
    // console.log('Input CommonFilterDto:', dto);

    // Build where clauses and parameters
    let whereClauses = [`cl.virtual_number_id = ?`];
    const params: any[] = [CallLogDetails.virtualNumberId];

    // Add date range filtering if provided
    if (CallLogDetails.from_date && CallLogDetails.to_date) {
      // Parse dates (handle string inputs like '2025-03-15')
      let fromDate = new Date(CallLogDetails.from_date);
      let toDate = new Date(CallLogDetails.to_date);

      // If input is YYYY-MM-DD, ensure proper parsing
      if (typeof CallLogDetails.from_date === 'string') {
        fromDate = new Date(CallLogDetails.from_date + 'T00:00:00.000Z');
      }
      if (typeof CallLogDetails.to_date === 'string') {
        toDate = new Date(CallLogDetails.to_date + 'T23:59:59.999Z'); // Include end of day
      }

      // Validate dates
      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
        throw new Error(`Invalid date format: from_date=${CallLogDetails.from_date}, to_date=${CallLogDetails.to_date}`);
      }

      // Format dates for SQL (YYYY-MM-DD HH:MM:SS)
      const formattedFromDate = fromDate.toISOString().slice(0, 19).replace('T', ' ');
      const formattedToDate = toDate.toISOString().slice(0, 19).replace('T', ' ');

      whereClauses.push(`cl.call_date BETWEEN ? AND ?`);
      params.push(formattedFromDate, formattedToDate);

      // console.log('Date range filter applied:', { formattedFromDate, formattedToDate });
    } else {
      // console.log('No date range filter applied');
    }

    // Add search key filtering if provided
    if (searchKey) {
      whereClauses.push(`
            (LOWER(cl.caller_source) LIKE LOWER(CONCAT('%', ?, '%')) 
            OR LOWER(cl.call_destination) LIKE LOWER(CONCAT('%', ?, '%')))
        `);
      params.push(searchKey, searchKey);
    }

    // Count query for pagination
    const countQuery = `
        SELECT COUNT(*) AS total
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        WHERE ${whereClauses.join(" AND ")}
    `;

    // Clone parameters for count query
    const countParams = [...params];

    // Main query for call log details
    const dataQuery = `
        SELECT
            cl.id,
            cl.virtual_number_id,
            cl.caller_source,
            cl.call_destination,
            cl.forward_number,
            cl.call_duration_sec,
            cl.status,
            cl.call_date,
            cl.call_type,
            cl.caller_name,
            cl.calling_area,
            cl.is_duplicate,
            cl.is_matured,
            cl.revenue,
            cl.amount,
            cl.call_id,
            vn.virtual_number,
            vn.campaign_name
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        WHERE ${whereClauses.join(" AND ")}
        ORDER BY cl.${orderKey} ${orderDirection}
        ${needPagination ? `LIMIT ? OFFSET ?` : ""}
    `;

    // Add pagination parameters if needed
    if (needPagination) {
      params.push(take, skip);
    }

    // Log the query and parameters for debugging
    // console.log('Executing dataQuery:', dataQuery);
    // console.log('With parameters:', params);

    // Execute both queries
    try {
      const [results, countResult] = await Promise.all([
        this.prisma.$queryRawUnsafe(dataQuery, ...params),
        this.prisma.$queryRawUnsafe(countQuery, ...countParams),
      ]);

      const total = Number(countResult[0]?.total ?? 0);

      // Transform results to ensure numeric and decimal fields are properly typed
      const transformedResults = (results as any).map((item: any) => ({
        ...item,
        id: Number(item.id),
        virtual_number_id: Number(item.virtual_number_id),
        call_duration_sec: item.call_duration_sec ? Number(item.call_duration_sec) : null,
        revenue: item.revenue ? Number(item.revenue) : 0,
        amount: item.amount ? Number(item.amount) : null,
      }));

      return returnSuccess(
        200,
        "Call log details fetched successfully",
        transformedResults,
        {
          total,
          page: dto.page ?? 1,
          perPage: dto.perPage ?? 10,
          totalPages: Math.ceil(total / (dto.perPage ?? 10)),
        }
      );
    } catch (error) {
      console.error('Error executing queries:', error);
      throw new Error('Failed to fetch call log details');
    }
  }

  async getPerformanceReportOfVirtualNumber(dto: GetPerformanceReportOfVirtualNumber, user: UserDto) {

    const virtualNumber = await this.prisma.virtualNumber.findUnique({
      where: {
        id: dto.virtualNumberId,
        userId: user.id
      },
    });

    if (!virtualNumber) {
      throw new NotFoundException('Virtual number not found.');
    }

    const callLogs = await this.prisma.callLog.findMany({
      where: {
        virtualNumberId: dto.virtualNumberId,
        userId: user.id
      },
    });

    const duplicateCalls = callLogs.filter(log => log.isDuplicate === 'YES').length;
    const uniqueCalls = callLogs.filter(log => log.isDuplicate === 'NO').length;

    const today = new Date();
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);

    const callLogsOfMonth = await this.prisma.callLog.findMany({
      where: {
        virtualNumberId: dto.virtualNumberId,
        userId: user.id,
        callDate: {
          gte: startOfMonth,
          lte: endOfMonth,
        },
      },
    });

    const totalCallsOfMonth = callLogsOfMonth.length;

    const totalCalls = callLogs.length;
    const totalDuration = callLogs.reduce((acc, log) => acc + log.callDurationSec, 0);
    const averageDuration = totalDuration / totalCalls;
    let totalRevenue = parseFloat(virtualNumber.totalRevenue.toFixed(2));

    // console.log("totalRevenue", totalRevenue);

    return {
      totalCalls,
      duplicateCalls,
      uniqueCalls,
      totalDuration,
      averageDuration,
      totalRevenue,
      totalCallsOfMonth
    };

  }

  async nameAndIdListByUser(user: UserDto) {

    const role = user.roleName;

    let virtualNumbers: { id: number; campaignName: string }[] = [];

    if (role === 'Administrator') {
      virtualNumbers = await this.prisma.$queryRawUnsafe(`
      SELECT
        vn.id,
        vn.campaign_name AS campaignName
      FROM virtual_numbers vn
      WHERE vn.user_id = ${user.id}
    `);
    } else if (role === 'Manager') {
      virtualNumbers = await this.prisma.$queryRawUnsafe(`
      SELECT
        vn.id,
        vn.campaign_name AS campaignName
      FROM virtual_number_assignments vna
      JOIN virtual_numbers vn ON vna.virtual_number_id = vn.id
      WHERE vna.user_id = ${user.id}
        AND vna.status = 'ACTIVE'
    `);
    }

    return returnSuccess(200, 'VirtualNumber fetched successfully', virtualNumbers);
  }


  async topRevenueGeneratedNumbers(user: UserDto) {

    const virtualNumbers = await this.prisma.virtualNumber.findMany({
      where: {
        userId: user.id,
      },
      orderBy: {
        totalRevenue: 'desc',
      },
      take: 20,
    });

    return returnSuccess(
      200,
      "Top revenue generating virtual numbers fetched successfully",
      virtualNumbers
    );
  }

  async submitBulkAssignVirtualNumbersRequest(
    user: UserDto,
    dto: AssignVirtualNumbersDto
  ) {
    const userRequest = await this.prisma.userRequest.create({
      data: {
        userId: BigInt(user.id),
        type: RequestType.BulkVNAddToCallFlow,
        requestBody: dto as any,
        status: RequestStatus.QUEUE,
        requestAt: new Date(),
      }
    });

    return {
      success: true,
      message: "Bulk VN assignment request has been queued.",
      requestId: userRequest.id,
    };
  }

  async processBulkVNAssignmentUserRequestLog() {

    const pendingLogs = await this.prisma.userRequestLog.findMany({
      where: {
        type: RequestType.BulkVNAddToCallFlow,
        status: RequestLogStatus.QUEUE
      }
    });

    console.log('processBulkVNAssignmentUserRequestLog queue size :', pendingLogs.length);

    for (const log of pendingLogs) {

      try {

        // Update log status to PROCESSING
        await this.prisma.userRequestLog.update({
          where: { id: log.id },
          data: {
            status: RequestLogStatus.PROCESSING
          }
        });

        const { callFlowId, virtualNumberId: vnId, forwardNumber } = log.requestData as {
          callFlowId: number;
          virtualNumberId: number;
          forwardNumber: string;
        };

        if (!vnId || !callFlowId || !forwardNumber) {
          await this.prisma.userRequestLog.update({
            where: { id: log.id },
            data: {
              status: RequestLogStatus.FAILED,
              message: 'Missing required fields: virtualNumberId, callFlowId or forwardNumber.'
            }
          });
          continue;
        }

        const callFlow = await this.prisma.callFlow.findUnique({ where: { id: callFlowId } });
        if (!callFlow) {
          await this.prisma.userRequestLog.update({
            where: { id: log.id },
            data: {
              status: RequestLogStatus.FAILED,
              message: 'CallFlow not found.'
            }
          });
          continue;
        }

        const virtualNumber = await this.prisma.virtualNumber.findUnique({ where: { id: vnId } });

        if (!virtualNumber) {
          await this.prisma.userRequestLog.update({
            where: { id: log.id },
            data: {
              status: RequestLogStatus.FAILED,
              message: 'VirtualNumber not found.'
            }
          });
          continue;
        }

        const params = {
          TN: formatUSNumber(virtualNumber.virtualNumber),
          "Call Forward": formatUSNumber(forwardNumber),
        };

        const response = await firstValueFrom(
          this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
            headers: {
              Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
              Accept: "application/json"
            }
          })
        );

        console.log('Call Forward update response status :', response.status);

        const updateAPISuccess = response.status >= 200 && response.status < 300;

        if (!updateAPISuccess) {
          await this.prisma.userRequestLog.update({
            where: { id: log.id },
            data: {
              status: RequestLogStatus.FAILED,
              message: `API call failed with status ${response.status}.`
            }
          });
          continue;
        }

        // Update virtual number with call flow info
        await this.prisma.virtualNumber.update({
          where: { id: vnId },
          data: {
            callFlowId: callFlow.id,
            forwardNumber: formatUSNumber(forwardNumber)
          }
        });

        // Mark as SUCCESS
        await this.prisma.userRequestLog.update({
          where: { id: log.id },
          data: {
            status: RequestLogStatus.SUCCESS,
            message: 'Virtual number assigned successfully.'
          }
        });

      } catch (error) {
        const errMsg = error.message || 'Unknown error';
        await this.prisma.userRequestLog.update({
          where: { id: log.id },
          data: {
            status: RequestLogStatus.FAILED,
            message: `Internal error: ${errMsg.length > 50 ? errMsg.slice(0, 50) + '...' : errMsg}`
          }
        });
      }
    }

    return {
      success: true,
      message: `${pendingLogs.length} VN assignment log(s) processed.`
    };
  }


  async processBulkVNAssignmentRequests() {

    const pendingRequests = await this.prisma.userRequest.findMany({
      where: {
        type: RequestType.BulkVNAddToCallFlow,
        status: RequestStatus.QUEUE
      }
    });

    console.log('processBulkVNAssignmentRequests queue size :', pendingRequests.length);

    for (const request of pendingRequests) {

      await this.prisma.userRequest.update({
        where: { id: request.id },
        data: { status: RequestStatus.PROCESSING }
      });

      const { callFlowId, virtualNumberIds } = request.requestBody as unknown as AssignVirtualNumbersDto;

      const callFlow = await this.prisma.callFlow.findFirst({
        where: {
          id: callFlowId,
          userId: request.userId ?? undefined
        }
      });

      if (!callFlow) {

        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.FAILED,
            message: 'CallFlow not found or access denied.',
          }
        });

        continue;

      }

      if (!virtualNumberIds || virtualNumberIds.length == 0) {
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.FAILED,
            message: 'virtualNumberIds is empty.',
          }
        });

        continue;
      }

      for (const vnId of virtualNumberIds) {

        const userRequestLogData = await this.prisma.userRequestLog.create({
          data: {
            userId: request.userId,
            userRequestId: request.id,
            type: request.type,
            requestData: { 'virtualNumberId': vnId, 'callFlowId': callFlowId, 'forwardNumber': callFlow.forwardNumber },
            message: '',
            status: RequestLogStatus.QUEUE,
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });

        console.log('userRequestLogData', userRequestLogData.id);

      }

      await this.prisma.userRequest.update({
        where: { id: request.id },
        data: { status: RequestStatus.PROCESSED }
      });

    }

    await this.processBulkVNAssignmentUserRequestLog();

    return {
      success: true,
      message: `${pendingRequests.length} bulk VN assignment requests processed.`
    };
  }

  async createBulkOrderRequest(user: UserDto, dto: BulkOrderVirtualNumbersDto) {
    let finalForwardNumber: string | null = null;
    let callFlowId: bigint | null = null;

    if (dto.call_flow_id) {
      const callFlow = await this.prisma.callFlow.findUnique({
        where: { id: BigInt(dto.call_flow_id) }
      });
      if (!callFlow) throw new BadRequestException("Invalid call_flow_id");
      if (!callFlow.forwardNumber) throw new BadRequestException("Call flow has no forward number");
      finalForwardNumber = formatUSNumber(callFlow.forwardNumber);
      callFlowId = callFlow.id;
    } else if (dto.forward_number) {
      finalForwardNumber = formatUSNumber(dto.forward_number);
    } else {
      throw new BadRequestException("Either call_flow_id or forward_number is required");
    }

    const userRequest = await this.prisma.userRequest.create({
      data: {
        userId: user.id,
        type: "BulkPurchase",
        requestAt: new Date(),
        scheduleAt: null,
        status: "QUEUE",
        message: `Queued bulk VN purchase request (${dto.max_numbers})`,
        requestBody: {
          ...dto,
          forward_number: finalForwardNumber,
        }
      }
    });

    return {
      success: true,
      message: "Bulk order request queued successfully.",
      requestId: userRequest.id
    };
  }

  async processQueuedOrders() {

    const queuedRequestLogs = await this.prisma.userRequestLog.findMany({
      where: {
        type: RequestType.BulkPurchase,
        status: RequestLogStatus.QUEUE
      }
    });

    console.log('queuedRequestLogs', queuedRequestLogs.length);

    type requestLogData = {
      tn: string,
      forwardNumber: string,
      callFlowId: number,
      areaCode: string,
      campaignName: string
    }

    for (const requestLog of queuedRequestLogs) {
      const requestBody = requestLog.requestData as any;

      //Processing 
      await this.prisma.userRequestLog.update({
        where: { id: requestLog.id },
        data: {
          status: RequestLogStatus.PROCESSING
        }
      });

      try {
        const user = await this.prisma.user.findUnique({
          where: { id: requestLog.userId }
        });

        if (!user) {
          await this.prisma.userRequestLog.update({
            where: { id: requestLog.id },
            data: {
              status: RequestLogStatus.FAILED,
              message: "User not found"
            }
          });
          continue;
        }

        const userCredit = Number(user.currentCreditAmount);
        if (isNaN(userCredit) || userCredit < 1) {
          await this.logFailure(Number(requestLog.id), { ...requestBody }, 'Insufficient credit');
          continue;
        }

        const requestLogData = requestLog.requestData as requestLogData;
        const formattedTN = formatUSNumber(requestLogData.tn);

        console.log('requestLogData', requestLogData);

        // Step 2: Place order
        const orderRes = await firstValueFrom(this.httpService.post(`${this.apiUrl}/orderTn`, {
          TN: requestLogData.tn,
          Sms: true,
          Mms: false,
          "Call Forward": requestLogData.forwardNumber
        }, {
          headers: {
            Authorization: `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`,
            Accept: "application/json"
          }
        }));

        const orderStatus = orderRes.status;
        console.log('orderStatus', orderStatus);

        if (orderRes.status >= 200 && orderRes.status < 300) {
          // Step 3: Fetch user and billing info
          const responseData = orderRes.data;
          console.log('responseData', responseData);
          const user = await this.prisma.user.findUnique({
            where: { id: requestLog.userId }
          });

          const userPackage = await this.prisma.userPackage.findFirst({
            where: { userId: user.id }
          });

          const billingPackage = await this.prisma.billingPackage.findFirst({
            where: { id: userPackage.packageId }
          });

          const perNumberCost = billingPackage.costPerVirtualNumber;
          const tollFreeCost = new Prisma.Decimal(1);
          const isTollFree = isTollFreeAreaCode(requestLogData.areaCode as TollFreeAreaCode);
          const totalNumbers = 1;

          // Step 4: Upsert toll-free global setting if needed
          if (isTollFree) {

            await this.prisma.globalUserSetting.upsert({
              where: { settingKey: 'tollFreeVirtualNumber' },
              update: { settingValue: '1', updatedAt: new Date() },
              create: {
                settingKey: 'tollFreeVirtualNumber',
                settingValue: '1',
                status: 'ACTIVE'
              }
            });

          }

          const unitCost = isTollFree ? tollFreeCost : perNumberCost;
          const totalCost = unitCost.mul(totalNumbers);

          // Step 5: Deduct from parent or self
          await this.prisma.user.update({
            where: { id: user.parentId || user.id },
            data: {
              currentCreditAmount: {
                decrement: totalCost
              }
            }
          });

          // Step 6: Log transaction
          await this.prisma.userTransaction.create({
            data: {
              userId: user.id,
              teamId: user.teamId,
              packageId: billingPackage.id,
              amount: totalCost,
              transactionType: "OUT",
              transactionFor: TransactionFor.VirtualNumberPurchase
            }
          });

          const nextBillingAt = new Date();
          nextBillingAt.setDate(nextBillingAt.getDate() + 30);

          // Define the structure of a single monetization setting
          type MonetisationSettings = {
            id: bigint;
            userId?: bigint; // Optional for global settings
            teamId?: bigint | null; // Optional and can be null
            settingKey: string;
            settingValue: string;
            status: string; // e.g., "ACTIVE" or "INACTIVE"
            createdAt: Date;
            updatedAt: Date;
          };

          const userDto: UserDto = {
            id: Number(user.id),
            parentId: user.parentId ? Number(user.parentId) : null,
            teamId: user.teamId ? Number(user.teamId) : null,
            roleName: "User",
            currentCreditAmount: user.currentCreditAmount ? user.currentCreditAmount.toNumber() : 0,
            email: user.email,
            roleId: user.roleId ? Number(user.roleId) : null,
            packageStatus: userPackage.status,
            isEmailVerified: "YES"
          };

          const monetisationResponse = await this.monitisationService.getMonetisation(userDto);
          const monetisation: MonetisationSettings[] = monetisationResponse.data;

          console.log('monetisation', monetisation);

          let revenue_amount: number = 0; // default to 0
          let maturity_threshold_value: number | null = null;

          for (const setting of monetisation) {
            if (setting.settingKey === "revenue_amount" && setting.settingValue) {
              revenue_amount = parseFloat(setting.settingValue);
            } else if (setting.settingKey === "maturity_threshold_value" && setting.settingValue) {
              maturity_threshold_value = parseFloat(setting.settingValue);
            }
          }

          console.log('revenue_amount', revenue_amount);
          console.log('maturity_threshold_value', maturity_threshold_value);

          const virtualNumber = await this.prisma.virtualNumber.create({
            data: {
              userId: user.id,
              teamId: user.teamId,
              callFlowId: requestLogData.callFlowId ? BigInt(requestLogData.callFlowId) : null,
              campaignName: requestLogData.campaignName,
              forwardNumber: formatUSNumber(requestLogData.forwardNumber),
              virtualNumber: formattedTN,
              areaCode: requestLogData.areaCode,
              nextBillingAt: nextBillingAt,
              sid: responseData["ReferenceID"],
              status: VNStatus.ACTIVE,
              unrentStatus: YesNo.NO,
              revenue: revenue_amount,
              cost: unitCost,
              maturityThresholdValue: maturity_threshold_value,
              purchaseRequestId: requestLog.userRequestId
            }
          });

          console.log('virtualNumber', virtualNumber);

          // Forward number update block (from updateForwardNumber)
          try {
            const params = {
              TN: formatUSNumber(virtualNumber.virtualNumber),
              "Call Forward": formatUSNumber(requestLogData.forwardNumber)
            };

            const updateRes = await firstValueFrom(
              this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
                headers: {
                  Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
                  Accept: "application/json"
                }
              })
            );

            if (updateRes.status < 200 || updateRes.status >= 300) {
              console.warn(`Forward number update failed for TN ${virtualNumber.virtualNumber}`);
            } else {
              console.log(`Forward number updated successfully for TN ${virtualNumber.virtualNumber}`);
            }

          } catch (error) {
            const errorMessage =
              error?.response?.data?.message ||
              error?.message ||
              "Unknown error while updating forward number";

            console.error(`Forward number update error for TN ${virtualNumber.virtualNumber}:`, errorMessage);
          }

          await this.prisma.userRequestLog.update({
            where: { id: requestLog.id },
            data: {
              status: RequestLogStatus.SUCCESS
            }
          });

        } else {
          const message = orderRes?.data?.message
            ? orderRes.data.message.substring(0, 180)
            : null;
          console.log('message', message);
          await this.prisma.userRequestLog.update({
            where: { id: requestLog.id },
            data: {
              status: RequestLogStatus.FAILED,
              message: String(orderStatus)
            }
          });
        }

      } catch (error) {
        // Safely extract and truncate error message to 180 characters
        const errorMessage = error?.message;

        console.log('errorMessage', errorMessage);

        const message = error?.message
          ? error.message.substring(0, 180)
          : "Unknown error";

        console.log('message', message);

        await this.prisma.userRequestLog.update({
          where: { id: requestLog.id },
          data: {
            status: RequestLogStatus.FAILED,
            message: `Internal error: ${message.length > 50 ? message.slice(0, 50) + '...' : message}`
          }
        });

      }
    }
  }

  async processQueuedBulkOrders() {
    const queuedRequests = await this.prisma.userRequest.findMany({
      where: {
        type: RequestType.BulkPurchase,
        status: RequestStatus.QUEUE
      }
    });

    console.log('queuedRequests', queuedRequests.length);

    for (const request of queuedRequests) {
      const dto = request.requestBody as unknown as BulkOrderVirtualNumbersDto;
      let logMessage = '';
      let tnList: { TN: string }[] = [];

      try {
        const { finalForwardNumber, callFlowId } = await this.resolveForwardNumber(dto);

        const areaCode = dto.area_code;
        const maxNumbers = dto.max_numbers;

        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.PROCESSING
          }
        });

        const { assignedCount, remainingCount } = await this.assignSuperAdminNumbersToUser({
          userId: Number(request.userId),
          requestId: Number(request.id),
          areaCode,
          maxNumbers,
          forwardNumber: finalForwardNumber,
          callFlowId,
          campaignName: dto.campaign_name
        });

        if (remainingCount > 0) {
          tnList = await this.purchaseVirtualNumbersFromBulkVS({
            userId: Number(request.userId),
            requestId: Number(request.id),
            areaCode,
            count: remainingCount,
            forwardNumber: finalForwardNumber,
            callFlowId,
            campaignName: dto.campaign_name
          });
        }

        logMessage = `Assigned ${assignedCount} from stock, ordered ${tnList.length} from BulkVS`;

        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.PROCESSED,
            message: logMessage
          }
        });
      } catch (error) {
        logMessage = error?.message || 'Unknown error';
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.FAILED,
            message: logMessage
          }
        });
      }
    }

    this.processQueuedOrders(); // Continue to final processing

    return {
      success: true,
      message: 'Processed all queued bulk order requests.'
    };
  }


  async saveFilePathRequest(dto: SaveS3FilePathDto, user: UserDto) {
    try {
      let forwardTo = dto.forwardNumber
      const callFlowExists = await this.prisma.callFlow.findUnique({
        where: { id: dto.callFlowId },
        select: {
          forwardNumber: true
        }
      });
      if (callFlowExists) {

        if (callFlowExists) {
          forwardTo = callFlowExists.forwardNumber;
        }
      }
      const created = await this.prisma.userRequest.create({
        data: {
          userId: BigInt(user.id),
          type: RequestType.BulkPurchaseFromFile,
          requestAt: new Date(),
          requestBody: {
            callFlowId: dto.callFlowId || null,
            forwardNumber: forwardTo || null,
            filePath: dto.filePath,
            fileName: dto.fileName
          },
          fileName: dto.fileName,
          forwardNumber: forwardTo,
          status: RequestStatus.QUEUE,
          message: 'File path saved successfully'
        }
      });

      return returnSuccess(201, 'User request created', created);
    } catch (error) {
      this.logger.error(error);
      return returnError(400, 'Failed to save file path');
    }
  }

  async extractQueuedBulkPurchaseFiles() {

    type BulkPurchaseRequestBody = {
      filePath: string;
      callFlowId?: number;
      forwardNumber?: string;
      fileName?: string;
    };

    const requests = await this.prisma.userRequest.findMany({
      where: {
        status: RequestStatus.QUEUE,
        type: RequestType.BulkPurchaseFromFile,
      },
    });

    console.log('requests: ######################', requests);

    for (const request of requests) {

      const requestBody = request.requestBody as BulkPurchaseRequestBody;
      console.log('requestBody: ######################', requestBody);

      const filePath = requestBody?.filePath;
      const callFlow = requestBody?.callFlowId ?? null;
      let forwardTo = requestBody?.forwardNumber ?? null;

      if (callFlow) {
        const callFlowExists = await this.prisma.callFlow.findUnique({
          where: { id: callFlow },
          select: {
            forwardNumber: true
          }
        });

        if (callFlowExists) {
          forwardTo = callFlowExists.forwardNumber;
        }
      }

      console.log('filePath: ######################', filePath);
      console.log('callFlow: ######################', callFlow);
      console.log('forwardTo: ######################', forwardTo);

      if (!callFlow && !forwardTo) {
        console.log(`Request ${request.id} has no callFlowId or forwardNumber`);
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.INVALID,
            message: 'Missing callFlowId or forwardNumber'
          }
        })
        continue;
      }

      if (!filePath) {
        console.log(`Request ${request.id} has no filePath`);
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.INVALID,
            message: 'Missing file path'
          }
        })
        continue;
      }

      // Store callFlowId and forwardNumber in constants
      try {

        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: { status: RequestStatus.PROCESSING },
        });

        const fileBuffer = await this.downloadFileFromS3(filePath);
        console.log("Downloaded file size:", fileBuffer.length);
        const csvContent = fileBuffer.toString('utf-8');
        console.log("CSV Content:\n", csvContent);


        const extracted = await this.parseBulkPurchaseFile(csvContent);
        console.log("extracted CSV Content:\n", extracted);

        for (const record of extracted) {

          const logData = await this.getZipcodeAndLogRequest(
            record.address,
            request.userId,
            request.id
          );

          if (!logData?.areaCode) {
            console.log(`No area code for: ${record.address}`);
            await this.prisma.userRequest.update({
              where: { id: request.id },
              data: {
                status: RequestStatus.INVALID,
                message: `No area code for: ${record.address}`
              }
            })
            continue;
          }

          const finalForwardNumber = formatUSNumber(forwardTo);
          const log = await this.prisma.userRequestLog.create({
            data: {
              status: RequestLogStatus.QUEUE,
              userRequestId: request.id,
              type: RequestType.BulkPurchaseFromFile,
              userId: request.userId,
              requestData: {
                "Address": record.address,
                "AreaCode": logData.areaCode,
                "CityName": logData.city,
                "StateName": logData.state,
                "PostalCode": logData.postalCode,
                "campaignName": record.campaign,
                "forwardNumber": finalForwardNumber,
                "callFlowId": callFlow,
                "fileName": requestBody?.fileName || null
              },
              campaignName: record.campaign,
              fileName: requestBody?.fileName,
              createdAt: new Date(),
              updatedAt: new Date(),
            }
          });

          console.log("--------------------------------========>", log)
        }

        this.processPurchasedVirtualNumbers();

        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: { status: RequestStatus.PROCESSED },
        });

      } catch (error) {
        this.logger.error(`Failed to process request ${request.id}`, error);
        const fullMessage = error?.message || '';
        const shortMessage = fullMessage.length > 50
          ? fullMessage.substring(0, 50) + '...'
          : fullMessage;
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.FAILED,
            message: 'Processing failed: ' + shortMessage,
          },
        });
      }
    }

    console.log("called processPurchasedVirtualNumbers=============")

    return returnSuccess(200, 'All queued files processed');
  }

  async processPurchasedVirtualNumbers() {

    console.log("enter processPurchasedVirtualNumbers=============");

    const requests = await this.getQueuedRequests();

    console.log("requests=============", requests.length);

    const reservedNumbers = new Set<string>();

    for (const request of requests) {

      const requestBody = request.requestData as any;

      const user = await this.prisma.user.findUnique({ where: { id: Number(request.userId) } });
      if (!user) continue;

      const areaCode = requestBody.AreaCode;
      if (!areaCode) {
        await this.logFailure(Number(request.id), {}, 'Missing area code');
        continue;
      }

      if (areaCode === "800") {
        await this.logFailure(Number(request.id), {}, '800 area code not allowed');
        continue;
      }

      let virtualNumbers = await this.searchRandomVirtualNumber(areaCode);

      let virtualNumber: string = null;

      if (virtualNumbers && virtualNumbers.length > 0) {

        for (const tempNumber of virtualNumbers) {

          if (!reservedNumbers.has(tempNumber)) {

            virtualNumber = tempNumber;

            reservedNumbers.add(tempNumber);

            break;

          }

        }

      }

      virtualNumber = formatUSNumber(virtualNumber);

      console.log('virtualNumber', virtualNumber);

      if (!virtualNumber) {
        await this.logFailure(Number(request.id), {}, `No number found for area code ${areaCode}`);
        continue;
      }

      let forwardNumber = requestBody.forwardNumber;

      if (!forwardNumber) {
        const forwardNumberFromCallFlow = await this.prisma.callFlow.findFirst({
          where: {
            id: requestBody.callFlowId
          },
          select: {
            forwardNumber: true
          }
        })
        forwardNumber = forwardNumberFromCallFlow?.forwardNumber;
        console.log("forwardNumber", forwardNumber);
      }

      const context = {
        request,
        user,
        virtualNumber,
        forwardNumber: forwardNumber,
        callFlowId: requestBody.callFlowId ?? null,
        campaignName: requestBody.campaignName,
        areaCode: requestBody.AreaCode ?? null
      };

      try {
        const userCredit = Number(user.currentCreditAmount);
        if (isNaN(userCredit) || userCredit < 1) {
          await this.logFailure(Number(request.id), { ...requestBody }, 'Insufficient credit');
          continue;
        }

        const orderRes = await this.orderVirtualNumberForcsv(context.virtualNumber, context.forwardNumber);

        console.log('orderRes.status', orderRes.statusCode);
        console.log('context.forwardNumber', context.forwardNumber);
        console.log('context', context);

        if (orderRes.statusCode >= 200 && orderRes.statusCode < 300) {

          await this.setForwardNumber(context);

          const cost = await this.calculateCost(context.user.id, context.virtualNumber);

          await this.deductUserCredit(context.user.id, cost);

          const monetisation = await this.getMonetisationSettings(context.user);

          const { revenue_amount, maturity_threshold_value } = this.extractMonetisationDetails(monetisation);

          const sid = orderRes.sid;

          await this.storeVirtualNumber(context, sid, cost, revenue_amount, maturity_threshold_value);

          await this.logTransaction(user, cost);

          await this.markRequestSuccess(request.id, context);

        } else {
          const message = orderRes.message;
          console.log('message', message);
          await this.logFailure(Number(request.id), context, message);

        }
      } catch (error) {
        this.logger.error(error);
        console.log('error%%%%%%%%%%%: ', error);
        const fullMessage = error?.message || '';
        const shortMessage = fullMessage.length > 50
          ? fullMessage.substring(0, 50) + '...'
          : fullMessage;
        console.log('request.id ', request.id);
        await this.logFailure(Number(request.id), context, shortMessage);
      }

    }

    return returnSuccess(200, 'All processed virtual number requests handled.');
  }

  private async getQueuedRequests() {
    return this.prisma.userRequestLog.findMany({
      where: {
        status: RequestStatus.QUEUE,
        type: RequestType.BulkPurchaseFromFile,
      },
    });
  }

  private async buildRequestContext(request: UserRequestLog, requestBody, user: User) {

    const virtualNumber = formatUSNumber(requestBody.tn) || null;
    let forwardNumber = requestBody.forwardNumber || null;
    const callFlowId = requestBody.callFlowId || null;
    const campaignName = requestBody.campaignName || null;

    let callFlow: CallFlow = null;
    if (callFlowId) {
      callFlow = await this.prisma.callFlow.findUnique({ where: { id: callFlowId } });
    }

    forwardNumber = formatUSNumber(callFlow?.forwardNumber) || formatUSNumber(forwardNumber);

    forwardNumber = callFlow?.forwardNumber || forwardNumber;
    if (!forwardNumber) {
      this.logger.warn(`Request ${request.id} has no forward number`);
      return null;
    }

    return { request, user, virtualNumber, callFlowId, forwardNumber, campaignName };
  }

  private async searchRandomVirtualNumber(areaCode: string): Promise<string[]> {

    try {

      const cleanedAreaCode = areaCode.replace(/\s+/g, '').replace(/\n/g, '').trim();
      console.log('cleanedAreaCode', cleanedAreaCode);

      const params = {
        Npa: cleanedAreaCode,
        Limit: '100',
        Lca: 'true'
      };

      const response = await firstValueFrom(
        this.httpService.get(`${this.apiUrl}/orderTn`, {
          headers: this.buildHeaders(),
          params,
        })
      );

      const numbers = response.data;

      if (Array.isArray(numbers) && numbers.length > 0) {
        const tnList = numbers.map((item: any) => item.TN).filter((tn: string) => !!tn);
        console.log('TN list:', tnList.length);
        return tnList;
      }

      return [];

    } catch (err) {
      console.log('err', err);
      console.log('err.message', err.message);
      this.logger.error('Error searching number:', err.message);
      return [];
    }

  }

  private async orderVirtualNumberForcsv(TN: string, forwardTn: string): Promise<NumberPurchaseResponseDto> {
    let numberPurchaseResponseDto: NumberPurchaseResponseDto = new NumberPurchaseResponseDto();
    try {
      const params = {
        TN: formatUSNumber(TN),
        Sms: true,
        Mms: false,
        "Call Forward": formatUSNumber(forwardTn)
      }
      const response = await firstValueFrom(
        this.httpService.post(`${this.apiUrl}/orderTn`, params, { headers: this.buildHeaders() })
      );
      numberPurchaseResponseDto.statusCode = response.status;
      numberPurchaseResponseDto.sid = response.data['ReferenceID'];
      return numberPurchaseResponseDto;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.data) {
        const { Code, Description } = error.response.data;
        console.log("🚨 BulkVS Error Code:", Code);
        console.log("🚨 BulkVS Description:", Description);
        numberPurchaseResponseDto.statusCode = Code;
        numberPurchaseResponseDto.message = Description;
      } else {
        console.error("🚨 Non-Axios Error:", error.message);
        numberPurchaseResponseDto.statusCode = 400;
        numberPurchaseResponseDto.message = error.message;
      }
    }
    return numberPurchaseResponseDto;
  }

  private async setForwardNumber(context: any) {
    let forwardTn = context.forwardNumber;
    console.log("first forwardTn", forwardTn);
    const TN = context.virtualNumber;
    console.log("TN", TN);
    try {
      const params = {
        TN: formatUSNumber(TN),
        "Call Forward": formatUSNumber(forwardTn)
      }
      await firstValueFrom(
        this.httpService.post(`${this.apiUrl}/tnRecord`, params, { headers: this.buildHeaders() })
      );
    } catch (error) {
      console.log('error', error);
    }
  }

  private async calculateCost(userId: bigint, tn: string): Promise<Prisma.Decimal> {

    const areaCode = parseAreaCode(tn);

    if (areaCode && Object.values(TollFreeAreaCode).includes(areaCode as TollFreeAreaCode)) {
      const setting = await this.prisma.globalUserSetting.upsert({
        where: { settingKey: 'tollFreeVirtualNumber' },
        update: { settingValue: '1', updatedAt: new Date() },
        create: { settingKey: 'tollFreeVirtualNumber', settingValue: '1', status: 'ACTIVE' },
      });
      return new Prisma.Decimal(setting.settingValue);
    }

    const userPackage = await this.prisma.userPackage.findFirst({ where: { userId } });
    const billingPackage = await this.prisma.billingPackage.findFirst({ where: { id: userPackage?.packageId } });

    return billingPackage?.costPerVirtualNumber ?? new Prisma.Decimal(0);
  }

  private async deductUserCredit(userId: bigint, cost: Prisma.Decimal) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        currentCreditAmount: { decrement: cost },
      },
    });
  }

  private async getMonetisationSettings(user: User) {
    const userPackage = await this.prisma.userPackage.findFirst({
      where: { userId: user.id }
    });

    const userDto: UserDto = {
      id: Number(user.id),
      parentId: user.parentId ? Number(user.parentId) : null,
      teamId: user.teamId ? Number(user.teamId) : null,
      roleName: "User",
      currentCreditAmount: user.currentCreditAmount?.toNumber() ?? 0,
      email: user.email,
      roleId: user.roleId ? Number(user.roleId) : null,
      packageStatus: userPackage.status,
      isEmailVerified: "YES"
    };

    const { data } = await this.monitisationService.getMonetisation(userDto);
    return data;
  }

  private extractMonetisationDetails(settings: MonetisationSettings[]) {
    let revenue_amount = 0;
    let maturity_threshold_value: number | null = null;

    for (const setting of settings) {
      if (setting.settingKey === "revenue_amount") {
        revenue_amount = parseFloat(setting.settingValue);
      } else if (setting.settingKey === "maturity_threshold_value") {
        maturity_threshold_value = parseFloat(setting.settingValue);
      }
    }

    return { revenue_amount, maturity_threshold_value };
  }

  private async storeVirtualNumber(
    ctx: any,
    sid: string,
    cost: Prisma.Decimal,
    revenue: number,
    maturity_threshold_value: number | null
  ) {
    const nextBillingAt = new Date();
    nextBillingAt.setDate(nextBillingAt.getDate() + 30);

    await this.prisma.virtualNumber.create({
      data: {
        userId: ctx.user.id,
        teamId: ctx.user.teamId ?? null,
        callFlowId: ctx.callFlowId,
        forwardNumber: formatUSNumber(ctx.forwardNumber),
        campaignName: ctx.campaignName,
        virtualNumber: formatUSNumber(ctx.virtualNumber),
        areaCode: ctx.areaCode,
        sid,
        status: VNStatus.ACTIVE,
        unrentStatus: YesNo.NO,
        cost,
        revenue,
        nextBillingAt,
        maturityThresholdValue: maturity_threshold_value,
        purchaseRequestId: ctx.request.id,
      },
    });
  }

  private async logTransaction(user, amount: Prisma.Decimal) {
    const userPackage = await this.prisma.userPackage.findFirst({ where: { userId: user.id } });

    await this.prisma.userTransaction.create({
      data: {
        userId: user.id,
        teamId: user.teamId,
        packageId: userPackage?.packageId ?? 0n,
        amount,
        transactionType: TransactionType.OUT,
        transactionFor: TransactionFor.VirtualNumberPurchase,
      },
    });
  }

  private async markRequestSuccess(requestId: bigint, ctx: any) {
    const existingLog = await this.prisma.userRequestLog.findUnique({
      where: { id: requestId },
      select: { requestData: true },
    });

    if (!existingLog) {
      throw new NotFoundException(`Log with ID ${requestId} not found`);
    }

    const updatedRequestData = {
      ...(typeof existingLog.requestData === 'object' && existingLog.requestData !== null
        ? existingLog.requestData
        : {}),
      virtualNumber: ctx.virtualNumber,
    };

    await this.prisma.userRequestLog.update({
      where: { id: requestId },
      data: {
        message: '',
        status: RequestLogStatus.SUCCESS,
        requestData: updatedRequestData,
        virtualNumber: ctx.virtualNumber,
      },
    });
  }


  private async logFailure(requestId: number, ctx: any, message: string) {
    await this.prisma.userRequestLog.update({
      where: { id: requestId },
      data: {
        message,
        status: RequestLogStatus.FAILED,
        requestData: {
          ...ctx,
          failedAt: new Date()
        }
      },
    });
  }


  private buildHeaders() {
    return {
      Authorization: `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`,
      Accept: "application/json",
    };
  }


  async downloadFileFromS3(filePath: string): Promise<Buffer> {

    console.log(`Downloading file from S3: ${filePath}`);

    return new Promise((resolve, reject) => {
      https.get(filePath, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`Failed to download file. Status code: ${res.statusCode}`));
          res.resume(); // Consume response data to free up memory
          return;
        }

        const data: Uint8Array[] = [];

        res.on("data", (chunk) => data.push(chunk));
        res.on("end", () => {
          const buffer = Buffer.concat(data);
          console.log(`Successfully downloaded ${buffer.length} bytes from ${filePath}`);
          resolve(buffer);
        });
        res.on("error", (err) => {
          console.log(`Error downloading file from ${filePath}`, { err });
          reject(err);
        });
      }).on("error", (err) => {
        console.log(`HTTPS request error while downloading ${filePath}`, { err });
        reject(err);
      });
    });
  }

  async parseBulkPurchaseFile(csvContent: string): Promise<{ campaign: string; address: string }[]> {

    try {

      const records = parse(csvContent, {
        columns: false,
        skip_empty_lines: true,
        trim: true,
      });

      const formatted = records.map((row: string[]) => {
        const [campaign, address] = row;
        return { campaign, address };
      });

      console.log("✅ Parsed Records:", formatted);
      return formatted;

    } catch (error) {
      console.error('CSV parsing error:', error);
      return [];
    }

  }

  async getZipcodeAndLogRequest(
    address: string,
    userId?: bigint,
    userRequestId?: bigint
  ): Promise<{ city: string; state: string; postalCode: string; areaCode?: string }> {
    try {

      let result = await this.fetchFromAddress(address);
      console.log('result', result);
      if (!result) {
        result = await this.extractCityStateZip(address);
      }
      console.log('result', result);

      return await this.extractLocationInfoFromGeocode(result);

    } catch (error) {
      console.log('error', error);
      return { city: '', state: '', postalCode: '', areaCode: '' };
    }
  }


  private async fetchFromAddress(address: string): Promise<{ city: string, state: string, postalCode: string } | null> {
    try {
      const url = `${this.baseUrl}?address=${encodeURIComponent(address)}&key=${this.apiKey}`;
      const response = await firstValueFrom(this.httpService.get(url));
      const data = response.data;
      let city = '';
      let state = '';
      let postalCode = '';

      if (data.status === 'OK' && data.results.length > 0) {

        const result = data.results[0];

        for (const component of result.address_components) {
          if (component.types.includes('locality')) {
            city = component.long_name;
          }
          if (component.types.includes('administrative_area_level_1')) {
            state = component.short_name;
          }
          if (component.types.includes('postal_code')) {
            postalCode = component.short_name;
          }
        }

        return { city: city, state: state, postalCode: postalCode };

      }

      return null;

    } catch (error) {
      console.error('Failed to fetch geocode data:', error);
      return null;
    }
  }

  private async extractLocationInfoFromGeocode(result: { city: string, state: string, postalCode: string }): Promise<{ city: string, state: string, postalCode: string, areaCode: string } | null> {


    const areaCodeRecord = await this.prisma.areaCodeCityState.findFirst({
      where: {
        cityName: result.city,
        stateName: result.state,
      },
    });

    console.log('areaCodeRecord', areaCodeRecord);
    console.log('result.city', result.city);
    console.log('result.state', result.state);

    const areaCode = areaCodeRecord?.areaCode?.toString();

    return {
      city: result.city,
      state: result.state,
      postalCode: result.postalCode,
      areaCode: areaCode
    };

  }


  private async logRequestEntry(
    address: string,
    userId: bigint | undefined,
    userRequestId: bigint | undefined,
    city: string,
    state: string,
    postalCode: string,
    country: string,
    latitude?: string,
    longitude?: string,
    areaCode?: string
  ): Promise<void> {
    try {
      await this.prisma.userRequestLog.create({
        data: {
          userId,
          userRequestId,
          type: 'BulkPurchaseFromFile',
          status: 'QUEUE',
          message: `Queued area code fetch for ${address}`,
          requestData: {
            Address: address,
            'Area Code': areaCode,
            'City Name': city,
            'State Name': state,
            'Postal Code': postalCode,
            Latitude: latitude,
            Longitude: longitude,
            'Country Name': country,
          },
        },
      });
    } catch (err) {
      console.error('Failed to log request entry:', err);
    }
  }

  async extractCityStateZip(fullAddress: string): Promise<{ city: string; state: string; postalCode: string }> {
    const regex = /,\s*([^,]+),\s*([A-Z]{2})\s*(\d{5})/;
    const match = fullAddress.match(regex);

    if (!match) return null;

    return {
      city: match[1].trim(),
      state: match[2].trim(),
      postalCode: match[3].trim(),
    };
  }

  private async resolveForwardNumber(dto: BulkOrderVirtualNumbersDto): Promise<{ finalForwardNumber: string, callFlowId: bigint | null }> {
    let finalForwardNumber: string;
    let callFlowId: bigint | null = null;

    if (dto.call_flow_id) {
      const callFlow = await this.prisma.callFlow.findUnique({
        where: { id: BigInt(dto.call_flow_id) }
      });
      if (!callFlow || !callFlow.forwardNumber) throw new Error("Invalid or missing call flow");

      finalForwardNumber = formatUSNumber(callFlow.forwardNumber);
      callFlowId = callFlow.id;
    } else if (dto.forward_number) {
      finalForwardNumber = formatUSNumber(dto.forward_number);
    } else {
      throw new Error("Either call_flow_id or forward_number is required");
    }

    return { finalForwardNumber, callFlowId };
  }

  private async assignSuperAdminNumbersToUser(params: {
    userId: number;
    requestId: number;
    areaCode: string;
    maxNumbers: number;
    forwardNumber: string;
    callFlowId: bigint | null;
    campaignName: string;
  }): Promise<{ assignedCount: number, remainingCount: number }> {
    const superadmin = await this.prisma.user.findFirst({
      where: { role: { name: 'Super_Admin' } },
      select: { id: true }
    });

    const ownedVirtualNumbers = await this.prisma.virtualNumber.findMany({
      where: {
        userId: superadmin.id,
        areaCode: params.areaCode,
        status: VNStatus.ACTIVE,
        unrentStatus: YesNo.NO
      },
      select: { id: true, virtualNumber: true }
    });

    const assignable = ownedVirtualNumbers.slice(0, params.maxNumbers);
    const remaining = params.maxNumbers - assignable.length;

    for (const tn of assignable) {
      const formattedTN = formatUSNumber(tn.virtualNumber);

      await this.prisma.virtualNumber.update({
        where: { id: tn.id },
        data: {
          userId: params.userId,
          unrentStatus: YesNo.NO,
          status: VNStatus.ACTIVE
        }
      });

      await this.updateForwardNumberAPI(formattedTN, params.forwardNumber);

      await this.createUserRequestLog({
        status: RequestLogStatus.SUCCESS,
        requestId: params.requestId,
        userId: params.userId,
        tn: formattedTN,
        forwardNumber: params.forwardNumber,
        callFlowId: params.callFlowId,
        areaCode: params.areaCode,
        campaignName: params.campaignName,
        message: 'From Super_Admin stock'
      });
    }

    return { assignedCount: assignable.length, remainingCount: remaining };
  }

  private async purchaseVirtualNumbersFromBulkVS(params: {
    userId: number;
    requestId: number;
    areaCode: string;
    count: number;
    forwardNumber: string;
    callFlowId: bigint | null;
    campaignName: string;
  }): Promise<{ TN: string }[]> {
    const response = await firstValueFrom(
      this.httpService.get(`${this.apiUrl}/orderTn`, {
        headers: {
          Authorization: `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`,
          Accept: "application/json"
        },
        params: {
          Npa: params.areaCode,
          Limit: params.count,
          Lca: 'true'
        }
      })
    );

    const data = response.data as { TN: string }[];
    if (!data?.length) throw new Error("No virtual numbers found for specified area code");

    for (const tn of data) {
      const formattedTN = formatUSNumber(tn.TN);

      await this.createUserRequestLog({
        status: RequestLogStatus.QUEUE,
        requestId: params.requestId,
        userId: params.userId,
        tn: formattedTN,
        forwardNumber: params.forwardNumber,
        callFlowId: params.callFlowId,
        areaCode: params.areaCode,
        campaignName: params.campaignName,
        message: 'Ordered from BulkVS'
      });
    }

    return data;
  }

  private async createUserRequestLog(params: {
    status: RequestLogStatus;
    requestId: number;
    userId: number;
    tn: string;
    forwardNumber: string;
    callFlowId: bigint | null;
    areaCode: string;
    campaignName: string;
    message?: string;
  }) {
    // Convert bigint to string or null here:
    const callFlowIdStr = params.callFlowId ? params.callFlowId.toString() : null;

    await this.prisma.userRequestLog.create({
      data: {
        status: params.status,
        userRequestId: params.requestId,
        type: RequestType.BulkPurchase,
        userId: params.userId,
        requestData: {
          tn: params.tn,
          forwardNumber: params.forwardNumber,
          callFlowId: callFlowIdStr,
          areaCode: params.areaCode,
          campaignName: params.campaignName
        },
        campaignName: params.campaignName,
        virtualNumber: params.tn,
        message: params.message || '',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    });
  }


  private async updateForwardNumberAPI(tn: string, forwardNumber: string) {
    await firstValueFrom(
      this.httpService.post(`${this.apiUrl}/tnRecord`, {
        TN: tn,
        "Call Forward": forwardNumber
      }, {
        headers: {
          Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
          Accept: "application/json"
        }
      })
    );
  }


}