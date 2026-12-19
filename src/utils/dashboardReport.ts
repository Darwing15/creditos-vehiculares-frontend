import type { DashboardSummary } from '../api/dashboardApi';

function csvCell(value: string | number): string {
    if (typeof value === 'number') return String(value);
    const text = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + text.replaceAll('"', '""') + '"';
}

/**
 * Descarga los indicadores autorizados y los tres pagos recientes de la vista.
 * @author DarwinG
 */
export function downloadDashboardReport(summary: DashboardSummary, branchName: string): void {
    const rows: (string | number)[][] = [
        ['Sucursal', 'Indicador', 'Fecha', 'Moneda', 'Valor', 'Código de pago'],
    ];
    const { date, credit, collections } = summary;
    if (credit) {
        rows.push(
            [branchName, 'Créditos activos', date, '', credit.activeCredits, ''],
            [branchName, 'Ventas totales', date, '', credit.totalSales, ''],
        );
        for (const sale of credit.monthlySales) {
            rows.push(
                [branchName, 'Ventas del mes', sale.month, 'PEN', sale.pen, ''],
                [branchName, 'Ventas del mes', sale.month, 'USD', sale.usd, ''],
            );
        }
    }
    if (collections) {
        rows.push([branchName, 'Cuotas en mora', date, '', collections.overdueInstallments, '']);
        const income = collections.monthlyIncome.length
            ? collections.monthlyIncome : [{ currency: 'PEN', amount: 0 }];
        for (const { currency, amount } of income) {
            rows.push([branchName, 'Ingresos del mes', date, currency, amount, '']);
        }
        for (const payment of collections.recentPayments) {
            rows.push([payment.branchName ?? branchName, 'Cobranza reciente', payment.paidAt, payment.currency, payment.amount, payment.code]);
        }
    }

    const csv = rows.map(row => row.map(csvCell).join(',')).join('\r\n');
    const file = new Blob(['\uFEFF', csv, '\r\n'], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = href;
    link.download = 'dashboard-' + date + '.csv';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}
