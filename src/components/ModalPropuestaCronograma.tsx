import { useEffect, useState } from 'react';
import { creditApplicationsApi } from '../api/creditApplicationsApi';
import type { SchedulePreview } from '../api/creditApplicationsApi';
import { apiErrorMessage } from '../api/http';
import { useAuthStore } from '../stores/authStore';

type Props = { applicationCode: string; onClose: () => void };
type Result = { data: SchedulePreview; error: '' } | { data: null; error: string };

/** Presenta la distribucion estimada sin registrar operaciones ni fechas contractuales. */
export default function ModalPropuestaCronograma({ applicationCode, onClose }: Props) {
  const user = useAuthStore(state => state.user);
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    creditApplicationsApi.schedulePreview(applicationCode, controller.signal)
      .then(data => {
        if (!controller.signal.aborted && useAuthStore.getState().user === user)
          setResult({ data, error: '' });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && useAuthStore.getState().user === user)
          setResult({ data: null, error: apiErrorMessage(error) });
      });
    return () => controller.abort();
  }, [applicationCode, user, attempt]);

  const money = (amount: number, currency: 'PEN' | 'USD') =>
    new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(amount);
  const data = result?.data;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="schedule-preview-title" onClick={e => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div><h2 id="schedule-preview-title" className="text-xl font-bold">Propuesta de cronograma</h2>
            <p className="text-sm text-slate-600">Solicitud {data?.applicationNumber ?? ''}</p></div>
          <button type="button" onClick={onClose} className="rounded border px-3 py-1" aria-label="Cerrar propuesta">Cerrar</button>
        </div>
        <p role="note" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Propuesta referencial para revisión. No es un cronograma contractual, no crea un crédito ni registra pagos.
          Las fechas de vencimiento y otros cargos están pendientes de definición.
        </p>
        {!result && <p role="status" className="mt-5">Calculando propuesta…</p>}
        {result?.error && <div className="mt-5"><p role="alert" className="text-rose-700">{result.error}</p>
          <button type="button" className="mt-2 rounded border px-3 py-2" onClick={() => { setResult(null); setAttempt(value => value + 1); }}>Reintentar</button></div>}
        {data && <>
          <dl className="my-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-sm text-slate-500">Monto financiado</dt><dd className="font-semibold">{money(data.financedAmount, data.currency)}</dd></div>
            <div><dt className="text-sm text-slate-500">Tasa mensual</dt><dd className="font-semibold">{data.compensatoryInterestRate.toFixed(2)} %</dd></div>
            <div><dt className="text-sm text-slate-500">Interés estimado</dt><dd className="font-semibold">{money(data.totalInterest, data.currency)}</dd></div>
            <div><dt className="text-sm text-slate-500">Total estimado</dt><dd className="font-semibold">{money(data.totalAmount, data.currency)}</dd></div>
          </dl>
          <p className="mb-3 text-sm text-slate-600">El total considera solo capital e interés compensatorio. La última cuota puede variar por redondeo.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-right text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-3 text-left">Cuota</th>
                  <th className="p-3">Capital</th>
                  <th className="p-3">Interés</th>
                  <th className="p-3">Importe</th>
                  <th className="p-3">Capital restante</th>
                </tr>
              </thead>
              <tbody>{data.installments.map(row => <tr key={row.number} className="border-t">
                <td className="p-3 text-left">{row.number}</td>
                <td className="p-3">{money(row.principalAmount, data.currency)}</td>
                <td className="p-3">{money(row.interestAmount, data.currency)}</td>
                <td className="p-3 font-semibold">{money(row.amount, data.currency)}</td>
                <td className="p-3">{money(row.outstandingPrincipal, data.currency)}</td>
              </tr>
              )}
              </tbody>
            </table>
          </div>
        </>}
      </section>
    </div>
  );
}
