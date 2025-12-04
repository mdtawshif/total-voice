import { Injectable } from '@nestjs/common';
import { PrismaService } from 'nestjs-prisma';
import { SettingItemDto, UpdateUserSettingsDto } from './dto/create-notification.dto';
import { UserDto } from '../user/dto/user.dto';
import { EmailService } from '../email/email.service';
import { renderToBuffer } from '@react-pdf/renderer';
import { generateProfitReportHtml } from './template/monthly-profit-report-pdf';
import * as puppeteer from 'puppeteer'; // install with: npm i puppeteer
import path from 'path';
import * as fs from 'fs';
import { generateMonthlyCallReportHtml } from './template/monthly-call-report-pdf';
import { generateWeeklyCallReportHtml } from './template/weekly-call-report-pdf';
import { generateWeeklyProfitReportHtml } from './template/weekly-profit-report-pdf';

@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService
  ) { }

  async createOrUpdateUserSettings(
    user: UserDto,
    dto: SettingItemDto[],
  ) {
    const updatedSettings = [];

    for (const { settingKey, settingValue } of dto) {
      const existingSetting = await this.prisma.userSetting.findFirst({
        where: {
          userId: user.id,
          teamId: user.teamId,
          settingKey,
        },
      });

      if (existingSetting) {
        const updated = await this.prisma.userSetting.update({
          where: { id: existingSetting.id }, // use primary key
          data: {
            settingValue,
            status: 'ACTIVE',
          },
        });
        updatedSettings.push(updated);
      } else {
        // Create new setting
        const created = await this.prisma.userSetting.create({
          data: {
            userId: user.id,
            teamId: user.teamId,
            settingKey,
            settingValue,
            status: 'ACTIVE',
          },
        });
        updatedSettings.push(created);
      }
    }

    return updatedSettings;
  }

  async getUserSettings(user: UserDto) {
    const settings = await this.prisma.userSetting.findMany({
      where: {
        userId: user.id,
        teamId: user.teamId,
      },
    });
    return settings;
  }

  // i want to fetch those are active/true then fetch the data from userPackage and virtualNumber which will be expired in 3 days or nextBillingAt will be meet in 3 days
  async getAndSendNotificationPaymentRenewal(user: UserDto) {
    // Current date and time in UTC (adjusted for +06:00)
    const now = new Date();
    const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

    // Format dates for SQL (YYYY-MM-DD HH:MM:SS)
    const formattedNow = now.toISOString().slice(0, 19).replace('T', ' ');
    const formattedThreeDaysFromNow = threeDaysFromNow.toISOString().slice(0, 19).replace('T', ' ');

    // Log input for debugging
    console.log('Fetching for user:', {
      userId: user.id,
      teamId: user.teamId,
      now: formattedNow,
      threeDaysFromNow: formattedThreeDaysFromNow,
    });

    // Fetch user settings to check notification preferences
    const userSettings = await this.prisma.userSetting.findMany({
      where: {
        userId: user.id,
        teamId: user.teamId,
        status: 'ACTIVE',
        settingKey: 'PAYMENT_RENEWAL',
        settingValue: 'true',
      },
    });

    // If no notification-enabled setting is found, skip processing
    if (!userSettings.length) {
      console.log('Notifications disabled for user:', user.id);
      return {
        status: 200,
        message: 'Notifications disabled or no relevant settings found',
        data: [],
      };
    }

    // Build where clauses for virtual numbers
    const vnWhereClauses = [
      `vn.user_id = ?`,
      `vn.team_id = ?`,
      `vn.status = 'ACTIVE'`,
      `vn.next_billing_at >= ?`,
      `vn.next_billing_at <= ?`,
    ];
    const params = [user.id, user.teamId, formattedNow, formattedThreeDaysFromNow];

    // Count query for virtual numbers
    const virtualNumberCountQuery = `
        SELECT COUNT(*) AS total
        FROM virtual_numbers vn
        WHERE ${vnWhereClauses.join(' AND ')}
    `;

    // Main query for virtual numbers
    const virtualNumberDataQuery = `
        SELECT
            vn.id,
            vn.virtual_number,
            vn.campaign_name,
            vn.next_billing_at,
            vn.status,
            vn.user_id,
            vn.team_id
        FROM virtual_numbers vn
        WHERE ${vnWhereClauses.join(' AND ')}
        ORDER BY vn.next_billing_at ASC
    `;

    // Build where clauses for user packages
    const upWhereClauses = [
      `up.user_id = ?`,
      `up.team_id = ?`,
      `up.status = 'ACTIVE'`,
      `up.next_billing_date >= ?`,
      `up.next_billing_date <= ?`,
    ];

    // Count query for user packages
    const userPackageCountQuery = `
        SELECT COUNT(*) AS total
        FROM user_packages up
        WHERE ${upWhereClauses.join(' AND ')}
    `;

    // Main query for user packages
    const userPackageDataQuery = `
        SELECT
            up.id,
            up.next_billing_date,
            bp.name AS package_name
        FROM user_packages up
        LEFT JOIN billing_packages bp ON up.package_id = bp.id
        WHERE ${upWhereClauses.join(' AND ')}
        ORDER BY up.next_billing_date ASC
    `;

    // Log queries for debugging
    console.log('Virtual Number Query:', virtualNumberDataQuery, 'Params:', params);
    console.log('User Package Query:', userPackageDataQuery, 'Params:', params);

    // Execute queries
    try {
      const [
        virtualNumberResults,
        virtualNumberCountResult,
        userPackageResults,
        userPackageCountResult,
      ] = await Promise.all([
        this.prisma.$queryRawUnsafe(virtualNumberDataQuery, ...params),
        this.prisma.$queryRawUnsafe(virtualNumberCountQuery, ...params),
        this.prisma.$queryRawUnsafe(userPackageDataQuery, ...params),
        this.prisma.$queryRawUnsafe(userPackageCountQuery, ...params),
      ]);

      const virtualNumberTotal = Number(virtualNumberCountResult[0]?.total ?? 0);
      const userPackageTotal = Number(userPackageCountResult[0]?.total ?? 0);

      // Transform results
      const transformedVirtualNumbers = (virtualNumberResults as any).map((vn: any) => ({
        id: Number(vn.id),
        virtualNumber: vn.virtual_number,
        campaignName: vn.campaign_name,
        nextBillingAt: new Date(vn.next_billing_at),
        status: vn.status,
        userId: Number(vn.user_id),
        teamId: Number(vn.team_id) || null,
      }));

      const transformedUserPackages = (userPackageResults as any).map((pkg: any) => ({
        id: Number(pkg.id),
        packageName: pkg.package_name || 'Unknown',
        nextBillingDate: new Date(pkg.next_billing_date),
      }));

      // Log fetched data
      console.log('Virtual Numbers:', transformedVirtualNumbers);
      console.log('User Packages:', transformedUserPackages);

      // Combine data for notification
      const notificationData = {
        virtualNumbers: transformedVirtualNumbers,
        userPackages: transformedUserPackages,
      };

      return {
        status: 200,
        message: 'Notification data fetched successfully',
        data: notificationData,
        totals: {
          virtualNumbers: virtualNumberTotal,
          userPackages: userPackageTotal,
        },
      };
    } catch (error) {
      console.error('Error executing queries:', error);
      throw new Error('Failed to fetch notification data');
    }
  }

  async getCallWeeklyReport(user: UserDto) {
    const role = user.roleName;

    // 📅 Step 1: Calculate weekly range (last full week)
    const now = new Date();
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000);
    weekEnd.setHours(23, 59, 59, 999);

    const fromDate = weekStart.toISOString().slice(0, 19).replace("T", " ");
    const toDate = weekEnd.toISOString().slice(0, 19).replace("T", " ");

    if (role !== "Administrator") {
      throw new Error(`Role ${role} not supported for report summary`);
    }

    // 🔍 Summary Query for Administrator
    const summaryQuery = `
    SELECT
      (SELECT SUM(total_calls) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_calls,
      SUM(cl.call_duration_sec) AS total_seconds,
      (SELECT SUM(total_revenue) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_revenue,
      (SELECT SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_cost,
      (SELECT SUM(total_revenue) - SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_profit
    FROM call_logs cl
    WHERE cl.virtual_number_id IN (
      SELECT id FROM virtual_numbers WHERE user_id = ?
    )
    AND DATE(cl.call_start) BETWEEN ? AND ?
  `;

    const summaryParams = [
      user.id, fromDate, toDate, // total_calls
      user.id, fromDate, toDate, // total_revenue
      user.id, fromDate, toDate, // total_cost
      user.id, fromDate, toDate, // total_profit
      user.id, fromDate, toDate  // main call_logs filter
    ];

    const detailsWhere = {
      virtualNumber: {
        userId: BigInt(user.id),
      },
      callStart: {
        gte: new Date(fromDate),
        lte: new Date(toDate),
      },
    };

    // Run query
    const summaryResult = await this.prisma.$queryRawUnsafe(summaryQuery, ...summaryParams);
    const row = summaryResult[0] || {};
    const totalSeconds = Number(row.total_seconds || 0);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    // Call log details
    const rawDetails = await this.prisma.callLog.findMany({
      where: detailsWhere,
      orderBy: { callStart: 'desc' },
      select: {
        callDurationSec: true,
        callerSource: true,
        callDestination: true,
        forwardNumber: true,
        callDate: true
      }
    });
    const details = rawDetails.map(item => ({
      callDurationSec: item.callDurationSec,
      callerSource: item.callerSource,
      virtualNumber: item.callDestination, // renamed
      forwardNumber: item.forwardNumber,
      callDate: item.callDate,
    }));

    const summary = {
      totalCalls: Number(row.total_calls || 0),
      talkTime: `${hours}h ${minutes}m`,
    };

    // ✅ Generate HTML content
    const pdf = await generateWeeklyCallReportHtml(summary, details, {
      start: weekStart,
      end: weekEnd,
    });

    // 2. Save as .html file
    const pdfPath = path.join(process.cwd(), 'temp', `Invoice-List-${Date.now()}.pdf`);
    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    fs.writeFileSync(pdfPath, pdf);

    // 3. Convert HTML to PDF
    // const pdfBuffer = await html_to_pdf.generatePdf({ content: html }, { format: 'A4' });

    const pdfBuffer = await this.convertHtmlToPdfBuffer(pdf);
    console.log('PDF buffer size:', pdfBuffer?.length);
    // 4. Convert to base64
    // const base64HTML = Buffer.from(html).toString('base64');
    // const base64HTML = pdfBuffer.toString('base64');
    const base64PDF = Buffer.from(pdfBuffer).toString('base64');

    if (!base64PDF || !/^[A-Za-z0-9+/=]+$/.test(base64PDF)) {
      console.error('Invalid base64 PDF output');
      throw new Error('Base64 PDF content is not valid');
    }

    await this.emailService.sendEmail({
      to: user.email,
      subject: "📊 Your Weekly Call Report",
      body: `Hi, please find attached your call report for ${weekStart.toLocaleString('default', { month: 'long' })}.`,
      user_id: BigInt(user.id),
      team_id: user.teamId ? BigInt(user.teamId) : undefined,
      attachments: [
        {
          Name: 'Weekly-Call-Report.pdf',
          Content: base64PDF,
          ContentType: 'application/pdf',
          ContentID: 'Weekly-Call-Report.pdf',
        }
      ]
    });

    return {
      summary,
      data: details,
      period: {
        start: weekStart,
        end: weekEnd,
      },
    };
  }

  async getCallMonthlyReport(user: UserDto) {
    const role = user.roleName;

    // 📅 Step 1: Calculate start of month → now
    const now = new Date();
    const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0);
    firstDayLastMonth.setHours(0, 0, 0, 0);
    lastDayLastMonth.setHours(23, 59, 59, 999);

    const fromDate = firstDayLastMonth.toISOString().slice(0, 19).replace("T", " ");
    const toDate = lastDayLastMonth.toISOString().slice(0, 19).replace("T", " ");

    if (role !== "Administrator") {
      throw new Error(`Role ${role} not supported for report summary`);
    }

    // 📊 Summary Query for current month
    const summaryQuery = `
    SELECT
      (SELECT SUM(total_calls) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_calls,
      SUM(cl.call_duration_sec) AS total_seconds,
      (SELECT SUM(total_revenue) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_revenue,
      (SELECT SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_cost,
      (SELECT SUM(total_revenue) - SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_profit
    FROM call_logs cl
    WHERE cl.virtual_number_id IN (
      SELECT id FROM virtual_numbers WHERE user_id = ?
    )
    AND DATE(cl.call_start) BETWEEN ? AND ?
  `;

    const summaryParams = [
      user.id, fromDate, toDate, // total_calls
      user.id, fromDate, toDate, // total_revenue
      user.id, fromDate, toDate, // total_cost
      user.id, fromDate, toDate, // total_profit
      user.id, fromDate, toDate  // main filter
    ];

    const detailsWhere = {
      virtualNumber: {
        userId: BigInt(user.id),
      },
      callStart: {
        gte: new Date(fromDate),
        lte: new Date(toDate),
      },
    };

    const summaryResult = await this.prisma.$queryRawUnsafe(summaryQuery, ...summaryParams);
    const row = summaryResult[0] || {};
    const totalSeconds = Number(row.total_seconds || 0);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    const rawDetails = await this.prisma.callLog.findMany({
      where: detailsWhere,
      orderBy: { callStart: 'desc' },
      select: {
        callDurationSec: true,
        callerSource: true,
        callDestination: true,
        forwardNumber: true,
        callDate: true
      }
    });
    const details = rawDetails.map(item => ({
      callDurationSec: item.callDurationSec,
      callerSource: item.callerSource,
      virtualNumber: item.callDestination, // renamed
      forwardNumber: item.forwardNumber,
      callDate: item.callDate,
    }));

    const summary = {
      totalCalls: Number(row.total_calls || 0),
      talkTime: `${hours}h ${minutes}m`,
    };

    // ✅ Generate HTML content
    const pdf = await generateMonthlyCallReportHtml(summary, details, {
      start: firstDayLastMonth,
      end: lastDayLastMonth,
    });

    // 2. Save as .html file
    const pdfPath = path.join(process.cwd(), 'temp', `Invoice-List-${Date.now()}.pdf`);
    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    fs.writeFileSync(pdfPath, pdf);

    // 3. Convert HTML to PDF
    // const pdfBuffer = await html_to_pdf.generatePdf({ content: html }, { format: 'A4' });

    const pdfBuffer = await this.convertHtmlToPdfBuffer(pdf);
    console.log('PDF buffer size:', pdfBuffer?.length);
    // 4. Convert to base64
    // const base64HTML = Buffer.from(html).toString('base64');
    // const base64HTML = pdfBuffer.toString('base64');
    const base64PDF = Buffer.from(pdfBuffer).toString('base64');

    if (!base64PDF || !/^[A-Za-z0-9+/=]+$/.test(base64PDF)) {
      console.error('Invalid base64 PDF output');
      throw new Error('Base64 PDF content is not valid');
    }

    await this.emailService.sendEmail({
      to: user.email,
      subject: "📊 Your Monthly Call Report",
      body: `Hi, please find attached your call report for ${firstDayLastMonth.toLocaleString('default', { month: 'long' })}.`,
      user_id: BigInt(user.id),
      team_id: user.teamId ? BigInt(user.teamId) : undefined,
      attachments: [
        {
          Name: 'Monthly-Call-Report.pdf',
          Content: base64PDF,
          ContentType: 'application/pdf',
          ContentID: 'Monthly-Call-Report.pdf',
        }
      ]
    });

    return {
      summary,
      data: details,
      period: {
        start: firstDayLastMonth,
        end: lastDayLastMonth,
      },
    };
  }

  async getWeeklyProfitReport(user: UserDto) {
    const role = user.roleName;

    // 📅 Step 1: Calculate last week's range
    const now = new Date();
    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const weekEnd = new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000);
    weekStart.setHours(0, 0, 0, 0);
    weekEnd.setHours(23, 59, 59, 999);

    const fromDate = weekStart.toISOString().slice(0, 19).replace("T", " ");
    const toDate = weekEnd.toISOString().slice(0, 19).replace("T", " ");

    if (role !== "Administrator") {
      throw new Error(`Role ${role} not supported for weekly profit report`);
    }

    // 🔍 Summary Query
    const summaryQuery = `
    SELECT
      (SELECT SUM(total_calls) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_calls,
      SUM(cl.call_duration_sec) AS total_seconds,
      (SELECT SUM(total_revenue) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_revenue,
      (SELECT SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_cost,
      (SELECT SUM(total_revenue) - SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_profit
    FROM call_logs cl
    WHERE cl.virtual_number_id IN (
      SELECT id FROM virtual_numbers WHERE user_id = ?
    )
    AND DATE(cl.call_start) BETWEEN ? AND ?
  `;

    const summaryParams = [
      user.id, fromDate, toDate,
      user.id, fromDate, toDate,
      user.id, fromDate, toDate,
      user.id, fromDate, toDate,
      user.id, fromDate, toDate,
    ];

    const summaryResult = await this.prisma.$queryRawUnsafe(summaryQuery, ...summaryParams);
    const row = summaryResult[0] || {};
    const totalSeconds = Number(row.total_seconds || 0);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    // 🧾 Call logs with limited fields for profit
    const rawDetails = await this.prisma.callLog.findMany({
      where: {
        virtualNumber: { userId: BigInt(user.id) },
        callStart: { gte: new Date(fromDate), lte: new Date(toDate) },
      },
      orderBy: { callStart: 'desc' },
      select: {
        callDestination: true,
        callDurationSec: true,
        revenue: true,
        amount: true,
        callDate: true,
      },
    });

    const summary = {
      totalCalls: Number(row.total_calls || 0),
      talkTime: `${hours}h ${minutes}m`,
      totalRevenue: Number(row.total_revenue || 0),
      totalCost: Number(row.total_cost || 0),
      totalProfit: Number(row.total_profit || 0),
    };

    const cleanedDetails = rawDetails.map(item => ({
      callDate: item.callDate,
      callDestination: item.callDestination,
      callDurationSec: item.callDurationSec,
      revenue: Number(item.revenue),
      amount: Number(item.amount),
    }));

    const pdf = await generateWeeklyProfitReportHtml(summary, cleanedDetails, {
      start: weekStart,
      end: weekEnd,
    });

    const pdfPath = path.join(process.cwd(), 'temp', `Invoice-List-${Date.now()}.pdf`);
    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    fs.writeFileSync(pdfPath, pdf);

    // 3. Convert HTML to PDF
    // const pdfBuffer = await html_to_pdf.generatePdf({ content: html }, { format: 'A4' });

    const pdfBuffer = await this.convertHtmlToPdfBuffer(pdf);
    console.log('PDF buffer size:', pdfBuffer?.length);
    // 4. Convert to base64
    // const base64HTML = Buffer.from(html).toString('base64');
    // const base64HTML = pdfBuffer.toString('base64');
    const base64PDF = Buffer.from(pdfBuffer).toString('base64');

    if (!base64PDF || !/^[A-Za-z0-9+/=]+$/.test(base64PDF)) {
      console.error('Invalid base64 PDF output');
      throw new Error('Base64 PDF content is not valid');
    }


    await this.emailService.sendEmail({
      to: user.email,
      subject: "📈 Your Weekly Profit Report",
      body: `Hi, please find attached your profit report for ${weekStart.toLocaleString('default', { month: 'long' })}.`,
      user_id: BigInt(user.id),
      team_id: user.teamId ? BigInt(user.teamId) : undefined,
      attachments: [
        {
          Name: 'Monthly-Profit-Report.pdf',
          Content: base64PDF,
          ContentType: 'application/pdf',
          ContentID: 'Monthly-Profit-Report.pdf',
        }
      ]
    });

    return {
      summary,
      data: rawDetails,
      period: {
        start: weekStart,
        end: weekEnd,
      },
    };
  }

  async getMonthlyProfitReport(user: UserDto) {
    const role = user.roleName;
    if (role !== 'Administrator') throw new Error(`Role ${role} not supported`);

    const now = new Date();
    const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    const fromDate = firstDayLastMonth.toISOString().slice(0, 19).replace("T", " ");
    const toDate = lastDayLastMonth.toISOString().slice(0, 19).replace("T", " ");

    // 🧮 Summary query (same as before)
    const summaryQuery = `
    SELECT
      (SELECT SUM(total_calls) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_calls,
      SUM(cl.call_duration_sec) AS total_seconds,
      (SELECT SUM(total_revenue) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_revenue,
      (SELECT SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_cost,
      (SELECT SUM(total_revenue) - SUM(total_cost) FROM virtual_numbers WHERE user_id = ? AND id IN (
        SELECT DISTINCT virtual_number_id FROM call_logs WHERE DATE(call_start) BETWEEN ? AND ?
      )) AS total_profit
    FROM call_logs cl
    WHERE cl.virtual_number_id IN (
      SELECT id FROM virtual_numbers WHERE user_id = ?
    )
    AND DATE(cl.call_start) BETWEEN ? AND ?
  `;

    const summaryParams = [
      user.id, fromDate, toDate,  // total_calls
      user.id, fromDate, toDate,  // total_revenue
      user.id, fromDate, toDate,  // total_cost
      user.id, fromDate, toDate,  // total_profit
      user.id, fromDate, toDate   // main filter
    ];

    const summaryResult = await this.prisma.$queryRawUnsafe(summaryQuery, ...summaryParams);
    const row = summaryResult[0] || {};
    const totalSeconds = Number(row.total_seconds || 0);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    // 🧾 Fetch call logs with limited profit-related fields
    const rawDetails = await this.prisma.callLog.findMany({
      where: {
        virtualNumber: { userId: BigInt(user.id) },
        callStart: {
          gte: new Date(fromDate),
          lte: new Date(toDate),
        },
      },
      orderBy: { callStart: 'desc' },
      select: {
        callDestination: true,
        callDurationSec: true,
        revenue: true,
        amount: true,
        callDate: true,
      },
    });

    const summary = {
      totalCalls: Number(row.total_calls || 0),
      talkTime: `${hours}h ${minutes}m`,
      totalRevenue: Number(row.total_revenue || 0),
      totalCost: Number(row.total_cost || 0),
      totalProfit: Number(row.total_profit || 0),
    };

    const cleanedDetails = rawDetails.map(item => ({
      callDate: item.callDate,
      callDestination: item.callDestination,
      callDurationSec: item.callDurationSec,
      revenue: Number(item.revenue),
      amount: Number(item.amount),
    }));

    const pdf = await generateProfitReportHtml(summary, cleanedDetails, {
      start: firstDayLastMonth,
      end: lastDayLastMonth,
    });

    const pdfPath = path.join(process.cwd(), 'temp', `Invoice-List-${Date.now()}.pdf`);
    fs.mkdirSync(path.dirname(pdfPath), { recursive: true });
    fs.writeFileSync(pdfPath, pdf);

    // 3. Convert HTML to PDF
    // const pdfBuffer = await html_to_pdf.generatePdf({ content: html }, { format: 'A4' });

    const pdfBuffer = await this.convertHtmlToPdfBuffer(pdf);
    console.log('PDF buffer size:', pdfBuffer?.length);
    // 4. Convert to base64
    // const base64HTML = Buffer.from(html).toString('base64');
    // const base64HTML = pdfBuffer.toString('base64');
    const base64PDF = Buffer.from(pdfBuffer).toString('base64');

    if (!base64PDF || !/^[A-Za-z0-9+/=]+$/.test(base64PDF)) {
      console.error('Invalid base64 PDF output');
      throw new Error('Base64 PDF content is not valid');
    }

    console.log("========>>", user.email)

    await this.emailService.sendEmail({
      to: user.email,
      subject: "📈 Your Monthly Profit Report",
      body: `Hi, please find attached your profit report for ${firstDayLastMonth.toLocaleString('default', { month: 'long' })}.`,
      user_id: BigInt(user.id),
      team_id: user.teamId ? BigInt(user.teamId) : undefined,
      attachments: [
        {
          Name: 'Monthly-Profit-Report.pdf',
          Content: base64PDF,
          ContentType: 'application/pdf',
          ContentID: 'Monthly-Profit-Report.pdf',
        }
      ]
    });

    return {
      summary,
      data: rawDetails,
      period: {
        start: firstDayLastMonth,
        end: lastDayLastMonth,
      },
    };
  }

  async convertHtmlToPdfBuffer(html: string): Promise<Buffer> {
    try {
      const browser = await puppeteer.launch({
        headless: 'new',
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
        executablePath: '/usr/bin/chromium', // must be correct
      });

      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'networkidle0' });
      const pdfBuffer = await page.pdf({ format: 'A4' });
      await browser.close();

      return pdfBuffer;
    } catch (err) {
      console.error('[PDF ERROR]', err);
      throw new Error('Failed to generate PDF');
    }
  }

}
