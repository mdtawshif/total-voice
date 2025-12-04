import { HttpModule } from "@nestjs/axios";
import { Module } from "@nestjs/common";

import { CommonService } from "../common/common.service";

import { BullBoardAuthModule } from "./bull-board/bull-board.module";

import { RedisModule } from "../redis/redis.module";
import { TasksService } from "./tasks.service";
import { BullModule } from "@nestjs/bullmq";
import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { DailyCallReportProcess } from "./process/daily-call-report.process";
import { NumbersService } from "../numbers/numbers.service";
import { AutoRechargeProcess } from "./process/auto-recharge.process";
import { PrismaService } from "nestjs-prisma";
import { PaymentModule } from "../payment/payment.module";
import { EmailService } from "../email/email.service";
import { SendReminderEmailsTask } from "./process/send_reminder_emails";
import { PaymentService } from "../payment/payment.service";
import { WeeklyCallReportProcess } from "./process/weekly-call-report.process";
import { WeeklyCallProfitReportProcess } from "./process/weekly-call-profit-report.process";
import { MonthlyCallReportProcess } from "./process/monthly-call-report.process";
import { MonthlyCallProfitReportProcess } from "./process/monthly-call-profit-report.process";
import { NotificationModule } from "../notification/notification.module";
import { MonitisationService } from "../user-settings/monitisation.service";
import { CancelSubscriptionProcess } from "./process/cancel-subscription.process";
import { AutoRechargeService } from "../payment/autorecharge.service";
import { VirtualNumberRenewProcess } from "./process/virtual-number-renew.process";
import { CheckoutSessionCompleteService } from "../payment/checkoutsessioncomplete.service";
import { BulkAssignProcess } from "./process/bulk-virtual-number-assign.process";
import { BulkPurchaseProcess } from "./process/bulk-virtual-number-purchase.process";
import { StripeWebhookService } from "../payment/stripe.webhook.service";
import { PackageRenewProcess } from "./process/package.renew.process";
import { PackageRenewService } from "../payment/package.renew.service";
import { BulkVirtualNumberPurchaseFromCsvProcess } from "./process/bulk-virtual-number-purchase-from-csv.process";
import { TrialUserActivationService } from "../payment/trial.user.activation.service";
import { TrialUserActivationProcess } from "./process/trial-user-activation.process";
import { DeactivateUserProcess } from "./process/deactivate-user.process";
import { UserService } from "../user/user.service";
import { RemoveIncompleteUserProcess } from "./process/remove-incomplete-user.process";
import { NegativeUsersReminderProcess } from "./process/negative-users-reminder.process";
import { GA4Service } from "../common/ga4.service";
import { NegativeUsersListProcess } from "./process/get-negative-users.process";
import { NumbersOrderService } from "../numbers/numbers-order.service";
import { SingleNumberPurchaseProcess } from "./process/signle-number-purchase-process";

@Module({
  imports: [
    BullModule.registerQueue(
      {
        name: QUEUE_NAMES.DAILY_CALL_REPORT
      },
      {
        name: QUEUE_NAMES.AUTO_RECHARGE
      },
      {
        name: QUEUE_NAMES.AUTO_VIRTUAL_NUMBER_RENEW
      },
      {
        name: QUEUE_NAMES.SEND_REMINDER_EMAIL
      },
      {
        name: QUEUE_NAMES.WEEKLY_CALL_REPORT
      },
      {
        name: QUEUE_NAMES.MONTHLY_CALL_REPORT
      },
      {
        name: QUEUE_NAMES.WEEKLY_CALL_PROFIT_REPORT
      },
      {
        name: QUEUE_NAMES.MONTHLY_CALL_PROFIT_REPORT
      },
      {
        name: QUEUE_NAMES.CANCEL_SUBSCRIPTION
      },
      {
        name: QUEUE_NAMES.BULK_ASSIGN
      },
      {
        name: QUEUE_NAMES.BULK_PURCHASE
      },
      {
        name: QUEUE_NAMES.SINGLE_PURCHASE
      },
      {
        name: QUEUE_NAMES.PACKAGE_RENEW
      },
      {
        name: QUEUE_NAMES.BULK_PURCHASE_FROM_CSV
      },
      {
        name: QUEUE_NAMES.TRIAL_USER_ACTIVATION
      },
      {
        name: QUEUE_NAMES.DEACTIVATE_ACCOUNT
      },
      {
        name: QUEUE_NAMES.REMOVE_INCOMPLETE_USER
      },
      {
        name: QUEUE_NAMES.NEGATIVE_USER_REMINDER
      },
      {
        name: QUEUE_NAMES.NEGATIVE_USER_LIST
      }
    ),
    BullBoardAuthModule,
    HttpModule,
    RedisModule,
    PaymentModule,
    NotificationModule
  ],
  providers: [
    TasksService,
    EmailService,
    PrismaService,
    CommonService,
    UserService,
    MonitisationService,
    NumbersService,
    PaymentService,
    DailyCallReportProcess,
    AutoRechargeProcess,
    VirtualNumberRenewProcess,
    CheckoutSessionCompleteService,
    SendReminderEmailsTask,
    WeeklyCallReportProcess,
    WeeklyCallProfitReportProcess,
    MonthlyCallReportProcess,
    MonthlyCallProfitReportProcess,
    CancelSubscriptionProcess,
    AutoRechargeService,
    BulkAssignProcess,
    BulkPurchaseProcess,
    StripeWebhookService,
    PackageRenewProcess,
    PackageRenewService,
    BulkVirtualNumberPurchaseFromCsvProcess,
    TrialUserActivationService,
    TrialUserActivationProcess,
    DeactivateUserProcess,
    RemoveIncompleteUserProcess,
    NegativeUsersReminderProcess,
    GA4Service,
    NegativeUsersListProcess,
    NumbersOrderService,
    SingleNumberPurchaseProcess
  ]
})
export class TasksModule { }
