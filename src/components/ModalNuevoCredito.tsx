import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Calculator, DollarSign, X } from 'lucide-react';
import { apiErrorMessage } from '../api/http';
import { settingsApi } from '../api/settingsApi';
import { customerApi } from '../api/customerApi';
import { vehicleApi } from '../api/vehicleApi';
import PagedSelector from './PagedSelector';
import type { CustomerOption, VehicleOption } from '../api/catalogApi';
import { creditApplicationsApi } from '../api/creditApplicationsApi';
import type { CreditSimulationResponse } from '../api/creditApplicationsApi';

interface Props { isOpen: boolean; onClose: () => void; onCreated: () => void }

const customerPage = (q: string, page: number, size: number, signal: AbortSignal) => customerApi.searchPage(q, page, size, signal);
const vehiclePage = (q: string, page: number, size: number, signal: AbortSignal) => vehicleApi.searchPage(q, 'AVAILABLE', '', page, size, signal);
const customerLabel = (c: CustomerOption) => `${c.fullName} (${c.documentType}: ${c.documentNumber})`;
const vehicleLabel = (v: VehicleOption) => `${v.brand} ${v.model} · S/ ${v.referencePrice.toFixed(2)}`;

/** 
 * Registra una solicitud usando catalogos de la sucursal autenticada y
 * presenta la simulacion financiera del dominio.
 * @author DarwinG 
 */
export default function ModalNuevoCredito({ isOpen, onClose, onCreated }: Props) {
  if (!isOpen) return null;
  return <CreditoDialog onClose={onClose} onCreated={onCreated} />;
}

type SimulationResult =
  | { revision: number; value: CreditSimulationResponse; error: '' }
  | { revision: number; value: null; error: string };

