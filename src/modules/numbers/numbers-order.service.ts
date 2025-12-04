import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException
} from "@nestjs/common";
import {
  BulkOrderVirtualNumbersDto,
  NumberPurchaseResponseDto,
  OrderTnDto,
  SearchNumbersDto,
  SetCallForwardingDto,
  SingleNumberPurchaseRequestData
} from "./dto/createNumbers.dto";
import { PrismaService } from "nestjs-prisma";
import { UserDto } from "../user/dto/user.dto";
import { returnSuccess, returnError } from "@/common/helpers/response-handler.helper";
import { firstValueFrom } from "rxjs";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";
import { BillingPackage, CallFlow, CallLog, CallStatus, PackageStatus, RequestLogStatus, RequestStatus, RequestType, TransactionFor, TransactionType, User, UserPackage, UserRequest, UserRequestLog, VirtualNumber, VNStatus, YesNo } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { formatUSNumber } from "../../utils/formatUSNumber";
import { delay, isDuplicateCall } from "../../utils/call-utility";
import { EmailService } from "../email/email.service";
import { MonitisationService } from "../user-settings/monitisation.service";
import parseAreaCode, { isTollFreeAreaCode, TollFreeAreaCode } from "@/common/helpers/parse-area-code.helper";
import { SaveS3FilePathDto } from "./dto/assignVnToFlow.dto";
import * as https from "https";
import axios, { AxiosResponse } from "axios";
import { parse } from 'csv-parse/sync';
import { th } from "date-fns/locale";
import { error } from 'console';
import { type } from 'node:os';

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
export class NumbersOrderService {
  private readonly apiUrl: string;
  private readonly logger = new Logger(NumbersOrderService.name);
  private readonly apiKey = 'AIzaSyDJL6z_5SBcdg7iBLrG8Mb1Aet3wnSTp6M';
  private readonly baseUrl = 'https://maps.googleapis.com/maps/api/geocode/json';
  constructor(
    private readonly prisma: PrismaService,
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
    private readonly monitisationService: MonitisationService,

  ) {
    this.apiUrl = this.configService.get<string>("BULKVS_API_URL");
  }

  async processNumberSignlePurchaseReqeustLog(requestLog: UserRequestLog): Promise<boolean> {

    await this.markUserRequestLogProcessing(requestLog.id);

    try {

      const user = await this.prisma.user.findUnique({ where: { id: requestLog.userId } });
      if (!user) {
        await this.markUserRequestLogFailed(requestLog.id, "User not found");
        return false;;
      }

      const userCredit = Number(user.currentCreditAmount);
      if (isNaN(userCredit) || userCredit < 1) {
        await this.markUserRequestLogFailed(requestLog.id, "Insufficient credit");
        return false;
      }

      const requestData = requestLog.requestData as SingleNumberPurchaseRequestData;

      const isSuccess = await this.purchaseFromLocalPool(requestData, requestLog, user);
      if (isSuccess) return isSuccess;

      let selectedVirtualNumber = requestData.virtualNumber;

      if (!selectedVirtualNumber) {

        const availableVirtualNumbers = await this.searchRandomVirtualNumber(requestData.areaCode);

        if (!availableVirtualNumbers || availableVirtualNumbers.length === 0) {
          await this.markUserRequestLogFailed(requestLog.id, "Number Not Found With This Area Code");
          return false;
        }

        for (const num of availableVirtualNumbers) {
          const exists = await this.prisma.virtualNumber.findFirst({
            where: {
              virtualNumber: num
            }
          });
          if (exists) {
            continue;
          }else{ 
            selectedVirtualNumber = num;
            break;
          }
        }

        selectedVirtualNumber = availableVirtualNumbers[0];

      }

      console.log('selectedVirtualNumber', selectedVirtualNumber);

      requestData.virtualNumber = selectedVirtualNumber;


      await this.prisma.userRequestLog.update({
        where: { id: requestLog.id },
        data: {
          virtualNumber: formatUSNumber(requestData.virtualNumber)
        }
      });

      const orderRes = await this.placeOrderWithBulkVS(requestData);

      if (orderRes.status >= 200 && orderRes.status < 300) {
        await this.handleSuccessRequest(user, requestLog, requestData, orderRes.data);
      } else {
        const message = orderRes.data?.message?.substring(0, 180) || String(orderRes.status);
        await this.markUserRequestLogFailed(requestLog.id, message);
      }

      await delay(2000); // wait for 2 seconds before processing the next request

      return true;

    } catch (error) {
      const message = error?.message?.substring(0, 180) || "Unknown error";
      await this.markUserRequestLogFailed(requestLog.id, `Internal error: ${message.slice(0, 50)}...`);
    }
    return false;
  }


