import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { CronJob, WebhookStatus } from "@prisma/client";
import { Job } from "bullmq";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { PrismaService } from "nestjs-prisma";
import { NumbersService } from "src/modules/numbers/numbers.service";


@Processor(QUEUE_NAMES.AUTO_VIRTUAL_NUMBER_RENEW, {
    maxStalledCount: 0
})
@Injectable()
export class VirtualNumberRenewProcess extends WorkerHost {
    constructor(
        private readonly numbersService: NumbersService,
        private readonly prisma: PrismaService,
        private readonly configService: ConfigService,
        @InjectPinoLogger(VirtualNumberRenewProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }
    async process(job: Job) {

        let virtualNumberRenewCornJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_VIRTUAL_NUMBER_RENEW') !== 'false';

            console.log('isEnabled', isEnabled);

            if (!isEnabled) {
                this.logger.warn("Virtual number renew job is disabled via env. Skipping...");
                return;
            }

            virtualNumberRenewCornJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'auto_virtual_number_renew_id'
                }
            });

            if (!virtualNumberRenewCornJobData) {
                console.log('No cron job record found for virtual number auto renew. Proceeding.');
                return;
            } else if (!virtualNumberRenewCornJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (virtualNumberRenewCornJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            this.logger.info("Processor started", { jobId: job.id, data: job.data });
            console.log("Start processing Auto virtual number renew ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: virtualNumberRenewCornJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });


            await this.numbersService.virtualNumberAutoRenew();

            this.logger.info("Auto virtual number renew completed");
            
        } catch (error) {
            console.log("Error processingAuto virtual number renew===>", error);
            throw error;
        } finally {

            if (virtualNumberRenewCornJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: virtualNumberRenewCornJobData.id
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
