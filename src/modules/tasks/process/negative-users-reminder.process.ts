import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from 'bullmq';
import { Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { ConfigService } from "@nestjs/config";
import { AutoRechargeService } from "src/modules/payment/autorecharge.service";
import { PrismaService } from "nestjs-prisma";
import { CronJob, WebhookStatus } from "@prisma/client";
import { UserService } from "src/modules/user/user.service";

@Processor(QUEUE_NAMES.NEGATIVE_USER_REMINDER, {
    maxStalledCount: 0
})
@Injectable()
export class NegativeUsersReminderProcess extends WorkerHost {
    constructor(
        private readonly userService: UserService,
        private readonly configService: ConfigService,
        private readonly prisma: PrismaService,
        @InjectPinoLogger(NegativeUsersReminderProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }

    async process(job: Job) {

        let negativeUsersCronJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_NEGATIVE_USER_REMINDER_PROCESS') !== 'false';

            console.log('ENABLE_NEGATIVE_USER_REMINDER_PROCESS isEnabled', isEnabled);

            if (!isEnabled) {
                console.log("Negative users reminder job is disabled via env. Skipping...");
                return;
            }

            negativeUsersCronJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'negative_users_reminder_id'
                }
            });

            if (!negativeUsersCronJobData) {
                console.log('No cron job record found for negative users reminder. Proceeding.');
                return;
            } else if (!negativeUsersCronJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (negativeUsersCronJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            console.log("Negative Users Reminder Processor started", { jobId: job.id, data: job.data });
            console.log("Start processing negative users reminder ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: negativeUsersCronJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });
            await this.userService.notifyNegativeUsers();
            await this.userService.userInactiveProcessDueToNegativeCredit();
            await this.userService.userDeleteProcessDueToNegativeCredit();
            console.log("Negative Users Reminder processing completed");


        } catch (error) {
            console.log("Error processing negative users reminder ===>", error);
            throw error;
        } finally {

            if (negativeUsersCronJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: negativeUsersCronJobData.id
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
