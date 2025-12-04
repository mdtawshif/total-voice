import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CronJob, WebhookStatus } from "@prisma/client";
import { Job } from "bullmq";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { PrismaService } from "nestjs-prisma";
import { NotificationService } from "src/modules/notification/notification.service";
import { UserDto } from "src/modules/user/dto/user.dto";

@Processor(QUEUE_NAMES.MONTHLY_CALL_REPORT, {
  // concurrency: 10,
  maxStalledCount: 0
})
@Injectable()
export class MonthlyCallReportProcess extends WorkerHost {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @InjectPinoLogger(MonthlyCallReportProcess.name)
    private readonly logger: PinoLogger
  ) {
    super();
  }

  async process(job: Job) {

    let monthlyCallReportCornJobData: CronJob = null;

    try {

      const isEnabled = this.configService.get<string>('ENABLE_MONTHLY_CALL_REPORT') !== 'false';

      console.log('isEnabled', isEnabled);

      if (!isEnabled) {
        this.logger.warn("Monthly Call Report job is disabled via env. Skipping...");
        return;
      }

      monthlyCallReportCornJobData = await this.prisma.cronJob.findFirst({
        where: {
          jobId: 'monthly_call_report_id'
        }
      });

      if (!monthlyCallReportCornJobData) {
        console.log('No cron job record found for monthly call report. Proceeding.');
        return;
      } else if (!monthlyCallReportCornJobData.status) {
        console.log('Cron job status is null. Proceeding.');
        return;
      } else if (monthlyCallReportCornJobData.status === WebhookStatus.PROCESSING) {
        console.log('A process already running, so skip.');
        return;
      }

      this.logger.info("Processor started", { jobId: job.id, data: job.data });
      console.log("Start processing Monthly Call Report ===>", new Date());

      await this.prisma.cronJob.update({
        where: {
          id: monthlyCallReportCornJobData.id
        },
        data: {
          status: WebhookStatus.PROCESSING
        }
      });


      const usersWithSetting = await this.prisma.userSetting.findMany({
        where: {
          settingKey: "CALL_REPORT_MONTHLY",
          settingValue: "true",
          status: "ACTIVE",
        },
        select: {
          user: {
            select: {
              id: true,
              email: true,
              teamId: true,
              parentId: true,
              roleId: true,
              role: {
                select: {
                  name: true,
                },
              },
            },
          },
        },
      });

      for (const entry of usersWithSetting) {
        const user = entry.user;

        if (!user?.role?.name) continue;

        const userPackage = await this.prisma.userPackage.findFirst({
          where: {
            userId: user.id,
            status: 'ACTIVE',
          },
          select: {
            status: true,
          }
        });

        const userDto: UserDto = {
          id: Number(user.id),
          email: user.email,
          teamId: Number(user.teamId),
          parentId: Number(user.parentId),
          roleId: Number(user.roleId),
          roleName: user.role.name,
          currentCreditAmount: 0,
          packageStatus: userPackage.status,
          isEmailVerified: "YES"
        };

        await this.notificationService.getCallMonthlyReport(userDto);
      }

      this.logger.info("Weekly call report processed successfully.");

    } catch (error) {
      console.log("Error processing weekly call report ===>", error);
      this.logger.error("Weekly call report failed", error);
      throw error;
    } finally {

      if (monthlyCallReportCornJobData) {
        await this.prisma.cronJob.update({
          where: {
            id: monthlyCallReportCornJobData.id
          },
          data: {
            status: WebhookStatus.QUEUE,
            lastProcessedAt: new Date(),
            updatedAt: new Date()
          }
        });
      }

    }

  }
}
