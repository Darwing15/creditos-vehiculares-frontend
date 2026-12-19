import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { creditApplicationsApi } from '../api/creditApplicationsApi';
import type { FormalizedCredit } from '../api/creditApplicationsApi';
import { apiErrorMessage } from '../api/http';
import { useAuthStore } from '../stores/authStore';
import { useQueryClient } from '@tanstack/react-query';
import { formatCreditDueDate } from '../utils/creditDates';
import CreditBillingPreviewPanel from './CreditBillingPreviewPanel';
import CreditContractsPanel from './CreditContractsPanel';
import './creditSchedulePrint.css';

type Props = { code: string; mode: 'formalize' | 'view'; onClose: () => void };

/** Permite probar la formalizacion o consultar el credito guardado. */
export default function ModalFormalizarCredito({ code, mode, onClose }: Props) {
  const queryClient = useQueryClient();
  const user = useAuthStore(state => state.user);
  const [contractsOpen, setContractsOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const canReadCreditDocuments = ['credit-applications:read', 'customers:read', 'vehicles:read']
    .every(permission => user?.permissions.includes(permission));
  const [signedAt, setSignedAt] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [credit, setCredit] = useState<FormalizedCredit | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(mode === 'view');
  const inFlight = useRef(false);

  useEffect(() => {
    if (mode !== 'view') return;
    const controller = new AbortController();
    creditApplicationsApi.getFormalizedCredit(code, controller.signal).then(data => {
      if (!controller.signal.aborted && useAuthStore.getState().user === user)
        setCredit(data);
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted && useAuthStore.getState().user === user)
        setError(apiErrorMessage(failure));
    }).finally(() => {
      if (!controller.signal.aborted)
        setLoading(false);
    });
    return () => controller.abort();
  }, [code, mode, user]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !confirmed || !signedAt || !dueDate) return;
    const signed = new Date(signedAt);
    if (Number.isNaN(signed.getTime())) {
      setError('Ingresa una fecha y hora de firma válidas.');
      return;
    }
    inFlight.current = true; setSaving(true); setError('');
    try {
      const result = await creditApplicationsApi.formalize(code, signed.toISOString(), dueDate);
      if (user && useAuthStore.getState().user === user) {
        setCredit(result);
        void queryClient.invalidateQueries({ queryKey: ['collections', user.id, user.branchId, 'upcoming'] });
      }
    } catch (failure) {
      if (useAuthStore.getState().user === user)
        setError(apiErrorMessage(failure));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }
  const money = (amount: number) => new Intl.NumberFormat('es-PE', { style: 'currency', currency: credit?.currency ?? 'PEN' }).format(amount);
  const canPrint = !!credit && credit.installments.length > 0 && credit.installments.every(row => formatCreditDueDate(row.dueDate) !== null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="formalization-title" className="max-h-[90vh] w-full max-w-4xl overflow-auto rounded-xl bg-white p-6">
        <div className="flex justify-between gap-3"><h2 id="formalization-title" className="text-xl font-bold">{credit ? 'Crédito y cronograma' : mode === 'view' ? 'Consultar crédito' : 'Formalizar crédito de prueba'}</h2>
          <button type="button" disabled={saving} onClick={onClose} className="rounded border px-3 py-1">Cerrar</button></div>
        <p role="note" className="my-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm">Entorno de prueba: se guarda una mora provisional de 1 % diario y no se consideran feriados. Valida el contrato y el calendario antes de usar este flujo con operaciones reales.</p>
        {loading && <p role="status">Consultando crédito…</p>}
        {error && <p role="alert" className="my-3 text-rose-700">{error} Si la respuesta se perdió, consulta el crédito guardado antes de volver a intentar.</p>}
        {canReadCreditDocuments && <div className="mb-4 space-y-3">
          <button type="button" aria-expanded={contractsOpen} onClick={() => setContractsOpen(value => !value)}
            className="rounded border border-slate-300 px-3 py-2 text-sm">
            {contractsOpen ? 'Ocultar contratos' : mode === 'formalize' && !credit ? 'Preparar y archivar contratos' : 'Ver contratos'}
          </button>
          {contractsOpen && <CreditContractsPanel code={code}
            canWrite={mode === 'formalize' && !credit && (user?.permissions.includes('credit-applications:resolve') ?? false)} />}
        </div>}
        {!credit && mode === 'formalize' && <form onSubmit={submit} className="space-y-4">
          <label className="block">Fecha y hora de firma (zona horaria del equipo)<input required type="datetime-local" value={signedAt} onChange={e => setSignedAt(e.target.value)} className="mt-1 block rounded border p-2" /></label>
          <label className="block">Primera fecha de vencimiento<input required type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="mt-1 block rounded border p-2" /></label>
          <label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Confirmo que el contrato fue firmado y que revisé las condiciones y el cronograma propuesto.</label>
          <button disabled={!confirmed || saving} className="rounded bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">{saving ? 'Guardando…' : 'Crear crédito y cronograma'}</button>
        </form>}
        {credit && <><p className="mb-4">Crédito <strong>{credit.creditNumber}</strong> · {money(credit.financedAmount)} · {credit.installments.length} cuotas · Mora diaria registrada {credit.moratoryInterestRate.toFixed(2)} %</p>
          {canReadCreditDocuments && <div className="mb-4 space-y-3">
            <button type="button" aria-expanded={billingOpen} onClick={() => setBillingOpen(open => !open)}
              className="rounded border border-slate-300 px-3 py-2 text-sm">
              {billingOpen ? 'Ocultar borrador de comprobante' : 'Preparar comprobante'}
            </button>
            {billingOpen && <CreditBillingPreviewPanel key={credit.creditCode} creditCode={credit.creditCode}
              canSave={user?.permissions.includes('credit-applications:resolve') ?? false} />}
          </div>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-right text-sm">
              <thead className="bg-slate-50"><tr>
                <th className="p-2 text-left">Cuota</th>
                <th className="p-2">Vencimiento</th>
                <th className="p-2">Capital</th>
                <th className="p-2">Interés</th>
                <th className="p-2">Importe</th>
                <th className="p-2">Saldo de cuota</th>
              </tr>
              </thead>
              <tbody>{credit.installments.map(row => <tr key={row.number} className="border-t">
                <td className="p-2 text-left">{row.number}</td>
                <td className="p-2">{formatCreditDueDate(row.dueDate) ?? 'Fecha no disponible'}</td>
                <td className="p-2">{money(row.principalAmount)}</td>
                <td className="p-2">{money(row.interestAmount)}</td>
                <td className="p-2">{money(row.amount)}</td>
                <td className="p-2">{money(row.balance)}</td>
              </tr>
              )}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-slate-600">El saldo contractual excluye intereses moratorios.</p>
          {!canPrint && <p role="alert" className="mt-2 text-sm text-rose-700">No se puede imprimir: revisa las fechas del cronograma.</p>}
          <button type="button" disabled={!canPrint} onClick={() => window.print()} className="mt-4 rounded border px-4 py-2 disabled:opacity-50">Imprimir cronograma</button>
          {createPortal(<div className="credit-schedule-print-root" aria-hidden="true">
            <h1>Crédito y cronograma de prueba</h1>
            <p>Crédito {credit.creditNumber} · Monto financiado {money(credit.financedAmount)} · {credit.installments.length} cuotas</p>
            <p>Mora diaria registrada: {credit.moratoryInterestRate.toFixed(2)} %. No se consideran feriados. Valida el contrato y el calendario antes de usar con operaciones reales.</p>
            <table><thead><tr><th>Cuota</th><th>Vencimiento</th><th>Capital</th><th>Interés</th><th>Importe</th><th>Saldo de cuota</th></tr></thead>
              <tbody>{credit.installments.map(row => <tr key={row.number}><td>{row.number}</td><td>{formatCreditDueDate(row.dueDate) ?? 'Fecha no disponible'}</td>
                <td>{money(row.principalAmount)}</td><td>{money(row.interestAmount)}</td><td>{money(row.amount)}</td><td>{money(row.balance)}</td></tr>)}</tbody>
            </table>
            <p>El saldo contractual excluye intereses moratorios.</p>
          </div>, document.body)}</>}
      </section>
    </div>
  );
}
