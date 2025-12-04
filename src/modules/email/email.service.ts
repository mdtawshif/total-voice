import { Injectable, Logger, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PostmarkProvider } from './postmart.provider';
import { PrismaService } from 'nestjs-prisma';
import { SendLogsStatus, SendLogsType, YesNo } from '@prisma/client';
import { Models } from 'postmark';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly postmarkProvider: PostmarkProvider;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    this.postmarkProvider = new PostmarkProvider(this.configService);
  }

  public async sendEmailWithOutVerification({
    to,
    subject,
    body,
    user_id,
    team_id,
    attachments,
  }: {
    to: string;
    subject: string;
    body: string;
    user_id: bigint;
    team_id: bigint;
    attachments?: Models.Attachment[];
  }): Promise<boolean> {

    const systemEmail = this.configService.get<string>('SYSTEM_EMAIL');
    const apiKey = this.configService.get<string>('POSTMARK_API_KEY');

    if (!systemEmail || !apiKey) {
      this.logger.error('Missing system email or Postmark API key.');
      return false;
    }

    if (!to || !subject || !body || !user_id || !team_id) {
      this.logger.error('Missing required email parameters.');
      return false;
    }

    // Step 1: Log email as NEW
    const log = await this.prisma.sendLogs.create({
      data: {
        to,
        from: systemEmail,
        subject,
        body,
        userId: user_id,
        teamId: team_id,
        type: SendLogsType.EMAIL,
        provider_name: 'POSTMARK',
        status: SendLogsStatus.NEW,
      },
    });

    try {
      const isSent = await this.postmarkProvider.sendMail({
        to,
        subject,
        body,
        attachments,
        auth: {
          api_key: apiKey,
          sender_address: systemEmail,
        },
        from: '', // Optional: use systemEmail if required
      });

      // Step 2: Update log status based on result
      await this.prisma.sendLogs.update({
        where: { id: log.id },
        data: {
          status: isSent ? SendLogsStatus.COMPLETED : SendLogsStatus.FAILED,
          sent_at: isSent ? new Date() : undefined,
          error_message: isSent ? null : 'Postmark returned unsuccessful status',
        },
      });

      return isSent;

    } catch (error) {
      this.logger.error('Email send failed', error);

      if (log?.id) {
        try {
          await this.prisma.sendLogs.update({
            where: { id: log.id },
            data: {
              status: SendLogsStatus.FAILED,
              error_message: error?.message || 'Unknown error',
            },
          });
        } catch (logError) {
          this.logger.error('Failed to update sendLogs after email failure:', logError);
        }
      } else {
        this.logger.warn('Log ID not available. Failed to record email failure.');
      }

      return false;
    }
  }

  public async sendEmail({
    to,
    subject,
    body,
    user_id,
    team_id,
    attachments,
  }: {
    to: string;
    subject: string;
    body: string;
    user_id: bigint;
    team_id: bigint;
    attachments?: Models.Attachment[];
  }): Promise<boolean> {

    const systemEmail = this.configService.get<string>('SYSTEM_EMAIL');
    const apiKey = this.configService.get<string>('POSTMARK_API_KEY');
    const shouldCheckUserEmailVerification = this.configService.get<string>('SHOULD_CHECK_USER_EMAIL_VERIFICATION') === 'true';


    if (!systemEmail || !apiKey) {
      this.logger.error('Missing system email or Postmark API key.');
      return false;
    }

    if (!to || !subject || !body || !user_id || !team_id) {
      this.logger.error('Missing required email parameters.');
      return false;
    }

    console.log('shouldCheckUserEmailVerification', shouldCheckUserEmailVerification);

    if (shouldCheckUserEmailVerification) {
      const user = await this.prisma.user.findUnique({
        where: { id: user_id },
        select: { isEmailVerified: true },
      });

      if (!user || user.isEmailVerified === YesNo.NO) {
        this.logger.warn(`User ${user_id} email not verified. Skipping email.`);
        return false;
      }
    }

    // Step 1: Log email as NEW
    const log = await this.prisma.sendLogs.create({
      data: {
        to,
        from: systemEmail,
        subject,
        body,
        userId: user_id,
        teamId: team_id,
        type: SendLogsType.EMAIL,
        provider_name: 'POSTMARK',
        status: SendLogsStatus.NEW,
      },
    });

    try {
      const isSent = await this.postmarkProvider.sendMail({
        to,
        subject,
        body,
        attachments,
        auth: {
          api_key: apiKey,
          sender_address: systemEmail,
        },
        from: '', // Optional: use systemEmail if required
      });

      // Step 2: Update log status based on result
      await this.prisma.sendLogs.update({
        where: { id: log.id },
        data: {
          status: isSent ? SendLogsStatus.COMPLETED : SendLogsStatus.FAILED,
          sent_at: isSent ? new Date() : undefined,
          error_message: isSent ? null : 'Postmark returned unsuccessful status',
        },
      });

      return isSent;

    } catch (error) {
      this.logger.error('Email send failed', error);

      if (log?.id) {
        try {
          await this.prisma.sendLogs.update({
            where: { id: log.id },
            data: {
              status: SendLogsStatus.FAILED,
              error_message: error?.message || 'Unknown error',
            },
          });
        } catch (logError) {
          this.logger.error('Failed to update sendLogs after email failure:', logError);
        }
      } else {
        this.logger.warn('Log ID not available. Failed to record email failure.');
      }

      return false;
    }
  }

}
