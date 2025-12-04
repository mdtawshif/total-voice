import { Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { PrismaService } from "nestjs-prisma";
import { PinoLogger } from "nestjs-pino";
import { returnError, returnSuccess } from "../../common/helpers/response-handler.helper";
import { MyProfileDto } from "./dto/get-user.dto";
import { AutoRechargeDto, AutoRechargeSettingsDto, UpdateUserProfileDto } from "./dto/update-user.dto";
import { Prisma, RequestStatus, RequestType, UserStatus, User, PackageStatus, TransactionType, TransactionFor, RechargeStatus, AutoRechargeStatus, CyclePeriod, UserPackage, BillingPackage } from '@prisma/client';
import { ActivateUserDto, UserDto, UserQueryFilterDto, UsersSummary, UserStatusFilter } from './dto/user.dto';
import Stripe from "stripe";
import { DeactivateUserDto, ReactivateUserDto } from "./dto/deactivate-user.dto";
import { formatUSNumber } from "@/utils/formatUSNumber";
import { HttpService } from "@nestjs/axios";
import { ConfigService } from "@nestjs/config";
import { firstValueFrom } from "rxjs";
import { PackageRenewUserCardInfo } from "../payment/dto/package-renew.dto";
import { EmailService } from "../email/email.service";
import { differenceInDays } from "date-fns";
import { PaymentService } from "../payment/payment.service";

@Injectable()
export class UserService {
  private readonly apiUrl: string;
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly logger: PinoLogger,
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.apiUrl = this.configService.get<string>("BULKVS_API_URL");
  }

  async myProfile(user: MyProfileDto) {
    const query = Prisma.sql`
      SELECT 
        e.id,
        e.first_name,
        e.last_name,
        e.email,
        e.phone,
        e.status,
        e.role_id,
        e.is_mail_verified,
        e.current_credit_amount, 
        t.name as team_name
      FROM users e
      LEFT JOIN teams t ON e.team_id = t.id
      WHERE e.id = ${user.id}
    `;

    const userInfo = await this.prisma.$queryRaw(query);

    if (!userInfo || !userInfo[0]) {
      return returnError(404, 'User profile not found');
    }

    const responseData = {
      ...userInfo[0],
    }

    return returnSuccess(200, "Profile data fetched", responseData)
  }

  async updateUserProfile(user: UserDto, data: UpdateUserProfileDto) {
    // Check if the user exists
    const userInfo = await this.prisma.user.findUnique({
      where: {
        id: Number(data.id)
      },
    });

    if (!userInfo) {
      throw new NotFoundException('User not found');
    }

    // Update only the allowed fields
    const updatedUser = await this.prisma.user.update({
      where: {
        id: Number(data.id)
      },
      data: {
        firstName: data.first_name,
        lastName: data.last_name,
        phone: data.phone
      },
    });

    const updateUserTeamName = await this.prisma.team.update({
      where: {
        id: Number(updatedUser.teamId)
      },
      data: {
        name: data.team_name
      },
    })

    return {
      message: 'User profile updated successfully',
      data: {
        ...updatedUser,
        name: updateUserTeamName.name
      },
    };
  }

  async enableAutoRecharge(user: UserDto, data: AutoRechargeDto) {
    // Check if the user exists
    const userInfo = await this.prisma.user.findUnique({
      where: {
        id: Number(user.id)
      },
    });

    if (!userInfo) {
      throw new NotFoundException('User not found');
    }

    const updatedUser = await this.prisma.user.update({
      where: {
        id: Number(user.id)
      },
      data: {
        //autoRecharge: data.autoRecharge,
        autoRechargeAmount: data.autoRechargeAmount,
        minimumCreditThreshold: data.minimumCreditThreshold
      },
    });

    const parsedUpdatedUser = {
      ...updatedUser,
      autoRechargeAmount: Number(updatedUser.autoRechargeAmount),
      minimumCreditThreshold: Number(updatedUser.minimumCreditThreshold)
    };

    return {
      message: 'Successfully updated auto recharge',
      data: {
        ...parsedUpdatedUser,
      },
    };
  }

  async getAutoRechargeInfo(user: UserDto) {
    const query = Prisma.sql`
      SELECT 
        e.id,
        e.autoRecharge,
        e.autoRechargeAmount,
        e.minimumCreditThreshold
      FROM users e
      WHERE e.id = ${user.id}
    `;

    const userInfo = await this.prisma.$queryRaw(query);

    if (!userInfo || !userInfo[0]) {
      return returnError(404, 'User profile not found');
    }

    const responseData = {
      ...userInfo[0],
    }

    const parsedResponseData = {
      ...responseData,
      autoRechargeAmount: Number(responseData.autoRechargeAmount),
      minimumCreditThreshold: Number(responseData.minimumCreditThreshold)
    };

    return returnSuccess(200, "Profile data fetched", parsedResponseData);
  }


  async getUsersSummary(): Promise<UsersSummary> {

    const [userCounts] = await this.prisma.$queryRawUnsafe<UsersSummary[]>(`
    SELECT
      SUM(CASE WHEN up.id IS NULL THEN 1 ELSE 0 END) AS incompleteUsers,
      SUM(CASE WHEN up.status = 'TRIALING' AND u.status = 'ACTIVE' THEN 1 ELSE 0 END) AS trialUsers,
      SUM(CASE WHEN up.status = 'ACTIVE' AND u.status = 'ACTIVE' THEN 1 ELSE 0 END) AS paidUsers,
      SUM(CASE WHEN u.status = 'INACTIVE' THEN 1 ELSE 0 END) AS inactiveUsers,
      SUM(CASE WHEN up.id IS NOT NULL AND u.status IN ('ACTIVE', 'INACTIVE') THEN 1 ELSE 0 END) AS totalUsers
    FROM users u
    LEFT JOIN user_packages up ON up.user_id = u.id
    WHERE u.role_id = (
      SELECT id FROM roles WHERE name = 'Administrator' LIMIT 1
    );
  `);

    const [creditRow] = await this.prisma.$queryRawUnsafe<{ totalCredit: number }[]>(`
    SELECT SUM(amount) AS totalCredit
    FROM user_transactions
    WHERE transaction_type = 'IN';
  `);

    return {
      incompleteUsers: userCounts.incompleteUsers || 0,
      trialUsers: userCounts.trialUsers || 0,
      paidUsers: userCounts.paidUsers || 0,
      inactiveUsers: userCounts.inactiveUsers || 0,
      totalUsers: userCounts.totalUsers || 0,
      totalCredit: creditRow.totalCredit || 0,
    };
  }

  async getUsers(filter: UserQueryFilterDto) {

    const { status, query, page = 1, perPage = 10 } = filter;
    const offset = (page - 1) * perPage;

    const conditions: string[] = [
      `u.status in ('ACTIVE', 'DEACTIVATE_ACC_REQUESTED')`,
      `u.parent_id IS NULL`,
      `r.name = 'Administrator'`
    ];

    const params: any[] = [];

    if (status === UserStatusFilter.Paid) {
      conditions.push(`
      EXISTS (
        SELECT 1 FROM user_packages up
        WHERE up.user_id = u.id AND up.status = 'ACTIVE'
      )
    `);
    } else if (status === UserStatusFilter.Trial) {
      conditions.push(`
      EXISTS (
        SELECT 1 FROM user_packages up
        WHERE up.user_id = u.id AND up.status = 'TRIALING'
      )
    `);
    } else if (status === UserStatusFilter.IncompleteRegisterUser) {
      conditions.push(`
      NOT EXISTS (
        SELECT 1 FROM user_packages up
        WHERE up.user_id = u.id
      )
    `);
    }

    if (query) {
      conditions.push(`(
      u.email LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ?
    )`);
      const like = `%${query}%`;
      params.push(like, like, like);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const dataQuery = `
    SELECT 
      u.id AS userId, 
      u.created_at AS createdAt,
      u.first_name AS firstName,
      u.last_name AS lastName,
      u.email AS email,
      u.phone AS phone,
      u.status AS status,
      u.parent_id AS parentId,
      u.team_id AS teamId,
      u.role_id AS roleId,
      u.current_credit_amount AS currentCreditAmount,
      u.autoRecharge AS autoRecharge,
      u.autoRechargeAmount AS autoRechargeAmount,
      u.minimumCreditThreshold AS minimumCreditThreshold,
      r.name AS roleName,
      bp.name AS packageName,
      up.next_billing_date AS nextBillingDate,
      COALESCE((
        SELECT COUNT(*) FROM virtual_numbers vn WHERE vn.user_id = u.id
      ), 0) AS totalVirtualNumbers,
      COALESCE((
        SELECT SUM(vn.total_calls) FROM virtual_numbers vn WHERE vn.user_id = u.id
      ), 0) AS totalCalls,
      COALESCE((
        SELECT SUM(vn.total_revenue) FROM virtual_numbers vn WHERE vn.user_id = u.id
      ), 0.00) AS totalRevenue,
      COALESCE((
        SELECT SUM(ut.amount)
        FROM user_transactions ut
        WHERE ut.user_id = u.id AND ut.transaction_type = 'OUT'
      ), 0.00) AS totalAmountSpend, 
      CASE
        WHEN EXISTS (
          SELECT 1 FROM user_packages up
          WHERE up.user_id = u.id AND up.status = 'ACTIVE'
        ) THEN 'paid'
        WHEN EXISTS (
          SELECT 1 FROM user_packages up
          WHERE up.user_id = u.id AND up.status = 'TRIALING'
        ) THEN 'trial'
        ELSE 'incomplete'
      END AS userType
    FROM users u
    INNER JOIN roles r ON u.role_id = r.id
    LEFT JOIN user_packages up ON up.user_id = u.id AND up.status IN ('ACTIVE', 'TRIALING')
    LEFT JOIN billing_packages bp ON bp.id = up.package_id
    ${whereClause}
    ORDER BY u.created_at DESC
    LIMIT ? OFFSET ?;
  `;

    const countQuery = `
    SELECT COUNT(*) AS total
    FROM users u
    INNER JOIN roles r ON u.role_id = r.id
    ${whereClause};
  `;

    const paginatedParams = [...params, perPage, offset];

    const [users, totalResult] = await Promise.all([
      this.prisma.$queryRawUnsafe<any[]>(dataQuery, ...paginatedParams),
      this.prisma.$queryRawUnsafe<{ total: number }[]>(countQuery, ...params),
    ]);

    const total = Number(totalResult[0]?.total ?? 0);

    const usersSummary: UsersSummary = await this.getUsersSummary();

    return returnSuccess(200, 'Admin users fetched successfully', users, {
      total,
      page,
      perPage,
      totalPages: Math.ceil(total / perPage),
      usersSummary
    });

  }


  async getAdmins(user: UserDto) {
    const admins = await this.prisma.$queryRaw<any[]>`
      SELECT 
        u.id AS userId,
        u.first_name AS firstName,
        u.last_name AS lastName,
        u.email AS email,
        u.phone AS phone,
        u.status AS status,
        u.parent_id AS parentId,
        u.team_id AS teamId,
        u.role_id AS roleId,
        u.current_credit_amount AS currentCreditAmount,
        u.autoRecharge AS autoRecharge,
        u.autoRechargeAmount AS autoRechargeAmount,
        u.minimumCreditThreshold AS minimumCreditThreshold,
        r.name AS roleName
      FROM users u
      INNER JOIN roles r ON u.role_id = r.id
      WHERE u.status = 'ACTIVE'
        AND u.parent_id IS NULL
        AND r.name = 'Administrator'
    `;

    return returnSuccess(200, "Admin users fetched successfully", admins);
  }

  async updateAutoRechargeSettings(user: UserDto, dto: AutoRechargeSettingsDto) {
    const updatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        autoRechargeAmount: dto.autoRechargeAmount,
        minimumCreditThreshold: BigInt(dto.minimumCreditThreshold)
      }
    });

    return {
      message: 'Auto recharge settings updated successfully',
      data: {
        autoRechargeAmount: Number(updatedUser.autoRechargeAmount),
        minimumCreditThreshold: Number(updatedUser.minimumCreditThreshold)
      }
    };
  }

  async getUserCardInfo(user: UserDto) {
    const stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: '2023-10-16',
    });

    const cardInfo = await this.prisma.userCardInfo.findFirst({
      where: {
        userId: user.id,
      },
      select: {
        id: true,
        cardNumber: true,
        cardBrand: true,
        cardExpMonth: true,
        cardExpYear: true,
      },
    });

    if (!cardInfo) {
      return returnError(404, 'User card info not found');
    }

    return returnSuccess(200, 'User card info fetched successfully', {
      cardInfo,
    });
  }

  async deactivateUser(dto: DeactivateUserDto) {

    const userPackageData = await this.prisma.userPackage.findFirst({
      where: {
        userId: dto.id,
        status: { in: ['ACTIVE', 'TRIALING'] },
      }
    })

    console.log("userPackageData-===============", userPackageData);
    if (!userPackageData) {
      throw new NotFoundException("User package not found");
    }

    const now = new Date();

    const calculateDays = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)  // Add 30 days

    const executeAt =
      dto.cancelType === 'now'
        ? now
        : calculateDays;

    // Add to UserRequest queue
    await this.prisma.userRequest.create({
      data: {
        userId: dto.id,
        type: RequestType.DeactivateUser,
        requestAt: now,
        scheduleAt: executeAt,
        requestBody: {
          cancelType: dto.cancelType,
          userPackageId: Number(userPackageData.id),
          executeAt: executeAt,
        },
        status: RequestStatus.QUEUE,
        message: dto.message || null,
      },
    });

    await this.prisma.user.update({
      where: { id: dto.id },
      data: {
        status: UserStatus.DEACTIVATE_ACC_REQUESTED,
      },
    });

    return {
      status: 200,
      success: true,
      message: 'Deactivation requested successfully',
    };

  }

  async processDeactivateUsers() {

    const now = new Date();
    const superAdminData = await this.getActiveSuperAdmin();


    if (!superAdminData) {
      throw new NotFoundException("Super admin data not found");
    }

    const requests = await this.prisma.userRequest.findMany({
      where: {
        status: RequestStatus.QUEUE,
        type: RequestType.DeactivateUser,
        scheduleAt: { lte: now },
      },
    });

    for (const request of requests) {

      await this.markRequestProcessing(Number(request.id));

      try {

        const body = request.requestBody as {
          userPackageId: number;
          cancelType: 'now' | 'after_30_days';
          executeAt: string;
        };

        console.log('requestBody', body);

        const userPackage = await this.prisma.userPackage.findUnique({
          where: { id: body.userPackageId }
        });

        if (!userPackage || !userPackage.userId) {
          await this.prisma.userRequest.update({
            where: { id: request.id },
            data: {
              status: RequestStatus.INVALID,
              message: 'User package not found',
            },
          }); continue;
        }

        const userId = userPackage.userId;
        console.log('userId', userId);

        await this.deleteStripeCustomer(Number(userId));
        await this.reassignVirtualNumbers(Number(userId), { id: Number(superAdminData.id), teamId: Number(superAdminData.teamId) });
        await this.deleteUserCallFlows(Number(userId));


        // ✅ Final user status update
        await this.prisma.user.update({
          where: { id: userId },
          data: {
            status: UserStatus.DELETED,
          },
        });

        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.PROCESSED,
            message: 'Deactivation completed',
          },
        });

      } catch (error) {

        await this.prisma.userRequest.update({
          where: { id: request.id },
          data: {
            status: RequestStatus.FAILED,
            message: `Failed to process Deactivation: ${error.message}`,
          },
        });

      }
    }
  }

  private async getActiveSuperAdmin() {
    const role = await this.prisma.role.findFirst({
      where: { name: 'Super_Admin' },
      select: { id: true },
    });

    if (!role) return null;

    return this.prisma.user.findFirst({
      where: { roleId: role.id, status: UserStatus.ACTIVE },
      select: { id: true, teamId: true },
    });
  }

  private async markRequestProcessing(requestId: number) {
    await this.prisma.userRequest.update({
      where: { id: requestId },
      data: {
        status: RequestStatus.PROCESSING,
        message: 'Started processing Deactivation',
      },
    });
  }

  private async deleteStripeCustomer(userId: number) {

    try {
      const cardInfo = await this.prisma.userCardInfo.findFirst({
        where: {
          userId,
          status: UserStatus.ACTIVE,
          customerId: { not: null },
        },
        select: { customerId: true },
      });

      const stripeCustomerId = cardInfo?.customerId || null;
      console.log('stripeCustomerId', stripeCustomerId);
      if (stripeCustomerId) {

        const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
          apiVersion: "2023-10-16",
        });
        const stripeCustomerDeleteResponse = await stripe.customers.del(stripeCustomerId);
        console.log('stripeCustomerDeleteResponse======================', stripeCustomerDeleteResponse.deleted);
      }
    } catch (error) {
      console.error('Error deleting Stripe customer:', error);
    }
  }

  private async reassignVirtualNumbers(
    userId: number,
    superAdmin: { id: number; teamId: number }
  ) {

    const virtualNumbers = await this.prisma.virtualNumber.findMany({
      where: { userId },
    });
    console.log('virtualNumbers', virtualNumbers.length);

    for (const vn of virtualNumbers) {
      console.log("vn=================", vn)

      const formattedVN = formatUSNumber(vn.virtualNumber);
      const params = {
        TN: formattedVN,
        "Call Forward": "",
      };

      try {
        console.log("params==========================", params)
        console.log("apiurl================", this.apiUrl);

        const response = await firstValueFrom(
          this.httpService.post(`${this.apiUrl}/tnRecord`, params, {
            headers: {
              Authorization: `Bearer ${this.configService.get<string>('BULKVS_API_TOKEN')}`,
              Accept: 'application/json',
            },
          })
        );
        console.log("response==========================", response.status);
        const updateSuccess = response.status >= 200 && response.status < 300;
        console.log('updateSuccess', updateSuccess);
        if (updateSuccess) {
          const updateVN = await this.prisma.virtualNumber.update({
            where: { id: vn.id },
            data: {
              userId: superAdmin.id,
              teamId: superAdmin.teamId,
              forwardNumber: null,
            },
          });

          console.log("updateVN==========================", updateVN);
        } else {
          console.warn(`BulkVS API failed for ${vn.virtualNumber}`);
        }
      } catch (vnError) {
        console.error(`Error updating VN ${vn.virtualNumber} in BulkVS:`, vnError.message);
      }
    }
  }

  private async deleteUserCallFlows(userId: number) {
    await this.prisma.callFlow.deleteMany({
      where: { userId },
    });
  }

  async reactivateUser(dto: ReactivateUserDto) {
    await this.prisma.user.update({
      where: { id: dto.id },
      data: {
        status: UserStatus.ACTIVE,
      },
    });

    const userRequestId = await this.prisma.userRequest.findFirst({
      where: {
        userId: dto.id,
        type: RequestType.DeactivateUser
      },
      select: { id: true },
    });

    if (userRequestId) {
      await this.prisma.userRequest.delete({
        where: { id: userRequestId.id }
      });
    }

    return {
      success: true,
      message: "User has been reactivated.",
    };
  }

  async activateUser(dto: ActivateUserDto): Promise<{ message: string; status: string }> {

    const userData = await this.prisma.user.findFirst({
      where: { id: dto.userId },
    });

    if (!userData) {
      throw new NotFoundException('User not found.');
    }

    const userPackageData = await this.prisma.userPackage.findFirst({
      where: {
        userId: dto.userId
      }
    });

    if (!userPackageData) {
      throw new NotFoundException('User selected package not found.');
    }

    if (userPackageData.status === PackageStatus.ACTIVE) {
      return { message: 'User is already active.', status: 'Fail' };
    }

    if (userPackageData.status != PackageStatus.TRIALING) {
      return { message: 'User is already active.', status: 'Fail' };
    }

    const billingPackageData = await this.prisma.billingPackage.findFirst({
      where: {
        id: userPackageData.packageId
      }
    });

    if (!billingPackageData) {
      throw new NotFoundException('User selected package not found.');
    }

    const result: PackageRenewUserCardInfo | null =
      await this.prisma
        .$queryRaw<PackageRenewUserCardInfo[]>`
      SELECT 
        uci.customer_id AS customerId,
        u.id AS userId,
        uci.id AS cardInfoId,
        u.team_id AS teamId,
        up.package_id AS packageId,
        bp.charge_amount AS chargeAmount
      FROM users u
      INNER JOIN user_card_infos uci ON u.id = uci.user_id 
      INNER JOIN user_packages up ON u.id = up.user_id
      INNER JOIN billing_packages bp ON up.package_id = bp.id
      WHERE 
        u.status = 'ACTIVE' 
        AND u.parent_id IS NULL 
        AND uci.status = 'ACTIVE' 
        AND up.status = 'TRIALING'
        AND u.id = ${dto.userId}
    `.then(rows => rows[0] ?? null); // safely get the first result

    if (!result) {
      throw new NotFoundException('User selected package not found.');
    }

    let amount: number = 0; // explicitly tell TypeScript it will be a number

    if (result.chargeAmount instanceof Prisma.Decimal) {
      amount = result.chargeAmount.toNumber();
    } else if (typeof result.chargeAmount === "string") {
      amount = parseFloat(result.chargeAmount);
    } else if (typeof result.chargeAmount === "number") {
      amount = result.chargeAmount;
    }

    if (amount <= 0 || isNaN(amount)) {
      console.log("invalid charge amount", amount);
      throw new NotFoundException("invalid charge amount.");
    }

    if (userData.currentCreditAmount.toNumber() >= amount) {
      const userActivationFromCurrentCredit = await this.chargeFromCurrentCredit(userData, result, amount, userPackageData, billingPackageData);
      console.log("userActivationFromCurrentCredit", userActivationFromCurrentCredit);
    } else {
      const packageRenewChargeFromStripeCard = await this.chargeFromStripeCard(userData, result, amount, userPackageData, billingPackageData);
      console.log("packageRenewChargeFromStripeCard", packageRenewChargeFromStripeCard);
      if (!packageRenewChargeFromStripeCard) {
        const packageRenewChargeFromCurrentCredit = await this.chargeFromCurrentCreditForce(userData, result, amount, userPackageData, billingPackageData);
        console.log("packageRenewChargeFromCurrentCredit", packageRenewChargeFromCurrentCredit);
      }
    }

    return { message: 'User transitioned from trial to active.', status: 'Success' };

  }

  async chargeFromCurrentCredit(userData: User, packageRenewUserCardInfoData: PackageRenewUserCardInfo, amount: number, userPackage: UserPackage, billingPackageData: BillingPackage): Promise<boolean> {

    //Decrement current credit
    await this.prisma.user.update({
      where: {
        id: packageRenewUserCardInfoData.userId
      },
      data: {
        currentCreditAmount: {
          decrement: amount
        }
      }
    });

    //Add user transaction
    const userTransactionData = await this.prisma.userTransaction.create({
      data: {
        userId: Number(packageRenewUserCardInfoData.userId),
        teamId: packageRenewUserCardInfoData.teamId,
        amount: amount,
        packageId: packageRenewUserCardInfoData.packageId,
        transactionType: TransactionType.OUT,
        transactionFor: TransactionFor.PackagePurchase,
      },
    });

    console.log('userTransactionData', userTransactionData);

    //Add user package renew history 
    const userPackageRenewHistoryData = await this.prisma.userPackageRenewHistory.create({
      data: {
        userId: Number(packageRenewUserCardInfoData.userId),
        teamId: packageRenewUserCardInfoData.teamId,
        cardInfoId: packageRenewUserCardInfoData.cardInfoId,
        packageId: packageRenewUserCardInfoData.packageId,
        status: RechargeStatus.SUCCESS,
        chargeAmount: amount
      },
    });

    console.log('userPackageRenewHistoryData', userPackageRenewHistoryData);

    const updateNextBillingDate = await this.updateNextBillingDate(userPackage, billingPackageData);

    console.log('updateNextBillingDate : ', updateNextBillingDate);

    //Send mail for package renew 
    const mailSendSuccess = await this.sendPackageRenewSuccessMail(amount, userData);

    console.log('mailSendSuccess : ', mailSendSuccess);

    return true;
  }

  async chargeFromStripeCard(userData: User, packageRenewUserCardInfoData: PackageRenewUserCardInfo, amount: number, userPackage: UserPackage, billingPackageData: BillingPackage): Promise<boolean> {

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: "2023-10-16",
    });

    const feePercent = 0.029;
    const feeFixed = 0.3;
    const totalAmount = amount + amount * feePercent + feeFixed;
    const rechargeAmount = Math.round(totalAmount * 100);

    console.log("amount", amount);
    console.log("type of amount ", typeof amount);
    console.log("totalAmount", totalAmount);
    console.log("type of totalAmount ", typeof totalAmount);
    console.log("rechargeAmount", rechargeAmount);
    console.log("type of rechargeAmount ", typeof rechargeAmount);
    console.log(`Charging user ${packageRenewUserCardInfoData.userId} an amount of ${totalAmount} cents (${rechargeAmount} USD).`);

    if (isNaN(rechargeAmount)) {
      console.log(`Invalid chargeAmount for user ${packageRenewUserCardInfoData.userId}: ${rechargeAmount}`);
      return false;
    }

    try {

      const paymentMethods = await stripe.paymentMethods.list({
        customer: packageRenewUserCardInfoData.customerId,
        type: "card",
      });

      const paymentIntent = await stripe.paymentIntents.create({
        amount: rechargeAmount,
        currency: "usd",
        customer: packageRenewUserCardInfoData.customerId,
        payment_method: paymentMethods.data[0]?.id,
        off_session: true,
        confirm: true,
        metadata: {
          user_id: packageRenewUserCardInfoData.userId?.toString() || '',
          team_id: packageRenewUserCardInfoData.teamId?.toString() || '',
          pakage_renew: "true",
        },
        description: `Package renew charge of $${amount}`,
      });

      console.log('paymentIntent', paymentIntent);

      const userTransactionDataForIn = await this.prisma.userTransaction.create({
        data: {
          userId: Number(packageRenewUserCardInfoData.userId),
          teamId: packageRenewUserCardInfoData.teamId,
          amount: amount,
          packageId: packageRenewUserCardInfoData.packageId,
          transactionType: TransactionType.IN,
          transactionFor: TransactionFor.PackageRenew,
        },
      });

      console.log('userTransactionDataForIn', userTransactionDataForIn);

      const userTransactionDataForOut = await this.prisma.userTransaction.create({
        data: {
          userId: Number(packageRenewUserCardInfoData.userId),
          teamId: packageRenewUserCardInfoData.teamId,
          amount: amount,
          packageId: packageRenewUserCardInfoData.packageId,
          transactionType: TransactionType.OUT,
          transactionFor: TransactionFor.PackagePurchase,
        },
      });

      console.log('userTransactionDataForOut', userTransactionDataForOut);

      const userPackageRenewHistoryData = await this.prisma.userPackageRenewHistory.create({
        data: {
          userId: Number(packageRenewUserCardInfoData.userId),
          teamId: packageRenewUserCardInfoData.teamId,
          cardInfoId: packageRenewUserCardInfoData.cardInfoId,
          packageId: packageRenewUserCardInfoData.packageId,
          status: RechargeStatus.SUCCESS,
          chargeAmount: amount
        },
      });

      console.log('userPackageRenewHistoryData', userPackageRenewHistoryData);

      const updateNextBillingDate = await this.updateNextBillingDate(userPackage, billingPackageData);

      console.log('updateNextBillingDate : ', updateNextBillingDate);

      const mailSendSuccess = await this.sendPackageRenewSuccessMail(amount, userData);

      console.log('mailSendSuccess : ', mailSendSuccess);

      return true;

    } catch (error) {
      console.error("Package renew payment failed:", error);
      const userPackageRenewHistoryData = await this.prisma.userPackageRenewHistory.create({
        data: {
          userId: Number(packageRenewUserCardInfoData.userId),
          teamId: packageRenewUserCardInfoData.teamId,
          cardInfoId: packageRenewUserCardInfoData.cardInfoId,
          packageId: packageRenewUserCardInfoData.packageId,
          status: RechargeStatus.FAILED,
          failReason: error.message ?? "Unknown failure during auto-recharge",
        },
      });
      console.log(`userPackageRenewHistoryData`, userPackageRenewHistoryData);
      // Optionally: log or send Slack alert to your team
      console.log(`Package renew failed for user ${packageRenewUserCardInfoData.userId}: ${error.message}`);
      return false;
    }

    return false;
  }

  async chargeFromCurrentCreditForce(userData: User, packageRenewUserCardInfoData: PackageRenewUserCardInfo, amount: number, userPackage: UserPackage, billingPackageData: BillingPackage): Promise<boolean> {

    await this.prisma.user.update({
      where: {
        id: packageRenewUserCardInfoData.userId
      },
      data: {
        currentCreditAmount: {
          decrement: amount
        }
      }
    });

    const userTransactionData = await this.prisma.userTransaction.create({
      data: {
        userId: Number(packageRenewUserCardInfoData.userId),
        teamId: packageRenewUserCardInfoData.teamId,
        amount: amount,
        packageId: packageRenewUserCardInfoData.packageId,
        transactionType: TransactionType.OUT,
        transactionFor: TransactionFor.PackagePurchase,
      },
    });

    console.log('userTransactionData', userTransactionData);

    const userPackageRenewHistoryData = await this.prisma.userPackageRenewHistory.create({
      data: {
        userId: Number(packageRenewUserCardInfoData.userId),
        teamId: packageRenewUserCardInfoData.teamId,
        cardInfoId: packageRenewUserCardInfoData.cardInfoId,
        packageId: packageRenewUserCardInfoData.packageId,
        status: RechargeStatus.SUCCESS,
        chargeAmount: amount
      },
    });

    console.log('userPackageRenewHistoryData', userPackageRenewHistoryData);

    const updateNextBillingDate = await this.updateNextBillingDate(userPackage, billingPackageData);

    console.log('updateNextBillingDate : ', updateNextBillingDate);

    const mailSendSuccess = await this.sendPackageRenewSuccessMail(amount, userData);

    console.log('mailSendSuccess : ', mailSendSuccess);

    return true;
  }

  /**
  * Update the next billing date of a user's package based on the billing package cycle period.
  */
  private async updateNextBillingDate(userPackage: UserPackage, billingPackageData: BillingPackage): Promise<boolean> {
    const nextBillingDate = new Date();
    const cyclePeriod = billingPackageData.cyclePeriod as CyclePeriod;

    if (cyclePeriod === CyclePeriod.MONTH) {
      nextBillingDate.setDate(nextBillingDate.getDate() + 29);
    } else if (cyclePeriod === CyclePeriod.YEAR) {
      nextBillingDate.setDate(nextBillingDate.getDate() + 364);
    } else if (cyclePeriod === CyclePeriod.LIFETIME) {
      nextBillingDate.setFullYear(nextBillingDate.getFullYear() + 100);
    }

    await this.prisma.userPackage.update({
      where: { id: userPackage.id },
      data: {
        nextBillingDate: nextBillingDate,
        status: PackageStatus.ACTIVE,
        trialMode: AutoRechargeStatus.NO,
        updatedAt: new Date(),
      },
    });

    this.logger.info(`Next billing date updated for package ${userPackage.id} to ${nextBillingDate}`);

    return true;
  }

  /**
  * Send success email after user activation.
  */
  async sendPackageRenewSuccessMail(amount: number, user: User): Promise<boolean> {

    console.log('user', user);

    if (user?.email) {

      const fullName = `${user.firstName} ${user.lastName || ""}`.trim();
      const subject = `Activation From Trial Successful - $${amount} charged`;
      const body = `
            <p>Dear ${fullName || "User"},</p>
            <p>We are excited to let you know that your account has been successfully <strong>activated from trial to an active subscription</strong>.</p>
            <p>A payment of <strong>$${amount.toFixed(2)}</strong> has been processed to continue providing uninterrupted access to your account features and services.</p>
            <p>Thank you for choosing us and being part of our community. If you have any questions or need assistance, feel free to reach out to our support team at any time.</p>
              <br/>
            <p>Best regards,</p>
            <p>VoiceTotal Notification System</p>
        `;

      const sendTeamInviteEmailData = await this.emailService.sendEmail({
        to: user.email,
        subject,
        body,
        user_id: BigInt(user.id),
        team_id: user.teamId ? BigInt(user.teamId) : undefined,
      });

      console.log('sendTeamInviteEmailData', sendTeamInviteEmailData);

      return true;

    }

    return false;

  }
  async getAllUsersCreditStatus() {

    const users = await this.prisma.user.findMany({
      where: {
        currentCreditAmount: {
          lt: 0, // less than 0
        },
        negativeCreditDate: null,
      },
      select: {
        id: true,
        teamId: true,
        firstName: true,
        lastName: true,
        email: true,
        currentCreditAmount: true,
        negativeCreditDate: true
      },
    });

    const now = new Date();

    for (const userData of users) {

      await this.prisma.user.update({
        where: { id: userData.id },
        data: { negativeCreditDate: now }
      });

    }

    await this.prisma.user.updateMany({
      where: { currentCreditAmount: { gte: 0 } },
      data: { negativeCreditDate: null }
    });

    return users;

  }

  async notifyNegativeUsers() {

    try {

      const users = await this.prisma.user.findMany({
        where: {
          currentCreditAmount: {
            lt: 0, // less than 0
          },
          NOT: {
            negativeCreditDate: null,
          },
          status: {
            in: [UserStatus.ACTIVE, UserStatus.INACTIVE],
          },
        },
        select: {
          id: true,
          teamId: true,
          firstName: true,
          lastName: true,
          email: true,
          currentCreditAmount: true,
          negativeCreditDate: true
        },
      });

      console.log("notifyNegativeUsers users.lenght=================", users.length);

      for (const userData of users) {

        try {
          console.log("userData=================", userData);
          // Always send warning email if user is currently negative
          const sendNegativeCreditWarning = await this.sendNegativeCreditWarning(userData);
          console.log("sendNegativeCreditWarning=================", sendNegativeCreditWarning);
        } catch (userError) {
          console.error(`Error processing user ${userData.id}:`, userError);
        }
      }

    } catch (error) {
      console.error('Error in notifyNegativeUsers:', error);
    }

  }

  async userInactiveProcessDueToNegativeCredit() {

    try {

      const users = await this.prisma.$queryRawUnsafe<User[]>(`
          SELECT
            id,
            team_id,
            first_name,
            last_name,
            email,
            current_credit_amount,
            negative_credit_date
          FROM
            users
          WHERE
            current_credit_amount < 0
            AND negative_credit_date IS NOT NULL
            AND DATEDIFF(NOW(), negative_credit_date) >= 14
            AND status = 'ACTIVE';
        `);


      console.log("userInactiveProcessDueToNegativeCredit users.lenght=================", users.length);

      for (const userData of users) {
        try {
          console.log("userData=================", userData);
          await this.prisma.user.update({
            where: {
              id: userData.id
            },
            data: {
              status: UserStatus.INACTIVE
            }
          });
          await this.sendDeactivationEmail(userData);
        } catch (userError) {
          console.error(`Error processing user ${userData.id}:`, userError);
        }
      }
    } catch (error) {
      console.error('Error in sentMailToUserOfNegativeCredit:', error);
      throw error;
    }

  }

  async userDeleteProcessDueToNegativeCredit() {

    try {

      const users = await this.prisma.$queryRawUnsafe<User[]>(`
                    SELECT
                      id,
                      team_id,
                      first_name,
                      last_name,
                      email,
                      current_credit_amount,
                      negative_credit_date
                    FROM
                      users
                    WHERE
                      current_credit_amount < 0
                      AND negative_credit_date IS NOT NULL
                      AND DATEDIFF(NOW(), negative_credit_date) >= 30
                      AND status IN ('ACTIVE', 'INACTIVE');
                  `);

      console.log("userDeleteProcessDueToNegativeCredit users.lenght=================", users.length);

      for (const userData of users) {
        try {

          console.log("userData=================", userData);
          const userPacakgeData = await this.prisma.userPackage.findFirst({
            where: {
              userId: userData.id
            }
          });
          if (userPacakgeData) {
            const now = new Date();
            await this.prisma.userRequest.create({
              data: {
                userId: userData.id,
                type: RequestType.CancelSubscription,
                requestAt: now,
                scheduleAt: now,
                requestBody: {
                  cancelType: 'now',
                  userPackageId: Number(userPacakgeData.id),
                  executeAt: now,
                },
                status: RequestStatus.QUEUE,
                message: 'Subscription automatically cancelled due to 30+ days negative credit',
              },
            });

            await this.prisma.user.update({
              where: { id: userData.id },
              data: { status: UserStatus.CANCEL_SUB_REQUESTED },
            });

          } else {
            await this.prisma.user.update({
              where: {
                id: userData.id
              },
              data: {
                status: UserStatus.DELETED
              }
            });
          }

          await this.sendCancellationEmail(userData);

        } catch (userError) {
          console.error(`Error processing user ${userData.id}:`, userError);
        }
      }
    } catch (error) {
      console.error('Error in sentMailToUserOfNegativeCredit:', error);
      throw error;
    }
  }

  /**
 * Cancel user subscription internally due to negative credit.
 */
  private async cancelUserForNegativeCredit(userDto: UserDto, userPackageId: number) {
    try {
      const userPackageData = await this.prisma.userPackage.findFirst({
        where: {
          id: userPackageId,
          status: { in: ['ACTIVE', 'TRIALING'] },
        }
      });

      if (!userPackageData) {
        console.warn(`User package not found for user ${userDto.id}`);
        return;
      }

      const now = new Date();
      await this.prisma.userRequest.create({
        data: {
          userId: userDto.id,
          type: RequestType.CancelSubscription,
          requestAt: now,
          scheduleAt: now,
          requestBody: {
            cancelType: 'now',
            userPackageId: Number(userPackageData.id),
            executeAt: now,
          },
          status: RequestStatus.QUEUE,
          message: 'Subscription automatically cancelled due to 30+ days negative credit',
        },
      });

      await this.prisma.user.update({
        where: { id: userDto.id },
        data: { status: 'CANCEL_SUB_REQUESTED' },
      });

      console.log(`User ${userDto.id} subscription cancelled due to negative credit`);
    } catch (error) {
      console.error(`Error cancelling user ${userDto.id} subscription:`, error);
      throw error;
    }
  }

  private async sendNegativeCreditWarning(userData: any) {
    try {
      const fullName = `${userData.firstName} ${userData.lastName || ""}`.trim();
      const subject = `Negative Credit Alert`;
      const body = `
        <p>Dear ${fullName || "User"},</p>
        <p>Your account has gone into negative balance.</p>
        <p>Please recharge to avoid service interruptions. After 14 days, your account will be deactivated, and after 30 days, your subscription will be cancelled.</p>
        <p>Best regards,</p>
        <br/>
        <p>VoiceTotal Notification System</p>
      `;
      const isSendEmail = await this.emailService.sendEmail({
        to: userData.email,
        subject,
        body,
        user_id: BigInt(userData.id),
        team_id: userData.teamId ? BigInt(userData.teamId) : undefined,
      });
      console.log('isSendEmail', isSendEmail);
    } catch (error) {
      console.error(`Error sending negative credit warning to user ${userData.id}:`, error);
    }
  }

  private async sendDeactivationEmail(userData: any) {
    try {
      const fullName = `${userData.firstName} ${userData.lastName || ""}`.trim();
      const subject = `Account Deactivated Due to Negative Credit`;
      const body = `
        <p>Dear ${fullName || "User"},</p>
        <p>Your account has been deactivated because your credit balance has remained negative for 14 days.</p>
        <p>You can recover your account by contacting our support team and clearing your dues.</p>
        <p>Best regards,</p>
        <br/>
        <p>VoiceTotal Notification System</p>
      `;
      const isSendEmail = await this.emailService.sendEmail({
        to: userData.email,
        subject,
        body,
        user_id: BigInt(userData.id),
        team_id: userData.teamId ? BigInt(userData.teamId) : undefined,
      });
      console.log('isSendEmail', isSendEmail);

    } catch (error) {
      console.error(`Error sending deactivation email to user ${userData.id}:`, error);
    }
  }

  private async sendCancellationEmail(userData: any) {
    try {
      const fullName = `${userData.firstName} ${userData.lastName || ""}`.trim();
      const subject = `Subscription Cancelled Due to Negative Credit`;
      const body = `
        <p>Dear ${fullName || "User"},</p>
        <p>Your subscription has been cancelled because your credit balance has remained negative for 30 days.</p>
        <p>If you wish to reactivate, please contact our support team.</p>
        <p>Best regards,</p>
        <br/>
        <p>VoiceTotal Notification System</p>
      `;
      const isSendEmail = await this.emailService.sendEmail({
        to: userData.email,
        subject,
        body,
        user_id: BigInt(userData.id),
        team_id: userData.teamId ? BigInt(userData.teamId) : undefined,
      });
      console.log('isSendEmail', isSendEmail);
    } catch (error) {
      console.error(`Error sending cancellation email to user ${userData.id}:`, error);
    }
  }

  private mapToUserDto(userData: any): UserDto {
    return {
      id: Number(userData.id),
      teamId: Number(userData.teamId),
      email: userData.email,
      currentCreditAmount: Number(userData.currentCreditAmount),
      parentId: 0,          // Default or fetch actual parentId if required
      roleId: 0,            // Default or fetch from DB
      roleName: "USER",     // Default or fetch from DB
      packageStatus: "",    // Default or fetch from DB
      minimumCreditThreshold: null,
    };
  }
}
