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

@Processor(QUEUE_NAMES.BULK_PURCHASE_FROM_CSV, {
    concurrency: 1,
    maxStalledCount: 0
})
@Injectable()
export class BulkVirtualNumberPurchaseFromCsvProcess extends WorkerHost {
    constructor(
        private readonly numbersOrderService: NumbersOrderService,
        private readonly configService: ConfigService,
        private readonly prisma: PrismaService,
        @InjectPinoLogger(BulkVirtualNumberPurchaseFromCsvProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }

    async process(job: Job) {

        let bulkVirtualNumberPurchaseFromCsvCronJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_BULK_PURCHASE_FROM_CSV_PROCESS') !== 'false';

            console.log('isEnabled', isEnabled);

            if (!isEnabled) {
                console.log("Bulk purchase from csv job is disabled via env. Skipping...");
                return;
            }

            bulkVirtualNumberPurchaseFromCsvCronJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'bulk_virtual_number_from_csv_id'
                }
            });

            if (!bulkVirtualNumberPurchaseFromCsvCronJobData) {
                console.log('No cron job record found for bulk purchase from csv. Proceeding.');
                return;
            } else if (!bulkVirtualNumberPurchaseFromCsvCronJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (bulkVirtualNumberPurchaseFromCsvCronJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            this.logger.info("Bulk purchase from csv Processor started", { jobId: job.id, data: job.data });
            this.logger.info("Start bulk purchase from csv ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: bulkVirtualNumberPurchaseFromCsvCronJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });

            await this.numbersOrderService.extractQueuedBulkPurchaseFiles();
            
            console.log("Bulk purchase from csv processing completed");


        } catch (error) {
            console.log("Error processing bulk purchase from csv ===>", error);
            throw error;
        } finally {

            if (bulkVirtualNumberPurchaseFromCsvCronJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: bulkVirtualNumberPurchaseFromCsvCronJobData.id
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
