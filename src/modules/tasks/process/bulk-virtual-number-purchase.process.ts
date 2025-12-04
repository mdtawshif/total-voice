import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from 'bullmq';
import { Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { ConfigService } from "@nestjs/config";
import { AutoRechargeService } from "src/modules/payment/autorecharge.service";
import { PrismaService } from "nestjs-prisma";
import { CronJob, WebhookStatus } from "@prisma/client";
import { NumbersOrderService } from "src/modules/numbers/numbers-order.service";

@Processor(QUEUE_NAMES.BULK_PURCHASE, {
    concurrency: 1,
    maxStalledCount: 0
})
@Injectable()
export class BulkPurchaseProcess extends WorkerHost {
    constructor(
        private readonly numbersOrderService: NumbersOrderService,
        private readonly configService: ConfigService,
        private readonly prisma: PrismaService,
        @InjectPinoLogger(BulkPurchaseProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }

    async process(job: Job) {

        let bulkPurchaseCronJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_BULK_PURCHASE_PROCESS') !== 'false';

            console.log('isEnabled', isEnabled);

            if (!isEnabled) {
                console.log("Bulk purchase job is disabled via env. Skipping...");
                return;
            }

            bulkPurchaseCronJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'bulk_purchase_id'
                }
            });

            if (!bulkPurchaseCronJobData) {
                console.log('No cron job record found for bulk purchase. Proceeding.');
                return;
            } else if (!bulkPurchaseCronJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (bulkPurchaseCronJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            console.log("Bulk purchase Processor started", { jobId: job.id, data: job.data });
            console.log("Start Bulk purchase report ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: bulkPurchaseCronJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });

            await this.numbersOrderService.processBulkVirtualNumberPurchaseRequests();

            console.log("Bulk purchase processing completed");


        } catch (error) {
            console.log("Error processing Bulk purchase report ===>", error);
            throw error;
        } finally {

            if (bulkPurchaseCronJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: bulkPurchaseCronJobData.id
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
