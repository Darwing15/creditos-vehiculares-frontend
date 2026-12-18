import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calculator, DollarSign, X } from 'lucide-react';
import { apiErrorMessage } from '../api/http';
import { creditLimitsQueryKey, settingsApi } from '../api/settingsApi';
import { customerApi } from '../api/customerApi';
import { vehicleApi } from '../api/vehicleApi';
import AmountInput from './AmountInput';
import PagedSelector from './PagedSelector';
import { amountValidation, formatAmount } from '../utils/amounts';
import type { CustomerOption, VehicleOption } from '../api/catalogApi';
import { creditApplicationsApi } from '../api/creditApplicationsApi';
import type { CreditSimulationResponse } from '../api/creditApplicationsApi';
import { useAuthStore } from '../stores/authStore';

interface Props { isOpen: boolean; onClose: () => void; onCreated: () => void }

const customerPage = (q: string, page: number, size: number, signal: AbortSignal) => customerApi.searchPage(q, page, size, signal);
const vehiclePage = (q: string, page: number, size: number, signal: AbortSignal) => vehicleApi.searchPage(q, 'AVAILABLE', '', page, size, signal);
const customerLabel = (c: CustomerOption) => `${c.fullName} (${c.documentType}: ${c.documentNumber})`;
const vehicleLabel = (v: VehicleOption) => `${v.brand} ${v.model} · S/ ${formatAmount(v.referencePrice)}`;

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
  const user = useAuthStore(state => state.user);
  const catalogKey = ['credit-application-catalogs', user?.id, user?.branchId] as const;
  const [customer, setCustomer] = useState<CustomerOption | null>(null);
  const [vehicle, setVehicle] = useState<VehicleOption | null>(null);
  const [down, setDown] = useState('');
  const [months, setMonths] = useState(6);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [simulationResult, setSimulationResult] = useState<SimulationResult | null>(null);
  const [simulationRevision, setSimulationRevision] = useState(0);

  const limitsQuery = useQuery({
    queryKey: [...creditLimitsQueryKey, user?.id, user?.branchId],
    queryFn: ({ signal }) => settingsApi.creditLimits(signal),
    enabled: user?.permissions.includes('credit-applications:create') === true,
    staleTime: 0,
    networkMode: 'always',
    retry: false,
    refetchOnWindowFocus: false,
  });
  const maxInstallments = limitsQuery.isSuccess && !limitsQuery.isFetching ? limitsQuery.data?.maxInstallments ?? null : null;
  const limitsError = !limitsQuery.isFetching && limitsQuery.error ? apiErrorMessage(limitsQuery.error) : '';
  if (maxInstallments !== null && months > maxInstallments) {
    setMonths(maxInstallments);
    setSimulationRevision(revision => revision + 1);
  }

  const vehiclePrice = vehicle?.referencePrice ?? 0;
  const downPayment = Number(down);
  const amount = Number.isFinite(vehiclePrice) && vehiclePrice > downPayment && !amountValidation(down, 0)
    ? vehiclePrice - downPayment
    : null;
  const canSimulate = maxInstallments !== null && months <= maxInstallments && down !== '' && amount !== null;

  useEffect(() => {
    if (!canSimulate) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      creditApplicationsApi.simulate({
        currency: 'PEN',
        vehiclePrice,
        downPayment,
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
  }, [canSimulate, vehiclePrice, downPayment, months, simulationRevision]);

  const currentResult = simulationResult?.revision === simulationRevision ? simulationResult : null;
  const simulation = canSimulate ? currentResult?.value ?? null : null;
  const simulationError = canSimulate ? currentResult?.error ?? '' : '';
  const simulationLoading = canSimulate && currentResult === null;
  const invalidateSimulation = () => setSimulationRevision(revision => revision + 1);

  const chooseVehicle = (selected: VehicleOption | null) => {
    invalidateSimulation();
    setVehicle(selected);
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
        vehiclePrice,
        downPayment,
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
          {limitsError && <div className="text-sm">
            <p role="alert" className="text-rose-700">{limitsError}</p>
            <button type="button" className="mt-2 rounded border px-3 py-1" onClick={() => void limitsQuery.refetch()}>
              Reintentar carga del plazo
            </button>
          </div>}
          <div className="grid gap-4 md:grid-cols-2">
            <PagedSelector label="Cliente solicitante" searchLabel="Buscar cliente" placeholder="Seleccionar cliente existente..."
              selected={customer} onSelect={setCustomer} getLabel={customerLabel} fetchPage={customerPage}
              queryKey={[...catalogKey, 'customers']} disabled={saving} />
            <PagedSelector label="Vehículo a financiar" searchLabel="Buscar vehículo disponible" placeholder="Seleccionar unidad disponible..."
              selected={vehicle} onSelect={chooseVehicle} getLabel={vehicleLabel} fetchPage={vehiclePage}
              queryKey={[...catalogKey, 'vehicles', 'AVAILABLE']} disabled={saving} />
          </div>
          <div className="grid gap-4 rounded-xl border bg-slate-50 p-4 sm:grid-cols-3">
            <label>Precio de venta (S/)
              <input readOnly value={vehicle ? formatAmount(vehiclePrice) : ''} className="mt-2 w-full rounded border bg-slate-100 p-2" />
            </label>
            <div>
              <label htmlFor="credit-down-payment">Cuota inicial (S/)</label>
              <div className="mt-2">
                <AmountInput id="credit-down-payment" required min={0} value={down}
                  onValueChange={value => { invalidateSimulation(); setDown(value); }} />
              </div>
            </div>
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
              <strong className="text-2xl text-emerald-700">{simulationLoading ? 'Calculando...' : simulation ? 'S/ ' + formatAmount(simulation.estimatedMonthlyInstallment) : '—'}</strong>
              <p className="text-xs text-slate-500">{amount === null ? '' : 'Monto a financiar: S/ ' + formatAmount(amount)}</p>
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