function CreditoDialog({ onClose, onCreated }: Omit<Props, 'isOpen'>) {
  const [customer, setCustomer] = useState<CustomerOption | null>(null);
  const [vehicle, setVehicle] = useState<VehicleOption | null>(null);
  const [price, setPrice] = useState(''), [down, setDown] = useState(''), [months, setMonths] = useState(6);
  const [limits, setLimits] = useState<{ max: number; error: '' } | { max: null; error: string } | null>(null);
  const [limitRequest, setLimitRequest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [simulationResult, setSimulationResult] = useState<SimulationResult | null>(null);
  const [simulationRevision, setSimulationRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    settingsApi.creditLimits(controller.signal)
      .then(({ maxInstallments }) => {
        if (!controller.signal.aborted) {
          setMonths(term => Math.min(term, maxInstallments));
          setLimits({ max: maxInstallments, error: '' });
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setLimits({ max: null, error: apiErrorMessage(reason) });
      });
    return () => controller.abort();
  }, [limitRequest]);

  const maxInstallments = limits?.max ?? null;

  useEffect(() => {
    if (maxInstallments === null || months > maxInstallments || price.trim() === '' || down.trim() === '') return;
    const p = Number(price), d = Number(down);
    if (!Number.isFinite(p) || !Number.isFinite(d) || p <= 0 || d < 0 || d >= p) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      creditApplicationsApi.simulate({
        currency: 'PEN',
        vehiclePrice: p,
        downPayment: d,
        installmentCount: months
      })
        .then(value => {
          if (!cancelled)
            setSimulationResult({
              revision: simulationRevision,
              value,
              error: ''
            });
        })
        .catch((reason: unknown) => {
          if (!cancelled)
            setSimulationResult({
              revision: simulationRevision,
              value: null,
              error: apiErrorMessage(reason)
            });
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [price, down, months, simulationRevision, maxInstallments]);

  const p = Number(price), d = Number(down);
  const canSimulate = maxInstallments !== null && months <= maxInstallments && price.trim() !== '' && down.trim() !== '' &&
    Number.isFinite(p) && Number.isFinite(d) && p > 0 && d >= 0 && d < p;
  const currentResult = simulationResult?.revision === simulationRevision ? simulationResult : null;
  const simulation = canSimulate ? currentResult?.value ?? null : null;
  const simulationError = canSimulate ? currentResult?.error ?? '' : '';
  const simulationLoading = canSimulate && currentResult === null;
  const invalidateSimulation = () => setSimulationRevision(revision => revision + 1);

  const amount = useMemo(() => {
    const p = Number(price), d = Number(down);
    return Number.isFinite(p) && Number.isFinite(d) && p > d && d >= 0 ? p - d : null;
  }, [price, down]);

  const chooseVehicle = (selected: VehicleOption | null) => {
    invalidateSimulation();
    setVehicle(selected);
    setPrice(selected ? String(selected.referencePrice) : '');
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (saving || simulationLoading || !simulation || !customer || !vehicle || amount === null) return;
    setSaving(true);
    setError('');
    try {
      await creditApplicationsApi.create({
        customerId: customer.id,
        vehicleId: vehicle.id,
        currency: 'PEN',
        vehiclePrice: Number(price),
        downPayment: Number(down),
        installmentCount: months
      });
      onCreated();
      onClose();
    } catch (reason) {
      setError(apiErrorMessage(reason));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="credit-dialog-title" className="max-h-[calc(100dvh-2rem)] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl">
        <div className="flex justify-between border-b bg-slate-50 px-6 py-4">
          <div className="flex gap-2"><Calculator className="text-emerald-600" />
            <h2 id="credit-dialog-title" className="font-bold">Simulación y Evaluación de Crédito</h2>
          </div>
          <button disabled={saving} onClick={onClose} aria-label="Cerrar"><X /></button>
        </div>
        <form className="space-y-6 p-6" onSubmit={submit}>
          {error && error !== simulationError && <p role="alert" className="rounded bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
          {limits?.error && <div className="text-sm">
            <p role="alert" className="text-rose-700">{limits.error}</p>
            <button type="button" className="mt-2 rounded border px-3 py-1" onClick={() => { setLimits(null); setLimitRequest(value => value + 1); }}>
              Reintentar carga del plazo
            </button>
          </div>}
          <div className="grid gap-4 md:grid-cols-2">
            <PagedSelector label="Cliente solicitante" searchLabel="Buscar cliente" placeholder="Seleccionar cliente existente..."
              selected={customer} onSelect={setCustomer} getLabel={customerLabel} fetchPage={customerPage} disabled={saving} />
            <PagedSelector label="Vehículo a financiar" searchLabel="Buscar vehículo disponible" placeholder="Seleccionar unidad disponible..."
              selected={vehicle} onSelect={chooseVehicle} getLabel={vehicleLabel} fetchPage={vehiclePage} disabled={saving} />
          </div>
          <div className="grid gap-4 rounded-xl border bg-slate-50 p-4 sm:grid-cols-3">
            <label>Precio de venta (S/)
              <input required readOnly type="number" min="0.01" step="0.01" value={price} className="mt-2 w-full rounded border bg-slate-100 p-2" />
            </label>
            <label>Cuota inicial (S/)
              <input required type="number" min="0" step="0.01" value={down} onChange={e => { invalidateSimulation(); setDown(e.target.value); }} className="mt-2 w-full rounded border p-2" />
            </label>
            <label>Plazo
              <select disabled={maxInstallments === null} value={maxInstallments === null ? '' : months} onChange={e => { invalidateSimulation(); setMonths(Number(e.target.value)); }} className="mt-2 w-full rounded border p-2">
                {maxInstallments === null && <option value="">Plazo no disponible</option>}
                {Array.from({ length: maxInstallments ?? 0 }, (_, index) => index + 1).map(term => <option key={term} value={term}>{term} {term === 1 ? "mes" : "meses"}</option>)}
              </select>
            </label>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 p-4">
            <div className="flex items-center gap-3"><DollarSign /><div><b>Cuota mensual estimada</b>
              <p className="text-xs text-slate-500">{simulation ? 'Tasa compensatoria mensual ' + simulation.compensatoryInterestRate.toFixed(2) + '% · La última cuota puede diferir por redondeo' : 'Calculada con las reglas financieras del servidor'}</p>
            </div></div>
            <div className="text-right">
              <strong className="text-2xl text-emerald-700">{simulationLoading ? 'Calculando...' : simulation ? 'S/ ' + simulation.estimatedMonthlyInstallment.toFixed(2) : '—'}</strong>
              <p className="text-xs text-slate-500">{amount === null ? '' : 'Monto a financiar: S/ ' + amount.toFixed(2)}</p>
            </div>
          </div>
          {simulationError && <p role="alert" className="text-sm text-rose-700">{simulationError}</p>}
          <div className="flex justify-end gap-3 border-t pt-3">
            <button type="button" disabled={saving} onClick={onClose} className="rounded border px-4 py-2">Cancelar</button>
            <button disabled={saving || simulationLoading || !simulation || !customer || !vehicle || amount === null} className="rounded bg-emerald-600 px-4 py-2 text-white disabled:opacity-50">{saving ? 'Registrando...' : 'Registrar solicitud'}</button>
          </div>
        </form>
      </div>
    </div >
  );
}