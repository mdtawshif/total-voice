import { QUEUE_NAMES } from "@/common/constants/queues.constants";
import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Job } from 'bullmq';
import { Inject, Injectable } from "@nestjs/common";
import { InjectPinoLogger, PinoLogger } from "nestjs-pino";
import { PrismaService } from "nestjs-prisma";
import { NumbersService } from "src/modules/numbers/numbers.service";
import { ConfigService } from "@nestjs/config";
import { CronJob, WebhookStatus } from "@prisma/client";


@Processor(QUEUE_NAMES.DAILY_CALL_REPORT, {
    maxStalledCount: 0
})
@Injectable()
export class DailyCallReportProcess extends WorkerHost {
    constructor(
        private readonly prisma: PrismaService,
        private readonly numbersService: NumbersService,
        private readonly configService: ConfigService,
        @InjectPinoLogger(DailyCallReportProcess.name)
        private readonly logger: PinoLogger
    ) {
        super();
    }
    async process(job: Job) {

        let dailyCallReportCornJobData: CronJob = null;

        try {

            const isEnabled = this.configService.get<string>('ENABLE_DAILY_CALL_REPORT') !== 'false';

            console.log('isEnabled', isEnabled);

            if (!isEnabled) {
                this.logger.warn("Daily Call Report job is disabled via env. Skipping...");
                return;
            }

            dailyCallReportCornJobData = await this.prisma.cronJob.findFirst({
                where: {
                    jobId: 'daily_call_report_id'
                }
            });

            if (!dailyCallReportCornJobData) {
                console.log('No cron job record found for daily call report. Proceeding.');
                return;
            } else if (!dailyCallReportCornJobData.status) {
                console.log('Cron job status is null. Proceeding.');
                return;
            } else if (dailyCallReportCornJobData.status === WebhookStatus.PROCESSING) {
                console.log('A process already running, so skip.');
                return;
            }

            this.logger.info("Processor started", { jobId: job.id, data: job.data });

            console.log("Start processing daily call report ===>", new Date());

            await this.prisma.cronJob.update({
                where: {
                    id: dailyCallReportCornJobData.id
                },
                data: {
                    status: WebhookStatus.PROCESSING
                }
            });

            await this.numbersService.fetchCallRecord();

            await job.updateProgress(50);

            await this.numbersService.processCallLogRecords();

            await job.updateProgress(100);

            this.logger.info("Daily call report processing completed");

        } catch (error) {
            this.logger.error("Error processing daily call report", { error });
            throw error;
        } finally {

            if (dailyCallReportCornJobData) {
                await this.prisma.cronJob.update({
                    where: {
                        id: dailyCallReportCornJobData.id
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
