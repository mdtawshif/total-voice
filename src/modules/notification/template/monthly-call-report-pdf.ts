export const generateMonthlyCallReportHtml = (
  summary: {
    totalCalls: number;
    talkTime: string;
  },
  details: {
    callDate: Date;
    callerSource: string;
    virtualNumber: string;
    forwardNumber?: string;
    callDurationSec: number;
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
  <title>Monthly Call Summary</title>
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
      color: #007bff;
    }
    h2 {
      font-size: 18px;
      margin-bottom: 8px;
      color: #333;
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
    <h1>📞 Monthly Call Summary</h1>
    <p><strong>Report Period:</strong> ${period.start.toDateString()} – ${period.end.toDateString()}</p>
    <table class="summary-table">
      <tr><td><strong>Total Calls:</strong></td><td>${summary.totalCalls}</td></tr>
      <tr><td><strong>Total Talk Time:</strong></td><td>${summary.talkTime}</td></tr>
    </table>
  </div>

  <div class="section">
    <h2>📋 Top 10 Calls</h2>
    <table class="call-table">
      <thead>
        <tr>
          <th>#</th>
          <th>Call Date</th>
          <th>Caller</th>
          <th>Virtual Number</th>
          <th>Duration (sec)</th>
        </tr>
      </thead>
      <tbody>
        ${details.slice(0, 10).map((item, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>${new Date(item.callDate).toLocaleString('en-US', { timeZone: 'UTC' })}</td>
            <td>${item.callerSource || '-'}</td>
            <td>${item.virtualNumber}</td>
            <td>${item.callDurationSec}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  </div>

  <p style="margin-top: 40px;">Regards,<br><strong>Call Report System</strong></p>
</body>
</html>
`;
};
