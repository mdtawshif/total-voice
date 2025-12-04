export const generateWeeklyProfitReportHtml = (
  summary: {
    totalCalls: number;
    talkTime: string;
    totalRevenue: number;
    totalCost: number;
    totalProfit: number;
  },
  details: {
    callDate: Date;
    callDestination: string;
    callDurationSec: number;
    revenue: number;
    amount: number;
  }[],
  period: {
    start: Date;
    end: Date;
  }
): string => {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Weekly Profit Report</title>
  <style>
    body {
      font-family: Helvetica, Arial, sans-serif;
      padding: 30px;
      font-size: 14px;
      color: #333;
      background: #fff;
    }
    h1 {
      font-size: 22px;
      margin-bottom: 10px;
      color: #28a745;
    }
    h2 {
      font-size: 18px;
      margin-bottom: 8px;
      color: #007bff;
    }
    .section {
      margin-bottom: 30px;
    }
    .summary-table, .call-table {
      width: 100%;
      border-collapse: collapse;
    }
    .summary-table td {
      padding: 6px 10px;
    }
    .call-table th, .call-table td {
      border: 1px solid #ccc;
      padding: 8px;
      text-align: left;
      font-size: 13px;
    }
    .call-table th {
      background-color: #f3f3f3;
    }
  </style>
</head>
<body>
  <div class="section">
    <h1>💰 Weekly Profit Report</h1>
    <p><strong>Period:</strong> ${period.start.toDateString()} – ${period.end.toDateString()}</p>
    <table class="summary-table">
      <tr><td><strong>Total Calls:</strong></td><td>${summary.totalCalls}</td></tr>
      <tr><td><strong>Talk Time:</strong></td><td>${summary.talkTime}</td></tr>
      <tr><td><strong>Total Revenue:</strong></td><td style="color: green;">$${summary.totalRevenue.toFixed(2)}</td></tr>
      <tr><td><strong>Total Cost:</strong></td><td style="color: red;">$${summary.totalCost.toFixed(2)}</td></tr>
      <tr><td><strong>Total Profit:</strong></td><td style="color: #007bff;">$${summary.totalProfit.toFixed(2)}</td></tr>
    </table>
  </div>

  <div class="section">
    <h2>📋 Top 10 Call Entries</h2>
    <table class="call-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Date</th>
          <th>Virtual Number</th>
          <th>Duration (sec)</th>
          <th>Revenue ($)</th>
          <th>Cost ($)</th>
        </tr>
      </thead>
      <tbody>
        ${details.slice(0, 10).map((item, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${new Date(item.callDate).toLocaleDateString()}</td>
            <td>${item.callDestination}</td>
            <td>${item.callDurationSec}</td>
            <td>$${item.revenue.toFixed(2)}</td>
            <td>$${item.amount.toFixed(2)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  </div>

  <p style="margin-top: 40px;">Regards,<br><strong>Profit Report System</strong></p>
</body>
</html>
`;
};
