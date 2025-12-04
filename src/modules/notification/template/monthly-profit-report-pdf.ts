export const generateProfitReportHtml = (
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
  <title>Monthly Profit Report</title>
  <style>
    body {
      font-family: Helvetica, Arial, sans-serif;
      padding: 30px;
      font-size: 14px;
    }
    h1 {
      font-size: 20px;
      margin-bottom: 10px;
    }
    .section {
      margin-bottom: 30px;
    }
    .table {
      width: 100%;
      border-collapse: collapse;
    }
    .table th, .table td {
      border: 1px solid #ccc;
      padding: 8px;
      text-align: left;
      font-size: 13px;
    }
    .table th {
      background-color: #f3f3f3;
    }
  </style>
</head>
<body>
  <div class="section">
    <h1>Monthly Profit Report</h1>
    <p><strong>Report Period:</strong> ${period.start.toDateString()} – ${period.end.toDateString()}</p>
    <p><strong>Total Calls:</strong> ${summary.totalCalls}</p>
    <p><strong>Talk Time:</strong> ${summary.talkTime}</p>
    <p><strong>Total Revenue:</strong> $${summary.totalRevenue.toFixed(2)}</p>
    <p><strong>Total Cost:</strong> $${summary.totalCost.toFixed(2)}</p>
    <p><strong>Total Profit:</strong> $${summary.totalProfit.toFixed(2)}</p>
  </div>

  <div class="section">
    <h1>Top 10 Calls</h1>
    <table class="table">
      <thead>
        <tr>
          <th>#</th>
          <th>Date</th>
          <th>Virtual Number</th>
          <th>Duration (sec)</th>
          <th>Revenue</th>
          <th>Cost</th>
        </tr>
      </thead>
      <tbody>
        ${details.slice(0, 10).map((item, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${new Date(item.callDate).toLocaleDateString()}</td>
            <td>${item.callDestination}</td>
            <td>${item.callDurationSec}</td>
            <td>$${Number(item.revenue).toFixed(2)}</td>
            <td>$${Number(item.amount).toFixed(2)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  </div>
</body>
</html>
`;
};
