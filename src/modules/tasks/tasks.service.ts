import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Cron, CronExpression } from "@nestjs/schedule";
import { WebhookStatus } from "@prisma/client";
import { Queue } from "bullmq";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { PrismaService } from "nestjs-prisma";

@Injectable()
export class TasksService {
  constructor(
    @InjectPinoLogger(TasksService.name)
    private readonly logger: PinoLogger,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUE_NAMES.DAILY_CALL_REPORT)
    private readonly checkDailyCallReport: Queue,
    @InjectQueue(QUEUE_NAMES.AUTO_RECHARGE)
    private readonly checkDailyAutoRecharge: Queue,
    @InjectQueue(QUEUE_NAMES.AUTO_VIRTUAL_NUMBER_RENEW)
    private readonly checkAutoVirtualNumberRenew: Queue,
    @InjectQueue(QUEUE_NAMES.SEND_REMINDER_EMAIL)
    private readonly checkSendReminderEmail: Queue,
    @InjectQueue(QUEUE_NAMES.WEEKLY_CALL_REPORT)
    private readonly checkWeeklyCallReport: Queue,
    @InjectQueue(QUEUE_NAMES.MONTHLY_CALL_REPORT)
    private readonly checkMonthlyCallReport: Queue,
    @InjectQueue(QUEUE_NAMES.WEEKLY_CALL_PROFIT_REPORT)
    private readonly checkWeeklyCallProfitReport: Queue,
    @InjectQueue(QUEUE_NAMES.MONTHLY_CALL_PROFIT_REPORT)
    private readonly checkMonthlyCallProfitReport: Queue,
    @InjectQueue(QUEUE_NAMES.CANCEL_SUBSCRIPTION)
    private readonly checkCancelSubscription: Queue,
    @InjectQueue(QUEUE_NAMES.BULK_ASSIGN)
    private readonly checkBulkAssign: Queue,
    @InjectQueue(QUEUE_NAMES.BULK_PURCHASE)
    private readonly checkBulkPurchase: Queue,
    @InjectQueue(QUEUE_NAMES.SINGLE_PURCHASE)
    private readonly checkSinglePurchase: Queue,
    @InjectQueue(QUEUE_NAMES.PACKAGE_RENEW)
    private readonly checkPackageRenew: Queue,
    @InjectQueue(QUEUE_NAMES.BULK_PURCHASE_FROM_CSV)
    private readonly checkBulkPurchaseFromCSV: Queue,
    @InjectQueue(QUEUE_NAMES.TRIAL_USER_ACTIVATION)
    private readonly trialUserActivationProcess: Queue,
    @InjectQueue(QUEUE_NAMES.DEACTIVATE_ACCOUNT)
    private readonly deactivateUserProcess: Queue,
    @InjectQueue(QUEUE_NAMES.REMOVE_INCOMPLETE_USER)
    private readonly removeInCompleteUserProcess: Queue,
    @InjectQueue(QUEUE_NAMES.NEGATIVE_USER_REMINDER)
    private readonly negativeUsersReminderProcess: Queue,
    @InjectQueue(QUEUE_NAMES.NEGATIVE_USER_LIST)
    private readonly negativeUsersListProcess: Queue
  ) { }

  onModuleInit() {
    console.log(
      "onModuleInit",
      this.configService.get<string>("app.app_environment")
    );
    if (
      this.configService.get<string>("app.app_environment") !== "development"
    ) {
      //   To remove the job
      console.log("before remove");
      this.removeAllRepeatableJobs();
      console.log("after remove");

      // To add the job: If you change the schedule time, remember to remove the old job first to avoid duplicates
      this.cronSetupSync();
      return true;
    }
  }

  async cronSetupSync() {

    const time = new Date();
    console.log("======> Setting up repeatable job at", time);

    await this.dailyCallReportCronJob();

    await this.autoRechargeCronJob();

    await this.autoVirtualNumberRenewCronJob();

    await this.sendReminderEmailCronJob();

    await this.weeklyCallReportCronJob();

    await this.monthlyCallReportCronJob();

    await this.weeklyCallProfitReportCornJob();

    await this.monthlyCallProfitReportCornJob();

    await this.cancelSubscriptionCornJob();

    await this.bulkAssignCronJob();

    await this.bulkPurchaseCronJob();

    await this.singlePurchaseCronJob();

    await this.packageRenewCronJob();

    await this.bulkPurchaseFromCSVCronJob();

    await this.trialUserActivationProcessCronJob();

    await this.deactivateUserProcessCronJob();

    await this.removeInCompleteUserProcessCronJob();

    await this.negativeUsersReminderProcessCronJob();

    await this.negativeUsersListProcessCronJob();
  }


  private async weeklyCallProfitReportCornJob() {

    await this.setupCronJob(
      this.checkWeeklyCallProfitReport,
      QUEUE_NAMES.WEEKLY_CALL_PROFIT_REPORT,
      CronExpression.EVERY_WEEK,
      'weekly_call_profit_report_id'
    );

  }

  private async monthlyCallProfitReportCornJob() {

    await this.setupCronJob(
      this.checkMonthlyCallProfitReport,
      QUEUE_NAMES.MONTHLY_CALL_PROFIT_REPORT,
      CronExpression.EVERY_1ST_DAY_OF_MONTH_AT_MIDNIGHT,
      'monthly_call_profit_report_id'
    );

  }

  private async cancelSubscriptionCornJob() {

    await this.setupCronJob(
      this.checkCancelSubscription,
      QUEUE_NAMES.CANCEL_SUBSCRIPTION,
      CronExpression.EVERY_MINUTE,
      'cancel_subscription_id'
    );

  }

  private async monthlyCallReportCronJob() {
    await this.setupCronJob(
      this.checkMonthlyCallReport,
      QUEUE_NAMES.MONTHLY_CALL_REPORT,
      CronExpression.EVERY_1ST_DAY_OF_MONTH_AT_MIDNIGHT,
      'monthly_call_report_id'
    );
  }


  private async weeklyCallReportCronJob() {
    await this.setupCronJob(
      this.checkWeeklyCallReport,
      QUEUE_NAMES.WEEKLY_CALL_REPORT,
      CronExpression.EVERY_WEEK,
      'weekly_call_report_id'
    );
  }


  private async sendReminderEmailCronJob() {
    await this.setupCronJob(
      this.checkSendReminderEmail,
      QUEUE_NAMES.SEND_REMINDER_EMAIL,
      CronExpression.EVERY_DAY_AT_3PM,
      'send_reminder_email_id'
    );
  }


  private async autoVirtualNumberRenewCronJob() {
    await this.setupCronJob(
      this.checkAutoVirtualNumberRenew,
      QUEUE_NAMES.AUTO_VIRTUAL_NUMBER_RENEW,
      CronExpression.EVERY_DAY_AT_3PM,
      'auto_virtual_number_renew_id'
    );
  }


  private async autoRechargeCronJob() {
    await this.setupCronJob(
      this.checkDailyAutoRecharge,
      QUEUE_NAMES.AUTO_RECHARGE,
      CronExpression.EVERY_5_MINUTES,
      'auto_recharge_id'
    );
  }


  private async dailyCallReportCronJob() {
    await this.setupCronJob(
      this.checkDailyCallReport,
      QUEUE_NAMES.DAILY_CALL_REPORT,
      CronExpression.EVERY_10_MINUTES,
      'daily_call_report_id'
    );
  }


  private async bulkAssignCronJob() {
    await this.setupCronJob(
      this.checkBulkAssign,
      QUEUE_NAMES.BULK_ASSIGN,
      CronExpression.EVERY_30_SECONDS,
      'bulk_assign_id'
    );
  }


  private async bulkPurchaseCronJob() {
    await this.setupCronJob(
      this.checkBulkPurchase,
      QUEUE_NAMES.BULK_PURCHASE,
      CronExpression.EVERY_30_SECONDS,
      'bulk_purchase_id'
    );
  }

  private async singlePurchaseCronJob() {
    await this.setupCronJob(
      this.checkSinglePurchase,
      QUEUE_NAMES.SINGLE_PURCHASE,
      CronExpression.EVERY_30_SECONDS,
      'single_purchase_id'
    );
  }

  private async packageRenewCronJob() {
    await this.setupCronJob(
      this.checkPackageRenew,
      QUEUE_NAMES.PACKAGE_RENEW,
      CronExpression.EVERY_5_MINUTES,
      'package_renew_id'
    );
  }

  private async bulkPurchaseFromCSVCronJob() {
    await this.setupCronJob(
      this.checkBulkPurchaseFromCSV,
      QUEUE_NAMES.BULK_PURCHASE_FROM_CSV,
      CronExpression.EVERY_30_SECONDS,
      'bulk_virtual_number_from_csv_id'
    );
  }

  private async trialUserActivationProcessCronJob() {
    await this.setupCronJob(
      this.trialUserActivationProcess,
      QUEUE_NAMES.TRIAL_USER_ACTIVATION,
      CronExpression.EVERY_MINUTE,
      'trial_user_activation_id'
    );
  }

  private async deactivateUserProcessCronJob() {
    await this.setupCronJob(
      this.deactivateUserProcess,
      QUEUE_NAMES.DEACTIVATE_ACCOUNT,
      CronExpression.EVERY_MINUTE,
      'deactivate_user_id'
    );
  }

  private async removeInCompleteUserProcessCronJob() {
    await this.setupCronJob(
      this.removeInCompleteUserProcess,
      QUEUE_NAMES.REMOVE_INCOMPLETE_USER,
      CronExpression.EVERY_MINUTE,
      'remove_incomplete_user_id'
    );
  }

  private async negativeUsersReminderProcessCronJob() {
    await this.setupCronJob(
      this.negativeUsersReminderProcess,
      QUEUE_NAMES.NEGATIVE_USER_REMINDER,
      CronExpression.EVERY_DAY_AT_3PM,
      'negative_users_reminder_id'
    );
  }

  private async negativeUsersListProcessCronJob() {
    await this.setupCronJob(
      this.negativeUsersListProcess,
      QUEUE_NAMES.NEGATIVE_USER_LIST,
      CronExpression.EVERY_MINUTE,
      'negative_users_list_id'
    );
  }
  private async setupCronJob(queue: Queue, queueName: string, pattern: string, jobId: string) {
    this.logger.info(`======> Setting up job: ${queueName} <======`, new Date());

    await queue.add(
      queueName,
      {},
      {
        repeat: { pattern: pattern, jobId },
        removeOnComplete: true,
      }
    );

    const cronJobData = await this.prisma.cronJob.create({
      data: {
        name: queueName,
        jobId,
        status: WebhookStatus.QUEUE,
        createdAt: new Date(),
        updatedAt: new Date(),
        lastProcessedAt: new Date(),
        nextProcessAt: new Date(),
        message: '',
        pattern: pattern
      }
    });

    console.log(`${queueName} cron job created`, cronJobData);
  }


  private async removeRepeatableJobsForQueue(queue: Queue, queueName: string) {
    const jobs = await queue.getRepeatableJobs();
    for (const job of jobs) {
      if (job.name === queueName) {
        await queue.removeRepeatable(
          job.name,
          {
            pattern: job.pattern,
            jobId: job.id
          }
        );
        this.logger.info(`Removed stale repeatable job ${queueName} with pattern ${job.pattern}`);
      }
    }
  }


  async removeAllRepeatableJobs() {
    console.log("removeAllRepeatableJobs");
    await this.prisma.cronJob.deleteMany({
      where: {
        id: {
          gt: 0
        }
      }
    });

    await this.removeRepeatableJobsForQueue(this.checkDailyCallReport, QUEUE_NAMES.DAILY_CALL_REPORT);
    await this.removeRepeatableJobsForQueue(this.checkDailyAutoRecharge, QUEUE_NAMES.AUTO_RECHARGE);
    await this.removeRepeatableJobsForQueue(this.checkAutoVirtualNumberRenew, QUEUE_NAMES.AUTO_VIRTUAL_NUMBER_RENEW);
    await this.removeRepeatableJobsForQueue(this.checkSendReminderEmail, QUEUE_NAMES.SEND_REMINDER_EMAIL);
    await this.removeRepeatableJobsForQueue(this.checkWeeklyCallReport, QUEUE_NAMES.WEEKLY_CALL_REPORT);
    await this.removeRepeatableJobsForQueue(this.checkMonthlyCallReport, QUEUE_NAMES.MONTHLY_CALL_REPORT);
    await this.removeRepeatableJobsForQueue(this.checkWeeklyCallProfitReport, QUEUE_NAMES.WEEKLY_CALL_PROFIT_REPORT);
    await this.removeRepeatableJobsForQueue(this.checkMonthlyCallProfitReport, QUEUE_NAMES.MONTHLY_CALL_PROFIT_REPORT);
    await this.removeRepeatableJobsForQueue(this.checkCancelSubscription, QUEUE_NAMES.CANCEL_SUBSCRIPTION);
    await this.removeRepeatableJobsForQueue(this.checkBulkAssign, QUEUE_NAMES.BULK_ASSIGN);
    await this.removeRepeatableJobsForQueue(this.checkBulkPurchase, QUEUE_NAMES.BULK_PURCHASE);
    await this.removeRepeatableJobsForQueue(this.checkSinglePurchase, QUEUE_NAMES.SINGLE_PURCHASE);
    await this.removeRepeatableJobsForQueue(this.checkPackageRenew, QUEUE_NAMES.PACKAGE_RENEW);
    await this.removeRepeatableJobsForQueue(this.checkBulkPurchaseFromCSV, QUEUE_NAMES.BULK_PURCHASE_FROM_CSV);
    await this.removeRepeatableJobsForQueue(this.trialUserActivationProcess, QUEUE_NAMES.TRIAL_USER_ACTIVATION);
    await this.removeRepeatableJobsForQueue(this.deactivateUserProcess, QUEUE_NAMES.DEACTIVATE_ACCOUNT);
    await this.removeRepeatableJobsForQueue(this.removeInCompleteUserProcess, QUEUE_NAMES.REMOVE_INCOMPLETE_USER);
    await this.removeRepeatableJobsForQueue(this.negativeUsersReminderProcess, QUEUE_NAMES.NEGATIVE_USER_REMINDER);
    await this.removeRepeatableJobsForQueue(this.negativeUsersListProcess, QUEUE_NAMES.NEGATIVE_USER_LIST);
  }

}
