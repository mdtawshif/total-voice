type InvoiceItem = {
  createdAt: Date;
  amount: string;
  transactionType: string;
  transactionFor: string;
  packageId: number;
};

type PackageItem = {
  id: number;
  name: string;
};

export async function generateInvoiceHtml(
  invoiceList: InvoiceItem[],
  packages: PackageItem[],
  period: { start: Date; end: Date }
): Promise<string> {
  const startDate = period.start.toDateString();
  const endDate = period.end.toDateString();

  const rows = invoiceList
    .map((invoice) => {
      const pkg = packages.find((p) => p.id === invoice.packageId);
      return `
        <tr>
          <td>${new Date(invoice.createdAt).toLocaleDateString()}</td>
          <td>$${invoice.amount}</td>
          <td>${invoice.transactionType}</td>
          <td>${invoice.transactionFor}</td>
          <td>${pkg?.name || '-'}</td>
        </tr>`;
    })
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="UTF-8" />
        <title>Invoice List</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 20px;
            font-size: 14px;
          }
          h1 {
            font-size: 20px;
            margin-bottom: 10px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 15px;
          }
          th, td {
            border: 1px solid #ddd;
            padding: 8px;
            text-align: left;
          }
          th {
            background-color: #f4f4f4;
          }
        </style>
      </head>
      <body>
        <h1>Invoice List</h1>
        <p><strong>Period:</strong> ${startDate} – ${endDate}</p>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Amount</th>
              <th>Type</th>
              <th>For</th>
              <th>Package</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </body>
    </html>
  `;
}