  async processNumberSignlePurchaseReqeustLogs() {
    const queuedUserRequestLogs = await this.prisma.userRequestLog.findMany({
      where: {
        type: RequestType.SinglePurchase,
        status: RequestLogStatus.QUEUE
      }
    });

    for (const requestLog of queuedUserRequestLogs) {
      await this.processNumberSignlePurchaseReqeustLog(requestLog);
    }

    return {
      success: true,
      message: 'Processed all queued single number purchase request logs.'
    };
  }

  async processBulkVirtualNumberPurchaseRequest(request: UserRequest) {

    const dto = request.requestBody as unknown as BulkOrderVirtualNumbersDto;

    try {
      const { finalForwardNumber, callFlowId, errorMessage } = await this.resolveForwardNumber(dto);
      const areaCode = dto.area_code;
      const maxNumbers = dto.max_numbers;

      if (!finalForwardNumber) {
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.INVALID,
            message: errorMessage
          }
        });
        return;
      }

      if (!areaCode) {
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.INVALID,
            message: "Invalid area code"
          }
        });
        return;
      }

      if (maxNumbers <= 0) {
        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.INVALID,
            message: "Invalid max numbers"
          }
        });
        return;
      }

      await this.prisma.userRequest.update({
        where: { id: request.id },
        data: {
          status: RequestStatus.PROCESSING
        }
      });

      for (let i = 0; i < maxNumbers; i++) {
        console.log(`index: ${i}`);
        const userRequestLogData = await this.prisma.userRequestLog.create({
          data: {
            status: RequestLogStatus.QUEUE,
            userRequestId: request.id,
            type: RequestType.SinglePurchase,
            userId: request.userId,
            requestData: {
              forwardNumber: finalForwardNumber,
              callFlowId: Number(callFlowId),
              areaCode: areaCode,
              campaignName: dto.campaign_name
            },
            campaignName: dto.campaign_name,
            message: '',
            createdAt: new Date(),
            updatedAt: new Date()
          }
        });

        console.log('userRequestLogData: ', userRequestLogData);
      }

      await this.prisma.userRequest.update({
        where: { id: request.id },
        data: {
          status: RequestStatus.PROCESSED
        }
      });

    } catch (error) {
      const logMessage = error?.message || 'Unknown error';
      await this.prisma.userRequest.update({
        where: { id: request.id },
        data: {
          status: RequestStatus.FAILED,
          message: logMessage
        }
      });
    }
  }


  async processBulkVirtualNumberPurchaseRequests() {

    const queuedUserRequests = await this.prisma.userRequest.findMany({
      where: {
        type: RequestType.BulkPurchase,
        status: RequestStatus.QUEUE
      }
    });

    console.log('queuedUserRequests', queuedUserRequests.length);

    for (const request of queuedUserRequests) {
      await this.processBulkVirtualNumberPurchaseRequest(request);
    }

    return {
      success: true,
      message: 'Processed all queued bulk order requests.'
    };

  }


  private async resolveForwardNumber(dto: BulkOrderVirtualNumbersDto): Promise<{ finalForwardNumber: string, callFlowId: bigint | null, errorMessage: string }> {
    let finalForwardNumber: string;
    let callFlowId: bigint | null = null;
    try {

      if (dto.call_flow_id) {

        const callFlow = await this.prisma.callFlow.findUnique({
          where: { id: BigInt(dto.call_flow_id) }
        });

        if (!callFlow || !callFlow.forwardNumber) {
          return { finalForwardNumber, callFlowId, errorMessage: 'Invalid CallFlow' };
        }

        finalForwardNumber = formatUSNumber(callFlow.forwardNumber);
        callFlowId = callFlow.id;

      } else if (dto.forward_number) {
        finalForwardNumber = formatUSNumber(dto.forward_number);
      }

      if (!finalForwardNumber) {
        return { finalForwardNumber, callFlowId, errorMessage: 'Invalid Forward Number' };
      }

      return { finalForwardNumber, callFlowId, errorMessage: '' };

    } catch (error) {
      console.log("error", error);
      return { finalForwardNumber, callFlowId, errorMessage: error.message };
    }

  }



  async setCallForwarding(dto: SetCallForwardingDto): Promise<boolean> {
    const params = {
      TN: formatUSNumber(dto.tn),
      "Call Forward": formatUSNumber(dto.forwardNumber)
    };
    console.log('params : ', params);
    try {
      const response = await firstValueFrom(
        this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
          headers: {
            Authorization: `Bearer ${this.configService.get<string>("BULKVS_API_TOKEN")}`,
            Accept: "application/json"
          }
        })
      );
      console.log('response : ', response);
      return response.status >= 200 && response.status < 300;
    } catch (error) {
      const errorMessage =
        error?.response?.data?.message ||
        error?.message ||
        "Forward number error";
      console.log('errorMessage : ', errorMessage);
      const statusCode = error?.response?.status || 500;

      throw new HttpException(errorMessage, statusCode);
    }
  }


  private async placeOrderWithBulkVS(requestData: SingleNumberPurchaseRequestData) {
    return await firstValueFrom(this.httpService.post(`${this.apiUrl}/orderTn`, {
      TN: requestData.virtualNumber,
      Sms: true,
      Mms: false,
      "Call Forward": requestData.forwardNumber
    }, {
      headers: {
        Authorization: `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`,
        Accept: "application/json"
      }
    }));
  }


  private buildHeaders() {
    return {
      Authorization: `Bearer ${this.configService.get("BULKVS_API_TOKEN")}`,
      Accept: "application/json",
    };
  }

  private async markUserRequestLogProcessing(requestId: bigint) {
    await this.prisma.userRequestLog.update({
      where: { id: requestId },
      data: { status: RequestLogStatus.PROCESSING }
    });
  }

  private async markUserRequestLogSuccess(requestId: bigint) {
    await this.prisma.userRequestLog.update({
      where: { id: requestId },
      data: { status: RequestLogStatus.SUCCESS }
    });
  }

  private async markUserRequestLogFailed(requestId: bigint, message: string) {
    await this.prisma.userRequestLog.update({
      where: { id: requestId },
      data: {
        status: RequestLogStatus.FAILED,
        message: message
      }
    });
  }

  private async deductUserCreditAndLog(user: User, packageId: number, cost: Prisma.Decimal): Promise<void> {
    try {

      if (cost.toNumber() <= 0) return;

      await this.prisma.user.update({
        where: { id: user.parentId || user.id },
        data: {
          currentCreditAmount: {
            decrement: cost,
          },
        },
      });

      await this.prisma.userTransaction.create({
        data: {
          userId: user.id,
          teamId: user.teamId,
          packageId: packageId,
          amount: cost,
          transactionType: TransactionType.OUT,
          transactionFor: TransactionFor.VirtualNumberPurchase,
        },
      });
    } catch (error) {
      console.log("error", error);
      throw new HttpException(error.message, 400);
    }
  }

  private async getBillingPackageData(userId: bigint): Promise<BillingPackage | null> {
    try {
      const userPackageData = await this.prisma.userPackage.findFirst({ where: { userId } });
      return this.prisma.billingPackage.findFirst({ where: { id: userPackageData.packageId } });
    } catch (error) {
      console.log("error", error);
    }
    return null;
  }

  private async findMatchingSuperAdminNumberByAreaCode(areaCode: string): Promise<VirtualNumber | null> {
    try {

      const superadmin = await this.prisma.user.findFirst({
        where: { role: { name: 'Super_Admin' } },
        select: { id: true },
      });

      return await this.prisma.virtualNumber.findFirst({
        where: {
          userId: superadmin.id,
          areaCode: areaCode,
          status: 'ACTIVE',
          unrentStatus: YesNo.NO,
        },
      });

    } catch (error) {
      console.log("error", error);
      return null;
    }
  }

  private async getUserMonetisationSetting(user: User): Promise<{ revenue: number; maturityThreshold: number }> {
    try {
      const response = await this.monitisationService.getUserMonetisation(user);
      const settings: MonetisationSettings[] = response.data;

      const revenue = parseFloat(settings.find(s => s.settingKey === 'revenue_amount')?.settingValue || '0');
      const maturity = parseFloat(settings.find(s => s.settingKey === 'maturity_threshold_value')?.settingValue || '0');

      return { revenue, maturityThreshold: maturity };
    } catch (error) {
      console.log("error", error);
      throw new HttpException(error.message, 400);
    }
  }


  private async purchaseFromLocalPool(singleNumberPurchaseRequestData: SingleNumberPurchaseRequestData, userReqeustLog: UserRequestLog, user: User): Promise<boolean> {

    const billingPackageData = await this.getBillingPackageData(user.id);
    let perNumberCost = billingPackageData.costPerVirtualNumber;

    const tollFreeCost = new Prisma.Decimal(1);
    const isTollFree = isTollFreeAreaCode(singleNumberPurchaseRequestData.areaCode);
    const cost = isTollFree ? tollFreeCost : perNumberCost;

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

    let matchedSuperadminNumber: VirtualNumber;

    if (singleNumberPurchaseRequestData.virtualNumber) {
      matchedSuperadminNumber = await this.findMatchingSuperadminNumber(singleNumberPurchaseRequestData.virtualNumber);
    } else {
      matchedSuperadminNumber = await this.findMatchingSuperAdminNumberByAreaCode(singleNumberPurchaseRequestData.areaCode);
    }

    if (matchedSuperadminNumber) {
      try {
        const monetisation = await this.getUserMonetisationSetting(user);
        const forwardingSuccess = await this.setCallForwarding({ tn: matchedSuperadminNumber.virtualNumber, forwardNumber: singleNumberPurchaseRequestData.forwardNumber });

        if (!forwardingSuccess) {
          throw new HttpException("Failed to set call forwarding", 502);
        }

        const existingNumber = matchedSuperadminNumber; // fetched VirtualNumber

        const createHistory = await this.prisma.virtualNumberHistory.create({
          data: {
            id: existingNumber.id,
            userId: existingNumber.userId,
            teamId: existingNumber.teamId ?? null,
            callFlowId: existingNumber.callFlowId ?? null,
            forwardNumber: existingNumber.forwardNumber ?? null,
            campaignName: existingNumber.campaignName,
            virtualNumber: existingNumber.virtualNumber,
            maturityThresholdValue: existingNumber.maturityThresholdValue ?? new Prisma.Decimal(0),
            duplicateThresholdValue: existingNumber.duplicateThresholdValue ?? new Prisma.Decimal(0),
            duplicateThresholdUnit: existingNumber.duplicateThresholdUnit ?? null,
            totalCalls: existingNumber.totalCalls,
            totalRevenue: existingNumber.totalRevenue,
            totalCost: existingNumber.totalCost,
            revenue: existingNumber.revenue,
            cost: existingNumber.cost,
            sid: existingNumber.sid,
            status: existingNumber.status,
            lastCallReceived: existingNumber.lastCallReceived ?? null,
            unrentStatus: existingNumber.unrentStatus,
            purchaseRequestId: existingNumber.purchaseRequestId ?? null,
            nextBillingAt: existingNumber.nextBillingAt,
            createdAt: existingNumber.createdAt,
            updatedAt: existingNumber.updatedAt,
          },
        })

        if (createHistory) {
          const deleteFromSuperadmin = await this.prisma.virtualNumber.delete({
            where: { id: matchedSuperadminNumber.id },
          })
          console.log("deleteFromSuperadmin=============", deleteFromSuperadmin);
        }

        const reassigned = await this.prisma.virtualNumber.create({
          data: {
            userId: user.id,
            teamId: user.teamId ? user.teamId : null,
            callFlowId: singleNumberPurchaseRequestData.callFlowId
              ? BigInt(singleNumberPurchaseRequestData.callFlowId)
              : null,
            campaignName: singleNumberPurchaseRequestData.campaignName,
            virtualNumber: matchedSuperadminNumber.virtualNumber,
            state: matchedSuperadminNumber.state,
            country: matchedSuperadminNumber.country,
            areaCode: singleNumberPurchaseRequestData.areaCode,
            forwardNumber: singleNumberPurchaseRequestData.forwardNumber,
            nextBillingAt: new Date(Date.now() + 29 * 24 * 60 * 60 * 1000),
            status: 'ACTIVE',
            unrentStatus: YesNo.NO,
            revenue: new Prisma.Decimal(monetisation.revenue),
            maturityThresholdValue: new Prisma.Decimal(monetisation.maturityThreshold),
            sid: matchedSuperadminNumber.sid,
          } as Prisma.VirtualNumberUncheckedCreateInput
        });

        console.log("reassigned=============", reassigned);

        // const reassigned = await this.prisma.virtualNumber.update({
        //   where: { id: matchedSuperadminNumber.id },
        //   data: {
        //     userId: user.id,
        //     teamId: user.teamId,
        //     callFlowId: singleNumberPurchaseRequestData.callFlowId,
        //     campaignName: singleNumberPurchaseRequestData.campaignName,
        //     areaCode: singleNumberPurchaseRequestData.areaCode,
        //     forwardNumber: singleNumberPurchaseRequestData.forwardNumber,
        //     nextBillingAt: new Date(Date.now() + 29 * 24 * 60 * 60 * 1000),
        //     status: 'ACTIVE',
        //     unrentStatus: YesNo.NO,
        //     revenue: monetisation.revenue,
        //     maturityThresholdValue: monetisation.maturityThreshold,
        //   },
        // });

        await this.deductUserCreditAndLog(user, Number(billingPackageData.id), cost);

        await this.markUserRequestLogSuccess(userReqeustLog.id);

        return true;

      } catch (error) {
        console.log("error", error);
        throw new HttpException(error.message, 400);
      }
    }
    return false;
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


  private async handleSuccessRequest(
    user: User,
    requestLog: UserRequestLog,
    requestData: SingleNumberPurchaseRequestData,
    responseData: any
  ) {
    try {
      const userPackage = await this.prisma.userPackage.findFirst({ where: { userId: user.id } });
      const billingPackage = await this.prisma.billingPackage.findFirst({ where: { id: userPackage.packageId } });
      const perNumberCost = billingPackage.costPerVirtualNumber;
      const tollFreeCost = new Prisma.Decimal(1);
      const isTollFree = isTollFreeAreaCode(requestData.areaCode);
      const cost = isTollFree ? tollFreeCost : perNumberCost;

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

      await this.prisma.user.update({
        where: { id: user.parentId || user.id },
        data: {
          currentCreditAmount: { decrement: cost }
        }
      });

      await this.prisma.userTransaction.create({
        data: {
          userId: user.id,
          teamId: user.teamId,
          packageId: billingPackage.id,
          amount: cost,
          transactionType: "OUT",
          transactionFor: TransactionFor.VirtualNumberPurchase
        }
      });

      const nextBillingAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      const monetisation = await this.getMonetisationData(user, userPackage);
      const formattedTN = formatUSNumber(requestData.virtualNumber);
      const forwardNum = formatUSNumber(requestData.forwardNumber);

      const virtualNumber = await this.prisma.virtualNumber.create({
        data: {
          userId: user.id,
          teamId: user.teamId,
          callFlowId: requestData.callFlowId ? BigInt(requestData.callFlowId) : null,
          campaignName: requestData.campaignName,
          forwardNumber: forwardNum,
          virtualNumber: formattedTN,
          areaCode: requestData.areaCode,
          nextBillingAt,
          sid: responseData["ReferenceID"],
          status: VNStatus.ACTIVE,
          unrentStatus: YesNo.NO,
          revenue: monetisation.revenue,
          cost,
          maturityThresholdValue: monetisation.maturityThreshold,
          purchaseRequestId: requestLog.userRequestId
        }
      });

      await this.setCallForwarding({ tn: virtualNumber.virtualNumber, forwardNumber: requestData.forwardNumber });

      await this.prisma.userRequestLog.update({
        where: { id: requestLog.id },
        data: { status: RequestLogStatus.SUCCESS }
      });

    } catch (error) {
      console.log("error", error);
      throw new HttpException(error.message, 400);
    }
  }

  private async getMonetisationData(user: User, userPackage: UserPackage) {

    try {
      const userDto: UserDto = {
        id: Number(user.id),
        parentId: user.parentId ? Number(user.parentId) : null,
        teamId: user.teamId ? Number(user.teamId) : null,
        roleName: "User",
        currentCreditAmount: user.currentCreditAmount?.toNumber() || 0,
        email: user.email,
        roleId: user.roleId ? Number(user.roleId) : null,
        packageStatus: userPackage.status,
        isEmailVerified: "YES"
      };

      const { data: settings } = await this.monitisationService.getMonetisation(userDto);

      let revenue = 0;
      let maturityThreshold = 0;

      for (const s of settings) {
        if (s.settingKey === "revenue_amount") {
          revenue = parseFloat(s.settingValue);
        } else if (s.settingKey === "maturity_threshold_value") {
          maturityThreshold = parseFloat(s.settingValue);
        }
      }

      return { revenue, maturityThreshold };

    } catch (error) {
      console.log("error", error);
      throw new HttpException(error.message, 400);
    }
  }

  private async findMatchingSuperadminNumber(virtualNumber: string): Promise<VirtualNumber | null> {
    try {
      const superadmin = await this.prisma.user.findFirst({
        where: { role: { name: 'Super_Admin' } },
        select: { id: true },
      });

      return await this.prisma.virtualNumber.findFirst({
        where: {
          userId: superadmin.id,
          virtualNumber,
          status: 'ACTIVE',
          unrentStatus: YesNo.NO,
        },
      });

    } catch (error) {
      console.log("error", error);
      throw new HttpException(error.message, 400);
    }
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
        areaCode: true,
        state: true,
        country: true,
        numberType: true
      },
      take: limit ? +limit : 10,
    });

    console.log("ownedVirtualNumbers===========>", ownedVirtualNumbers);

    if (ownedVirtualNumbers.length > 0) {
      const formatted = ownedVirtualNumbers.map((vn) => ({
        ID: vn.id,
        TN: vn.virtualNumber,
        State: vn.state || "",
        Country: vn.country || "",
        NumberType: vn.numberType || "",
      }));
      return formatted;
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

  private async resolveForwardNumbers(dto: OrderTnDto): Promise<{ forwardNumber: string; callFlowId: bigint | null }> {
    try {
      if (dto.call_flow_id) {
        const callFlow = await this.prisma.callFlow.findUnique({ where: { id: BigInt(dto.call_flow_id) } });
        if (!callFlow || !callFlow.forwardNumber) {
          return { forwardNumber: null, callFlowId: callFlow.id };
        }
        return { forwardNumber: callFlow.forwardNumber, callFlowId: callFlow.id };
      } else if (dto.forward_number) {
        return { forwardNumber: formatUSNumber(dto.forward_number), callFlowId: null };
      }
    } catch (error) {
      console.log("error", error);
    }
    return { forwardNumber: null, callFlowId: null };
  }

  async orderVirtualNumber(user: UserDto, dto: OrderTnDto) {
    try {

      const { forwardNumber, callFlowId } = await this.resolveForwardNumbers(dto);
      const virtualNumber = formatUSNumber(dto.virtual_number);
      const areaCode = this.validateAreaCode(virtualNumber);

      if (!forwardNumber) {
        throw new BadRequestException(400, "Forward number is missing or invalid");
      }

      if (!virtualNumber) {
        throw new BadRequestException(400, "Virtual number is missing or invalid");
      }

      if (!areaCode) {
        throw new BadRequestException(400, "Area code could not be derived from virtual number");
      }

      const userRequestData = await this.prisma.userRequest.create({
        data: {
          status: RequestStatus.PROCESSED,
          type: RequestType.SinglePurchase,
          userId: user.id,
          requestBody: {
            forwardNumber: forwardNumber,
            callFlowId: callFlowId && Number(callFlowId) !== 0 ? Number(callFlowId) : null,
            areaCode: areaCode,
            campaignName: dto.campaign_name

          },
          message: '',
          requestAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      console.log('userRequestData: ', userRequestData);

      const userRequestLogData = await this.prisma.userRequestLog.create({
        data: {
          status: RequestLogStatus.PROCESSING,
          userRequestId: userRequestData.id,
          type: RequestType.SinglePurchase,
          userId: user.id,
          requestData: {
            forwardNumber: forwardNumber,
            callFlowId: callFlowId && Number(callFlowId) !== 0 ? Number(callFlowId) : null,
            areaCode: areaCode,
            campaignName: dto.campaign_name,
            virtualNumber: virtualNumber
          },
          campaignName: dto.campaign_name,
          virtualNumber: virtualNumber,
          message: '',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      });

      console.log('userRequestLogData: ', userRequestLogData);

      const isSuccess = await this.processNumberSignlePurchaseReqeustLog(userRequestLogData);

      if (isSuccess) {
        return returnSuccess(200, 'Number purchase success.')
      } else {
        return returnError(400, 'Fail number purchase.');
      }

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

  private validateAreaCode(virtualNumber: string): string {
    let areaCode: string;
    try {
      areaCode = parseAreaCode(virtualNumber);
      if (areaCode === "800") {
        throw new HttpException("Area code 800 is not allowed", 400);
      }
    } catch (error) {
      console.log("error", error);
    }
    return areaCode;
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


  async createFileBulkOrderRequest(dto: SaveS3FilePathDto, user: UserDto) {
    try {
      let forwardTo = dto.forwardNumber
      const callFlowExists = await this.prisma.callFlow.findFirst({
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

          const userRequestLogData = await this.prisma.userRequestLog.create({
            data: {
              status: RequestLogStatus.QUEUE,
              userRequestId: request.id,
              type: RequestType.SinglePurchase,
              userId: request.userId,
              requestData: {
                address: record.address,
                cityName: logData.city,
                stateName: logData.state,
                postalCode: logData.postalCode,
                fileName: requestBody?.fileName || null,
                forwardNumber: finalForwardNumber,
                callFlowId: callFlow,
                areaCode: logData.areaCode,
                campaignName: record.campaign
              },
              campaignName: record.campaign,
              fileName: requestBody?.fileName,
              message: '',
              createdAt: new Date(),
              updatedAt: new Date()
            }
          });

          console.log('userRequestLogData: ', userRequestLogData);

        }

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

  private async extractCityStateZip(fullAddress: string): Promise<{ city: string; state: string; postalCode: string }> {
    try {
      const regex = /,\s*([^,]+),\s*([A-Z]{2})\s*(\d{5})/;
      const match = fullAddress.match(regex);

      if (!match) return null;

      return {
        city: match[1].trim(),
        state: match[2].trim(),
        postalCode: match[3].trim(),
      };
    } catch (error) {
      console.log('error', error);
      throw new HttpException(error.message, 400);
    }
  }

  private async extractLocationInfoFromGeocode(result: { city: string, state: string, postalCode: string }): Promise<{ city: string, state: string, postalCode: string, areaCode: string } | null> {
    try {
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
    } catch (error) {
      console.log("error", error);
      throw new HttpException(error.message, 400);
    }
  }

}