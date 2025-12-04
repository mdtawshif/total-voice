import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from 'bullmq';
import { Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { PaymentService } from "src/modules/payment/payment.service";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "nestjs-prisma";
import { CronJob, WebhookStatus } from "@prisma/client";
import { UserService } from "src/modules/user/user.service";

@Processor(QUEUE_NAMES.DEACTIVATE_ACCOUNT, {
    // concurrency: 10,
    maxStalledCount: 0
})
@Injectable()
export class DeactivateUserProcess extends WorkerHost {
    constructor(
        private readonly userService: UserService,
        private readonly configService: ConfigService,
        private readonly prisma: PrismaService,
        @InjectPinoLogger(DeactivateUserProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }

    async process(job: Job) {

        let deactivateUserCornJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_DEACTIVATE_USER_PROCESS') !== 'false';

            console.log('isEnabled', isEnabled);

            if (!isEnabled) {
                this.logger.warn("Deactivate user process job is disabled via env. Skipping...");
                return;
            }

            deactivateUserCornJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'deactivate_user_id'
                }
            });

            if (!deactivateUserCornJobData) {
                console.log('No cron job record found for deactivate user. Proceeding.');
                return;
            } else if (!deactivateUserCornJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (deactivateUserCornJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            this.logger.info("Deactivate user Processor started", { jobId: job.id, data: job.data });
            console.log("Start deactivate user report ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: deactivateUserCornJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });


            await this.userService.processDeactivateUsers();
            this.logger.info("Deactivate user processing completed");

        } catch (error) {
            console.log("Error processing deactivate user ===>", error);
            throw error;
        } finally {

            if (deactivateUserCornJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: deactivateUserCornJobData.id
                    },
                    data: {
                        status: WebhookStatus.QUEUE,
                        lastProcessedAt: new Date(),
                        updatedAt: new Date()
                    }
                });
            } else {
                // Optionally log or ignore if no cron job record
                console.log('No cron job record found in finally block. Skipping update.');
            }
        }

    }

}
