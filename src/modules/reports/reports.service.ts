import { BadRequestException, Injectable, InternalServerErrorException } from "@nestjs/common";
import { TopUserSummary, UserDto, UsersSummary } from "../user/dto/user.dto";
import { CallReportFilterDto, ContactCallReportsDto, GetCallReportHistoryDto, GetCallReportsDto, GetVirtualNumberCallReportsDto, SendInvoiceDto, UserFlowReportEntryDto, UserReportsDto, UserRequestReportDto, VirtualNumberCallReportFilterDto } from "./dto/reports.create.dto";
import { PrismaService } from "nestjs-prisma";
import { error } from "console";
import { prepareCommonQueryParams } from "@/common/helpers/request-handler.helper";
import { CommonFilterDto } from "../common/dto/common-filter.dto";
import { EmailService } from "../email/email.service";
import { generateInvoiceHtml } from "./template/invoice.template";
import { returnSuccess, returnError } from "@/common/helpers/response-handler.helper";
import path from "path";
import * as fs from 'fs';
import { RequestStatus, UserStatus } from "@prisma/client";
import { TransactionType } from "@prisma/client";
import puppeteer from "puppeteer";
import * as pdf from 'html-pdf-node';
import { startOfDay, endOfDay } from 'date-fns';

type RequestData = {
  tn?: string;
  Address?: string;
  AreaCode?: string;
  [key: string]: any;
};
@Injectable()
export class ReportService {

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService
  ) { }

  // Main entry method
  async getCallReportSummary(user: UserDto, dto: GetCallReportsDto) {
    const role = user.roleName;
    const fromDate = startOfDay(new Date(dto.from_date)); // 2025-04-15 00:00:00
    const toDate = endOfDay(new Date(dto.to_date));       // 2025-04-15 23:59:59
    switch (role) {
      case 'Administrator':
        return this.getAdminCallReportSummary(user, fromDate, toDate);
      case 'Manager':
        return this.getManagerCallReportSummary(user, fromDate, toDate);
      default:
        throw new Error(`Role ${role} not supported for report summary`);
    }
  }

  // Manager summary logic
  private async getManagerCallReportSummary(user: UserDto, fromDate: Date, toDate: Date) {
    const assignedVNIds = await this.prisma.virtualNumberAssignment.findMany({
      where: {
        userId: BigInt(user.id),
        status: 'ACTIVE',
      },
      select: {
        virtualNumberId: true,
      },
    });

    const virtualNumberIds = assignedVNIds.map(vn => vn.virtualNumberId);

    if (virtualNumberIds.length === 0) {
      return {
        summary: {
          totalCalls: 0,
          talkTime: '0h 0m',
          totalRevenue: 0,
          totalCost: 0,
          totalProfit: 0,
          uniqueCalls: 0,
          duplicateCalls: 0,
          dailySummary: []
        },
        data: [],
      };
    }

    const summaryQuery = `
    
              SELECT
              SUM(cl.call_duration_sec) AS total_seconds,
              SUM(cl.revenue) AS total_revenue,
              (
                SELECT SUM(ut.amount)
                FROM user_transactions ut
                WHERE ut.transaction_type = 'OUT'
                  AND ut.transaction_for = 'Call'
                  AND ut.user_id = cl.user_id
                  AND DATE(ut.created_at) BETWEEN ? AND ?
              ) AS total_cost,
              (
                SUM(cl.revenue) - (
                  SELECT SUM(ut.amount)
                  FROM user_transactions ut
                  WHERE ut.transaction_type = 'OUT'
                    AND ut.transaction_for = 'Call'
                    AND ut.user_id = cl.user_id
                    AND DATE(ut.created_at) BETWEEN ? AND ?
                )
              ) AS total_profit
            FROM call_logs cl
            WHERE cl.virtual_number_id IN (
              SELECT virtual_number_id
              FROM virtual_number_assignments
              WHERE user_id = ?
                AND status = 'ACTIVE'
            ) 
            AND cl.is_duplicate = 'NO' 
            AND DATE(cl.call_start) BETWEEN ? AND ?

            `;

    const summaryParams = [
      fromDate, toDate,     // for total_cost
      fromDate, toDate,     // for total_profit
      user.id, fromDate, toDate // for main call_logs filter
    ];


    const detailsWhere = {
      virtualNumberId: { in: virtualNumberIds },
      callStart: {
        gte: new Date(fromDate),
        lte: new Date(toDate),
      },
    };

    const dailyStatsQuery = `
                            SELECT 
                              DATE(call_start) AS date,
                              COUNT(*) AS totalCalls,
                              SUM(CASE WHEN is_duplicate = 'NO' THEN 1 ELSE 0 END) AS uniqueCalls,
                              SUM(CASE WHEN is_duplicate = 'YES' THEN 1 ELSE 0 END) AS duplicateCalls
                            FROM call_logs
                            WHERE virtual_number_id IN (${virtualNumberIds.join(',')})
                            AND call_start BETWEEN ? AND ?
                            GROUP BY DATE(call_start)
                            ORDER BY DATE(call_start) ASC
                          `;

    const dailyStatsParams = [fromDate, toDate];

    return this.buildReportResponse(summaryQuery, summaryParams, detailsWhere, dailyStatsQuery, dailyStatsParams);
  }

  // Administrator summary logic
  private async getAdminCallReportSummary(user: UserDto, fromDate: Date, toDate: Date) {
    const summaryQuery = `
    SELECT
      SUM(cl.call_duration_sec) AS total_seconds,
      SUM(cl.revenue) AS total_revenue,
      (
        SELECT SUM(ut.amount)
        FROM user_transactions ut
        WHERE ut.user_id = ?
          AND ut.transaction_type = 'OUT'
          AND ut.transaction_for = 'Call'
          AND DATE(ut.created_at) BETWEEN ? AND ?
      ) AS total_cost,
      (
        SUM(cl.revenue) - (
          SELECT SUM(ut.amount)
          FROM user_transactions ut
          WHERE ut.user_id = ?
            AND ut.transaction_type = 'OUT'
            AND ut.transaction_for = 'Call'
            AND DATE(ut.created_at) BETWEEN ? AND ?
        )
      ) AS total_profit
    FROM call_logs cl
    WHERE cl.user_id = ? AND cl.is_duplicate = 'NO'
      AND DATE(cl.call_start) BETWEEN ? AND ?
  `;

    const summaryParams = [
      user.id, fromDate, toDate,
      user.id, fromDate, toDate,
      user.id, fromDate, toDate
    ];


    const detailsWhere = {
      userId: BigInt(user.id),
      callStart: {
        gte: new Date(fromDate),
        lte: new Date(toDate),
      },
    };

    const dailyStatsQuery = `
                            SELECT 
                              DATE(call_start) AS date,
                              COUNT(*) AS totalCalls,
                              SUM(CASE WHEN is_duplicate = 'NO' THEN 1 ELSE 0 END) AS uniqueCalls,
                              SUM(CASE WHEN is_duplicate = 'YES' THEN 1 ELSE 0 END) AS duplicateCalls
                            FROM call_logs
                            WHERE user_id = ?
                            AND call_start BETWEEN ? AND ?
                            GROUP BY DATE(call_start)
                            ORDER BY DATE(call_start) ASC
                          `;

    const dailyStatsParams = [user.id, fromDate, toDate];

    return this.buildReportResponse(summaryQuery, summaryParams, detailsWhere, dailyStatsQuery, dailyStatsParams);
  }

  // Shared logic to build response
  private async buildReportResponse(summaryQuery: string,
    summaryParams: any[],
    detailsWhere: any,
    dailyStatsQuery: string,
    dailyStatsParams: any[]) {
    const summaryResult = await this.prisma.$queryRawUnsafe(summaryQuery, ...summaryParams);
    const row = summaryResult[0] || {};
    const totalSeconds = Number(row.total_seconds || 0);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    const [totalCallCount, uniqueCallCount, duplicateCallCount] = await Promise.all([
      this.prisma.callLog.count({ where: detailsWhere }),
      this.prisma.callLog.count({ where: { ...detailsWhere, isDuplicate: 'NO' } }),
      this.prisma.callLog.count({ where: { ...detailsWhere, isDuplicate: 'YES' } }),
    ]);

    // const details = await this.prisma.callLog.findMany({
    //   where: detailsWhere,
    //   orderBy: { callStart: 'desc' },
    // });

    const dailySummary = await this.prisma.$queryRawUnsafe(dailyStatsQuery, ...dailyStatsParams);

    return {
      summary: {
        totalCalls: totalCallCount,
        talkTime: `${hours}h ${minutes}m`,
        totalRevenue: Number(row.total_revenue || 0),
        totalCost: Number(row.total_cost || 0),
        totalProfit: Number(row.total_profit || 0),
        uniqueCalls: uniqueCallCount,
        duplicateCalls: duplicateCallCount,
        dailySummary: dailySummary
      },
      //data: details,
    };
  }

  async virtualNumberReports(user: UserDto, filter: VirtualNumberCallReportFilterDto, fromDate: Date, toDate: Date) {
    const role = user.roleName;
    let query = `
    SELECT
      cl.id,
      cl.contact_id,
      cl.revenue,
      cl.caller_source AS caller_identity,
      cl.call_duration_sec AS call_duration,
      cl.note,
      vn.id AS virtual_number_id,
      vn.virtual_number,
      vn.campaign_name,
      cf.name AS flow,
      cl.call_start AS call_received,
      vn.last_call_received AS virtual_number_last_call_received
    FROM call_logs cl
    LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
    LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
  `;


    let where = `WHERE cl.call_start BETWEEN ? AND ? AND is_duplicate = 'NO'`;
    const params: any[] = [fromDate, toDate];

    // Role-specific joins + where
    if (role === "Administrator") {
      where += ` AND cl.user_id = ?`;
      params.push(user.id);
    } else if (role === "Manager") {
      query += ` LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id`;
      where += ` AND vna.user_id = ? AND vna.status = 'ACTIVE'`;
      params.push(user.id);
    } else if (role !== "Super_Admin") {
      throw new Error('User role not supported for call reports');
    }

    // Search key
    const searchKey = filter.query?.trim();
    if (searchKey) {
      where += ` AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ?)`;
      params.push(`%${searchKey}%`, `%${searchKey}%`);
    }

    // Virtual number
    if (filter.virtualNumberId) {
      where += ` AND vn.id = ?`;
      params.push(filter.virtualNumberId);
    }

    // Call duration
    if (filter.callDuration?.comparator && filter.callDuration.value !== undefined) {
      where += ` AND cl.call_duration_sec ${filter.callDuration.comparator} ?`;
      params.push(filter.callDuration.value);
    }

    // Last call received (days diff)
    if (filter.lastCallReceived?.comparator && filter.lastCallReceived.value !== undefined) {
      where += ` AND vn.last_call_received IS NOT NULL 
             AND TIMESTAMPDIFF(DAY, cl.call_start, NOW()) ${filter.lastCallReceived.comparator} ?`;
      params.push(filter.lastCallReceived.value);
    }

    // Final query + pagination
    query += `
    ${where}
    ORDER BY cl.call_start DESC
    LIMIT ? OFFSET ?
  `;

    const countQuery = `
    SELECT count(cl.id) as total
    FROM call_logs cl
    LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
    LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
    ${role === 'Manager' ? 'LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id' : ''}
    ${where}
  `;

    console.log('query : ', query);

    console.log('countQuery : ', countQuery);

    const page = filter.page ?? 1;
    const perPage = filter.perPage ?? 10;
    const offset = (page - 1) * perPage;
    const paginatedParams = [...params, perPage, offset];

    // Run
    const [data, countResult] = await Promise.all([
      this.prisma.$queryRawUnsafe<any[]>(query, ...paginatedParams),
      this.prisma.$queryRawUnsafe<{ total: number }[]>(countQuery, ...params),
    ]);


    const total = Number(countResult[0]?.total ?? 0);

    return returnSuccess(
      200,
      'Call log details fetched successfully',
      data,
      {
        total,
        page,
        perPage,
        totalPages: Math.ceil(total / perPage),
      }
    );
  }

  async virtualNumberReport(
    user: UserDto,
    dto: GetVirtualNumberCallReportsDto,
    commonFilter: CommonFilterDto,
    fromDate: Date, toDate: Date
  ) {
    const role = user.roleName;
    let query = '';
    let params: any[] = [];

    const virtualNumberId = dto.virtualNumberId;
    if (!virtualNumberId) throw new Error('Virtual Number ID is required');

    if (role === "Super_Admin") {
      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.virtual_number,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN contacts c ON cl.contact_id = c.id
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE cl.virtual_number_id = ? AND is_duplicate = 'NO' 
          AND cl.call_start BETWEEN ? AND ?
        ORDER BY cl.call_start DESC
      `;
      params = [virtualNumberId, fromDate, toDate];

    } else if (role === "Administrator") {
      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.virtual_number,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN contacts c ON cl.contact_id = c.id
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE cl.user_id = ? AND cl.is_duplicate = 'NO' 
          AND cl.virtual_number_id = ?
          AND cl.call_start BETWEEN ? AND ? 
        ORDER BY cl.call_start DESC
      `;
      params = [user.id, virtualNumberId, fromDate, toDate];

    } else if (role === "Manager") {
      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.virtual_number,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN contacts c ON cl.contact_id = c.id
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id
        WHERE vna.user_id = ? AND is_duplicate = 'NO' 
          AND vna.status = 'ACTIVE'
          AND cl.virtual_number_id = ?
          AND cl.call_start BETWEEN ? AND ?
        ORDER BY cl.call_start DESC
      `;
      params = [user.id, virtualNumberId, fromDate, toDate];

    } else {
      throw new Error('User role not supported for call reports');
    }

    return this.prisma.$queryRawUnsafe(query, ...params);
  }

  async getCallReportWithFilter(user: UserDto, filter: CallReportFilterDto, fromDate: Date, toDate: Date) {
    const role = user.roleName;
    let query = ` 
      SELECT
        cl.id,
        cl.contact_id,
        cl.revenue,
        cl.caller_source AS caller_identity,
        cl.call_duration_sec AS call_duration,
        cl.note,
        vn.id AS virtual_number_id,
        vn.virtual_number,
        vn.campaign_name,
        cf.name AS flow,
        cl.call_start AS call_received,
        vn.last_call_received AS virtual_number_last_call_received
      FROM call_logs cl
      LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
      LEFT JOIN call_flows cf ON vn.call_flow_id = cf.id
    `;

    let where = `WHERE cl.call_start BETWEEN ? AND ? AND is_duplicate = 'NO'`;
    const params: any[] = [fromDate, toDate];

    // Role-specific joins + where
    if (role === "Administrator") {
      where += ` AND cl.user_id = ?`;
      params.push(user.id);
    } else if (role === "Manager") {
      query += ` LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id`;
      where += ` AND vna.user_id = ? AND vna.status = 'ACTIVE'`;
      params.push(user.id);
    } else if (role !== "Super_Admin") {
      throw new Error('User role not supported for call reports');
    }

    // Search key
    const searchKey = filter.query?.trim();
    if (searchKey) {
      where += ` AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ? OR vn.campaign_name LIKE ?)`;
      params.push(`%${searchKey}%`, `%${searchKey}%`, `%${searchKey}%`);
    }

    // Virtual numbers
    if (filter.virtualNumberIds?.length) {
      where += ` AND vn.id IN (${filter.virtualNumberIds.map(() => '?').join(',')})`;
      params.push(...filter.virtualNumberIds);
    }

    // Call flows
    if (filter.callFlowIds?.length) {
      where += ` AND cf.id IN (${filter.callFlowIds.map(() => '?').join(',')})`;
      params.push(...filter.callFlowIds);
    }

    // Call duration
    if (filter.callDuration?.comparator && filter.callDuration.value !== undefined) {
      where += ` AND cl.call_duration_sec ${filter.callDuration.comparator} ?`;
      params.push(filter.callDuration.value);
    }

    // Last call received (days diff)
    if (filter.lastCallReceived?.comparator && filter.lastCallReceived.value !== undefined) {
      where += ` AND vn.last_call_received IS NOT NULL 
             AND TIMESTAMPDIFF(DAY, cl.call_start, NOW()) ${filter.lastCallReceived.comparator} ?`;
      params.push(filter.lastCallReceived.value);
    }

    // Final query + pagination
    query += `
    ${where}
    ORDER BY cl.call_start DESC
    LIMIT ? OFFSET ?
  `;

    const countQuery = `
    SELECT count(cl.id) as total
    FROM call_logs cl
    LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
    LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
    ${role === 'Manager' ? 'LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id' : ''}
    ${where}
  `;

    console.log('query : ', query);
    console.log('filter : ', filter);
    console.log('fromDate : ', fromDate);
    console.log('toDate : ', toDate);

    //console.log('countQuery : ', countQuery);

    const page = filter.page ?? 1;
    const perPage = filter.perPage ?? 10;
    const offset = (page - 1) * perPage;
    const paginatedParams = [...params, perPage, offset];

    // Run
    const [data, countResult] = await Promise.all([
      this.prisma.$queryRawUnsafe<any[]>(query, ...paginatedParams),
      this.prisma.$queryRawUnsafe<{ total: number }[]>(countQuery, ...params),
    ]);

    const total = Number(countResult[0]?.total ?? 0);

    return returnSuccess(
      200,
      'Call log details fetched successfully',
      data,
      {
        total,
        page,
        perPage,
        totalPages: Math.ceil(total / perPage),
      }
    );
  }

  async getContactCallReport(user: UserDto, filter: ContactCallReportsDto) {

    const role = user.roleName;
    let query = '';
    const params = [filter.contactId];

    if (role === "Super_Admin") {

      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.id AS virtual_number_id,
          vn.virtual_number,
          vn.campaign_name,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE cl.contact_id = ? 
      `;

    } else if (role === "Administrator") {
      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.id AS virtual_number_id,
          vn.virtual_number,
          vn.campaign_name,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE cl.contact_id = ? 
      `;

    } else if (role === "Manager") {
      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.id AS virtual_number_id,
          vn.virtual_number,
          vn.campaign_name,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id
        WHERE cl.contact_id = ? 
      `;

    } else {
      throw new Error('User role not supported for call reports');
    }

    // Run queries
    const [data] = await Promise.all([
      this.prisma.$queryRawUnsafe<any[]>(query, ...params)
    ]);

    return returnSuccess(
      200,
      "Call log details fetched successfully",
      data
    );

  }

  async getCallReport(user: UserDto, filter: GetCallReportHistoryDto) {

    const role = user.roleName;
    let query = '';
    let countQuery = '';
    let params: any[] = [];

    const searchKey = filter?.query?.trim();
    const hasSearchKey = !!searchKey;

    if (role === "Super_Admin") {

      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.id AS virtual_number_id,
          vn.virtual_number,
          vn.campaign_name,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE cl.call_start BETWEEN ? AND ?
          ${hasSearchKey ? "AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ?)" : ""}
        ORDER BY cl.call_start DESC LIMIT ? OFFSET ?
      `;

      countQuery = `
        SELECT
          count(cl.id) as total
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE cl.call_start BETWEEN ? AND ?
          ${hasSearchKey ? "AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ?)" : ""}
      `;
      params = hasSearchKey
        ? [filter.from_date, filter.to_date, `%${searchKey}%`, `%${searchKey}%`]
        : [filter.from_date, filter.to_date];

    } else if (role === "Administrator") {
      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.id AS virtual_number_id,
          vn.virtual_number,
          vn.campaign_name,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE vn.user_id = ?
          AND cl.call_start BETWEEN ? AND ?
          ${hasSearchKey ? "AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ?)" : ""}
        ORDER BY cl.call_start DESC LIMIT ? OFFSET ?
      `;
      countQuery = `
        SELECT
          count(cl.id) as total
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        WHERE vn.user_id = ?
          AND cl.call_start BETWEEN ? AND ?
          ${hasSearchKey ? "AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ?)" : ""}
      `;
      params = hasSearchKey
        ? [user.id, filter.from_date, filter.to_date, `%${searchKey}%`, `%${searchKey}%`]
        : [user.id, filter.from_date, filter.to_date];

    } else if (role === "Manager") {
      query = `
        SELECT
          cl.id,
          cl.contact_id,
          cl.revenue,
          cl.caller_source AS caller_identity,
          cl.call_duration_sec AS call_duration,
          cl.note,
          vn.id AS virtual_number_id,
          vn.virtual_number,
          vn.campaign_name,
          cf.name AS flow,
          cl.call_start AS call_received,
          vn.last_call_received AS virtual_number_last_call_received
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id
        WHERE vna.user_id = ?
          AND vna.status = 'ACTIVE'
          AND cl.call_start BETWEEN ? AND ?
          ${hasSearchKey ? "AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ?)" : ""}
        ORDER BY cl.call_start DESC LIMIT ? OFFSET ?
      `;
      countQuery = `
        SELECT
           count(cl.id) as total
        FROM call_logs cl
        LEFT JOIN virtual_numbers vn ON cl.virtual_number_id = vn.id
        LEFT JOIN call_flows cf ON cl.call_flow_id = cf.id
        LEFT JOIN virtual_number_assignments vna ON vna.virtual_number_id = vn.id
        WHERE vna.user_id = ?
          AND vna.status = 'ACTIVE'
          AND cl.call_start BETWEEN ? AND ?
          ${hasSearchKey ? "AND (vn.virtual_number LIKE ? OR cl.caller_source LIKE ?)" : ""}
      `;
      params = hasSearchKey
        ? [user.id, filter.from_date, filter.to_date, `%${searchKey}%`, `%${searchKey}%`]
        : [user.id, filter.from_date, filter.to_date];

    } else {
      throw new Error('User role not supported for call reports');
    }

    // Pagination params
    const page = filter.page ?? 1;
    const perPage = filter.perPage ?? 10;
    const offset = (page - 1) * perPage;

    // Append pagination params
    const paginatedParams = [...params, perPage, offset];

    // Run queries
    const [data, countResult] = await Promise.all([
      this.prisma.$queryRawUnsafe<any[]>(query, ...paginatedParams),
      this.prisma.$queryRawUnsafe<{ total: number }[]>(countQuery, ...params),
    ]);

    const total = Number(countResult[0]?.total ?? 0);

    return returnSuccess(
      200,
      "Call log details fetched successfully",
      data,
      {
        total,
        page,
        perPage,
        totalPages: Math.ceil(total / perPage),
      }
    );
  }


  async getAccountOverview(user: UserDto) {
    const userId = user.id;
    const now = new Date();

    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    // 1. Get total and active virtual numbers
    const [vnCounts] = await this.prisma.$queryRawUnsafe<{ total_virtual_numbers: number; active_virtual_numbers: number }[]>(`
          SELECT
            COUNT(*) AS total_virtual_numbers,
            SUM(CASE WHEN status = 'ACTIVE' THEN 1 ELSE 0 END) AS active_virtual_numbers
          FROM virtual_numbers
          WHERE user_id = ?
   `, userId);


    // // 2. Get all active virtual numbers (details)
    // const virtualNumbers = await this.prisma.$queryRawUnsafe(`
    //   SELECT id, virtual_number, campaign_name, next_billing_at
    //   FROM virtual_numbers
    //   WHERE user_id = ? AND status = 'ACTIVE'
    // `, userId);

    // 3. Get user's active package
    const [userPackage] = await this.prisma.$queryRawUnsafe<{
      id: null;
      package_id: number;
      cost_per_call_minute: number;
      max_users: number;
      cost_per_virtual_number: number;
      next_billing_date: string;
      name: string;
      status: string;
      charge_amount: number;
    }[]>(`
      SELECT 
        up.id,
        up.package_id,
        up.next_billing_date,
        bp.name,
        up.status,
        bp.charge_amount,
        bp.max_users,
        bp.cost_per_call_minute,
        bp.cost_per_virtual_number
      FROM user_packages up
      JOIN billing_packages bp ON up.package_id = bp.id
      WHERE up.user_id = ? AND up.status IN ('ACTIVE', 'TRIALING')
      ORDER BY up.next_billing_date DESC
      LIMIT 1
    `, userId);

    const currentUserCount = await this.prisma.user.count({
      where: {
        parentId: user.id,
        teamId: user.teamId,
        status: {
          in: [UserStatus.ACTIVE, UserStatus.PENDING, UserStatus.NEED_TO_RESET_CREDENTIAL]
        }
      }
    });
    let remainingDays: number | null = null;
    if (userPackage?.next_billing_date) {
      const today = new Date();
      const nextBilling = new Date(userPackage.next_billing_date);
      const diff = nextBilling.getTime() - today.getTime();
      remainingDays = Math.max(Math.ceil(diff / (1000 * 60 * 60 * 24)), 0);
    }

    // 4. ManualTopUp sum for current month
    const [manualTopUp] = await this.prisma.$queryRawUnsafe<{ total_amount: number | null }[]>(`
        SELECT SUM(amount) AS total_amount
        FROM user_transactions
        WHERE user_id = ?
          AND transaction_for = 'ManualTopUp'
          AND created_at BETWEEN ? AND ?
    `, userId, currentMonthStart, currentMonthEnd);

    return {
      userId: userId,
      virtualNumberStats: {
        total: Number(vnCounts?.total_virtual_numbers || 0),
        active: Number(vnCounts?.active_virtual_numbers || 0),
      },
      // virtualNumbers,
      package: {
        id: userPackage?.id || null,
        packageId: userPackage?.package_id || null,
        nextBillingDate: userPackage?.next_billing_date || null,
        packageName: userPackage?.name || null,
        status: userPackage?.status || null,
        chargeAmount: userPackage?.charge_amount || 0,
        remainingDays,
        maxUsers: userPackage?.max_users || 0,
        costPerCallMinute: userPackage?.cost_per_call_minute || 0,
        costPerVirtualNumber: userPackage?.cost_per_virtual_number || 0
      },
      currentUsers: {
        currentUserCount
      },
      manualTopUp: {
        month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
        totalAmount: Number(manualTopUp?.total_amount || 0),
      },
    };
  }

  // invoice
  async getInvoiceList(user: UserDto) {
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const invoiceList = await this.prisma.userTransaction.findMany({
      where: {
        userId: user.id,
        transactionType: TransactionType.IN,
        createdAt: {
          gte: currentMonthStart,
          lte: currentMonthEnd,
        }
      },
      orderBy: {
        createdAt: 'desc',
      }
    });

    const packageIds = invoiceList.map(invoice => invoice.packageId);

    const packages = await this.prisma.billingPackage.findMany({
      where: {
        id: {
          in: packageIds
        }
      }
    });

    return { invoiceList, packages };
  }


  async getUsersSummary(): Promise<UsersSummary> {

    const [userCounts] = await this.prisma.$queryRawUnsafe<UsersSummary[]>(`
      SELECT
        SUM(CASE WHEN up.id IS NULL THEN 1 ELSE 0 END) AS incompleteUsers,
        SUM(CASE WHEN up.status = 'TRIALING' AND u.status = 'ACTIVE' THEN 1 ELSE 0 END) AS trialUsers,
        SUM(CASE WHEN up.status = 'ACTIVE' AND u.status = 'ACTIVE' THEN 1 ELSE 0 END) AS paidUsers,
        SUM(CASE WHEN u.status = 'INACTIVE' THEN 1 ELSE 0 END) AS inactiveUsers,
        SUM(CASE WHEN up.id IS NOT NULL AND u.status IN ('ACTIVE', 'INACTIVE') THEN 1 ELSE 0 END) AS totalUsers
      FROM users u
      LEFT JOIN user_packages up ON up.user_id = u.id
      WHERE u.role_id = (
        SELECT id FROM roles WHERE name = 'Administrator' LIMIT 1
      );
    `);

    const [creditRow] = await this.prisma.$queryRawUnsafe<{ totalCredit: number }[]>(`
      SELECT SUM(amount) AS totalCredit
      FROM user_transactions
      WHERE transaction_type = 'IN';
    `);


    return {
      incompleteUsers: userCounts.incompleteUsers || 0,
      trialUsers: userCounts.trialUsers || 0,
      paidUsers: userCounts.paidUsers || 0,
      inactiveUsers: userCounts.inactiveUsers || 0,
      totalUsers: userCounts.totalUsers || 0,
      totalCredit: creditRow.totalCredit || 0,
    };
  }

  async getTopUsersByTopUp(): Promise<TopUserSummary[]> {

    const result = await this.prisma.$queryRawUnsafe<TopUserSummary[]>(`
      SELECT 
        u.id AS userId,
        bp.name AS packageName,
        up.next_billing_date AS nextBillingDate,
        (
          SELECT SUM(ut.amount)
          FROM user_transactions ut
          WHERE ut.user_id = u.id AND ut.transaction_type = 'IN'
        ) AS topupAmount,
        u.current_credit_amount AS currentCreditAmount,
        u.first_name AS firstName,
        u.last_name AS lastName,
        u.email,
        (
          SELECT COUNT(*)
          FROM call_logs cl
          WHERE cl.user_id = u.id
        ) AS totalCalls,
        (
          SELECT COALESCE(SUM(cl.revenue), 0)
          FROM call_logs cl
          WHERE cl.user_id = u.id
        ) AS totalRevenue
      FROM users u
      LEFT JOIN user_packages up ON up.user_id = u.id
      LEFT JOIN billing_packages bp ON bp.id = up.package_id
      ORDER BY topupAmount DESC
      LIMIT 10;
    `);

    return result;
  }

  async generateSuperAdminReport(user: UserDto) {
    if (user.roleName.toLowerCase() !== 'super_admin') {
      throw new BadRequestException('Only super admin can access this route.');
    }

    try {


      const usersSummary: UsersSummary = await this.getUsersSummary();

      // 4. Total Virtual Numbers Purchased
      const virtualNumbersPurchased = await this.prisma.virtualNumber.count();

      // 5. Top 5 Users by Total Calls
      const topUsersByCalls = await this.getTopUsersByTopUp();

      // Construct the report

      const report = {
        summary: {
          incompleteUsers: usersSummary.incompleteUsers,
          trialUsers: usersSummary.trialUsers,
          paidUsers: usersSummary.paidUsers,
          inactiveUsers: usersSummary.inactiveUsers,
          totalUsers: usersSummary.totalUsers,
          totalCredit: usersSummary.totalCredit,
          virtualNumbersPurchased: virtualNumbersPurchased,
        },
        topUsers: {
          byTotalCalls: topUsersByCalls,
        },

      };

      return report;
    } catch (error) {
      console.error('Error generating SUPER_ADMIN report:', error);
      throw new Error('Failed to generate report');
    } finally {
      await this.prisma.$disconnect();
    }
  }

  async sendInvoiceListPdfToEmail(user: UserDto, dto: SendInvoiceDto) {
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const currentMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const invoiceList = await this.prisma.userTransaction.findMany({
      where: {
        userId: user.id,
        transactionType: TransactionType.IN,
        createdAt: { gte: currentMonthStart, lte: currentMonthEnd }
      },
      orderBy: { createdAt: 'desc' }
    });

    const packages = await this.prisma.billingPackage.findMany({
      where: {
        id: { in: invoiceList.map(t => t.packageId) }
      }
    });


    const parsedInvoiceList = invoiceList.map((invoice) => ({
      createdAt: invoice.createdAt,
      amount: invoice.amount.toString(),
      transactionType: invoice.transactionType,
      transactionFor: invoice.transactionFor ?? '-',
      packageId: Number(invoice.packageId),
    }));

    const parsedPackages = packages.map((pkg) => ({
      id: Number(pkg.id),
      name: pkg.name,
    }));

    // ✅ Generate HTML content
    const pdf = await generateInvoiceHtml(parsedInvoiceList, parsedPackages, {
      start: currentMonthStart,
      end: currentMonthEnd,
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

    // 5. Send email
    await this.emailService.sendEmail({
      to: dto.to,
      subject: '🧾 Your Invoice List for This Month',
      body: `Please find attached the invoice list for the period ${currentMonthStart.toDateString()} – ${currentMonthEnd.toDateString()}.`,
      user_id: BigInt(user.id),
      team_id: user.teamId ? BigInt(user.teamId) : undefined,
      attachments: [
        {
          Name: 'Invoice-List.pdf',
          Content: base64PDF,
          ContentType: 'application/pdf',
          ContentID: 'Invoice-List.pdf',
        },
      ],
    });

    // 6. Cleanup
    await fs.unlinkSync(pdfPath);

    return { message: 'Invoice PDF sent successfully!' };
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



  async getBulkPurchaseReports(user: UserDto, dto: CommonFilterDto, data: UserReportsDto) {
    console.log('Logged-in User ID:', user.id);
    console.log('Fetching details for UserRequestId:', data.id);

    const { searchKey, skip, take, orderBy, needPagination, status } = prepareCommonQueryParams(dto);
    const orderKey = Object.keys(orderBy)[0] || 'createdAt';
    const orderDirection = (Object.values(orderBy)[0] as 'asc' | 'desc') || 'desc';

    if (!data.id) {
      throw new BadRequestException('Missing required parameter: id');
    }

    try {
      // Build where clause
      const where: any = {
        userId: user.id,
        userRequestId: data.id,
        type: { in: ['BulkPurchase', 'BulkPurchaseFromFile', 'SinglePurchase'] },
      };

      if (status && status !== 'ALL') {
        where.status = status;
        console.log('Filtering by status:', status);
      }

      if (searchKey) {
        where.OR = [
          { campaignName: { contains: searchKey, mode: 'insensitive' } },
          { virtualNumber: { contains: searchKey, mode: 'insensitive' } },
        ];
        console.log('Searching by campaign name or virtual number:', searchKey);
      }

      // Count total matching records
      const total = await this.prisma.userRequestLog.count({ where });

      // Fetch paginated results
      const results = await this.prisma.userRequestLog.findMany({
        where,
        orderBy: { [orderKey]: orderDirection },
        skip: needPagination ? skip : undefined,
        take: needPagination ? take : undefined,
        select: {
          virtualNumber: true,
          campaignName: true,
          fileName: true,
          type: true,
          status: true,
          requestData: true,
          createdAt: true,
        },
      });

      // Map results safely casting requestData JSON
      const formattedResults = results.map(log => {
        const requestData = log.requestData as unknown as RequestData;

        const address =
          requestData?.Address ??
          requestData?.address ??
          null;

        const areaCode =
          requestData?.AreaCode ??
          requestData?.areacode ??
          requestData?.area_code ??
          requestData?.areaCode ??
          requestData?.Areacode ??
          requestData?.Area_code ??
          null;

        return {
          number: log.virtualNumber,
          campaignName: log.campaignName,
          fileName: log.fileName,
          type: log.type,
          status: log.status,
          address: address,
          areaCode: areaCode,
          createdAt: log.createdAt,
        };
      });

      console.log('Query returned', formattedResults.length, 'rows');
      console.log('Total count:', total);

      return returnSuccess(
        200,
        'Bulk purchase logs fetched successfully',
        formattedResults,
        {
          total,
          page: dto.page ?? 1,
          perPage: dto.perPage ?? 10,
          totalPages: Math.ceil(total / (dto.perPage ?? 10)),
        }
      );
    } catch (error) {
      console.error('Error fetching bulk purchase logs:', error);
      throw new InternalServerErrorException('Failed to fetch bulk purchase logs');
    }
  }

  async getUserReport(user: UserDto, filters: CommonFilterDto) {
    const { searchKey, skip, take, orderBy, needPagination, status } =
      prepareCommonQueryParams(filters);

    // Where condition (only logged-in user)
    const where: any = {
      userId: user.id,
      type: { in: ['BulkPurchaseFromFile'] },
    };

    // Apply status filter if provided and not ALL
    if (status && status !== 'ALL') {
      where.status = status as RequestStatus;
    }

    // Search by fileName
    if (searchKey) {
      where.fileName = { contains: searchKey };
    }

    // Fetch records and count
    const [records, total] = await this.prisma.$transaction([
      this.prisma.userRequest.findMany({
        where,
        skip: needPagination ? skip : undefined,
        take: needPagination ? take : undefined,
        orderBy,
        select: {
          id: true,
          fileName: true,
          requestBody: true,
          status: true,
          forwardNumber: true,
        },
      }),
      this.prisma.userRequest.count({ where }),
    ]);

    // Fetch logs count per userRequestId
    const requestIds = records.map((r) => r.id);
    const logsCounts = await this.prisma.userRequestLog.groupBy({
      by: ['userRequestId'],
      where: {
        userRequestId: { in: requestIds },
        status: 'SUCCESS',
      },
      _count: { id: true },
    });

    const logCountMap = new Map(
      logsCounts.map((l) => [Number(l.userRequestId), l._count.id]),
    );

    // Map data
    const data: UserRequestReportDto[] = records.map((r) => {
      const body =
        typeof r.requestBody === 'string'
          ? JSON.parse(r.requestBody)
          : r.requestBody || {};

      return {
        id: r.id,
        fileName: r.fileName,
        forwardNumber: r.forwardNumber ?? null,
        totalNumber:
          (r.status === 'PROCESSED' && logCountMap.get(Number(r.id))) || 0,
        status: r.status,
      };
    });

    // Response with pagination
    return {
      responseCode: 200,
      success: true,
      message: 'User reports fetched successfully',
      extraData: {
        total,
        page: needPagination ? filters.page ?? 1 : 1,
        perPage: needPagination ? filters.perPage ?? 10 : total,
        totalPages: needPagination
          ? Math.ceil(total / (filters.perPage ?? 10))
          : 1,
      },
      data,
    };
  }

  /**
   * 
   * @param from_date 
   * @param to_date 
   * @returns 
   */
  async getUserFlowReport(from_date: string, to_date: string): Promise<UserFlowReportEntryDto[]> {
    return await this.prisma.$queryRawUnsafe<UserFlowReportEntryDto[]>(`
      SELECT
        DATE(u.created_at) AS date,
        COALESCE(bp.name, 'INCOMPLETE') AS packageName,
        COALESCE(up.status, 'INCOMPLETE') AS packageStatus,
        COUNT(*) AS count
      FROM users u
      LEFT JOIN user_packages up ON u.id = up.user_id
      LEFT JOIN selected_package sp ON u.id = sp.user_id AND up.user_id IS NULL
      LEFT JOIN billing_packages bp ON bp.id = COALESCE(up.package_id, sp.package_id)
      WHERE u.created_at BETWEEN '${from_date}' AND '${to_date}'
      GROUP BY DATE(u.created_at), bp.name, packageStatus
      ORDER BY DATE(u.created_at) ASC;
    `);
  }

}