import type { JSX } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import {
  DollarSign,
  Users,
  AlertCircle,
  TrendingUp,
  Download
} from 'lucide-react';

// Datos simulados de los ultimos 6 meses
const data = [
  { name: 'Ene', ventas: 4000 },
  { name: 'Feb', ventas: 3000 },
  { name: 'Mar', ventas: 5000 },
  { name: 'Abr', ventas: 2780 },
  { name: 'May', ventas: 6890 },
  { name: 'Jun', ventas: 4390 },
];

export default function Dashboard() {
  return (
    <div className="p-6 space-y-6">
      {/* Encabezado con Boton de Exportacion */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Panel de Control</h1>
          <p className="text-slate-500">Bienvenido al sistema de gestión de créditos vehiculares</p>
        </div>
        <button type="button" disabled title="No disponible en demostración"
          className="bg-white text-slate-700 border border-slate-200 px-4 py-2 rounded-lg flex items-center gap-2 font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">
          <Download size={18} className="text-slate-500" /> Exportar Reporte
        </button>
      </div>

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <KPICard title="Créditos Activos" value="124" icon={<Users className="text-blue-600" />} />
        <KPICard title="Ingresos del Mes" value="S/ 45,200" icon={<DollarSign className="text-emerald-600" />} />
        <KPICard title="Cuotas en Mora" value="8" icon={<AlertCircle className="text-red-600" />} />
        <KPICard title="Ventas Totales" value="210" icon={<TrendingUp className="text-purple-600" />} />
      </div>

      {/* Gráfico y Actividad Reciente */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="font-bold text-slate-800 mb-6">Evolución de Ventas (S/)</h2>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} stroke="#94a3b8" fontSize={12} />
                <YAxis axisLine={false} tickLine={false} stroke="#94a3b8" fontSize={12} />
                <Tooltip cursor={{ fill: '#f8fafc' }} />
                <Bar dataKey="ventas" radius={[4, 4, 0, 0]}>
                  {data.map((_entry, index) => (
                    <Cell key={`cell-${index}`} fill={index === data.length - 1 ? '#059669' : '#cbd5e1'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="font-bold text-slate-800 mb-4">Últimas Cobranzas</h2>
            <div className="space-y-3">
              <ActividadItem nombre="Juan Pérez" monto="S/ 850" fecha="Hoy, 04:30 PM" />
              <ActividadItem nombre="María López" monto="S/ 1,200" fecha="Ayer, 11:15 AM" />
              <ActividadItem nombre="Carlos Ruiz" monto="S/ 950" fecha="Ayer, 09:00 AM" />
            </div>
          </div>
          <button type="button" disabled title="No disponible en demostración" className="w-full text-center text-sm font-medium text-emerald-600 mt-4 pt-3 border-t border-slate-100 disabled:opacity-50 disabled:cursor-not-allowed">
            Ver todas las transacciones
          </button>
        </div>
      </div>
    </div>
  );
}

function KPICard({ title, value, icon }: { title: string, value: string, icon: JSX.Element }) {
  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
      <div className="p-3 bg-slate-50 rounded-lg">{icon}</div>
      <div>
        <p className="text-sm text-slate-500 font-medium">{title}</p>
        <h3 className="text-2xl font-bold text-slate-800 mt-0.5">{value}</h3>
      </div>
    </div>
  );
}

function ActividadItem({ nombre, monto, fecha }: { nombre: string, monto: string, fecha: string }) {
  return (
    <div className="flex justify-between items-center py-2.5 border-b border-slate-50 last:border-0">
      <div>
        <p className="text-sm font-semibold text-slate-800">{nombre}</p>
        <p className="text-xs text-slate-400 mt-0.5">{fecha}</p>
      </div>
      <span className="text-sm font-bold text-emerald-600 bg-emerald-50 px-2 py-1 rounded-lg">{monto}</span>
    </div>
  );
}