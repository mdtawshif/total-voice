import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from 'bullmq';
import { Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "nestjs-prisma";
import { CronJob, WebhookStatus } from "@prisma/client";
import { NumbersOrderService } from "src/modules/numbers/numbers-order.service";

@Processor(QUEUE_NAMES.SINGLE_PURCHASE, {
    concurrency: 1,
    maxStalledCount: 0
})
@Injectable()
export class SingleNumberPurchaseProcess extends WorkerHost {
    constructor(
        private readonly numbersOrderService: NumbersOrderService,
        private readonly configService: ConfigService,
        private readonly prisma: PrismaService,
        @InjectPinoLogger(SingleNumberPurchaseProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }

    async process(job: Job) {

        let singlePurchaseCronJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_SINGLE_PURCHASE_PROCESS') !== 'false';

            console.log('ENABLE_SINGLE_PURCHASE_PROCESS', isEnabled);

            if (!isEnabled) {
                console.log("Single purchase job is disabled via env. Skipping...");
                return;
            }

            singlePurchaseCronJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'single_purchase_id'
                }
            });

            if (!singlePurchaseCronJobData) {
                console.log('No cron job record found for single purchase. Proceeding.');
                return;
            } else if (!singlePurchaseCronJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (singlePurchaseCronJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            console.log("Single purchase Processor started", { jobId: job.id, data: job.data });
            console.log("Start Single purchase report ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: singlePurchaseCronJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });

            await this.numbersOrderService.processNumberSignlePurchaseReqeustLogs();

            console.log("Single purchase processing completed");


        } catch (error) {
            console.log("Error processing Single purchase report ===>", error);
            throw error;
        } finally {

            if (singlePurchaseCronJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: singlePurchaseCronJobData.id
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
