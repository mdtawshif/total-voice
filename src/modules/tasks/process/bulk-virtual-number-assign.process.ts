import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from 'bullmq';
import { Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "nestjs-prisma";
import { CronJob, WebhookStatus } from "@prisma/client";
import { NumbersService } from "src/modules/numbers/numbers.service";

@Processor(QUEUE_NAMES.BULK_ASSIGN, {
    concurrency: 1,
    maxStalledCount: 0
})
@Injectable()
export class BulkAssignProcess extends WorkerHost {
    constructor(
        private readonly numbersService: NumbersService,
        private readonly configService: ConfigService,
        private readonly prisma: PrismaService,
        @InjectPinoLogger(BulkAssignProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }

    async process(job: Job) {

        let bulkAssignCronJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_BULK_ASSIGN_PROCESS') !== 'false';

            console.log('isEnabled', isEnabled);

            if (!isEnabled) {
                console.log("Bulk assign job is disabled via env. Skipping...");
                return;
            }

            bulkAssignCronJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'bulk_assign_id'
                }
            });

            if (!bulkAssignCronJobData) {
                console.log('No cron job record found for bulk assign. Proceeding.');
                return;
            } else if (!bulkAssignCronJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (bulkAssignCronJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            console.log("Bulk assign Processor started", { jobId: job.id, data: job.data });
            console.log("Start processing bulk assign ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: bulkAssignCronJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });

            await this.numbersService.processBulkVNAssignmentRequests();
            console.log("Bulk assign processing completed");


        } catch (error) {
            console.log("Error processing bulk assign report ===>", error);
            throw error;
        } finally {

            if (bulkAssignCronJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: bulkAssignCronJobData.id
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
