/** 
 * Alta y edicion de la misma identidad; no cambia documento ni sucursal. 
 * @author DarwinG 
 */
import CatalogFormDialog from './CatalogFormDialog';
import type { CatalogDialogProps, FieldSpec, FormValues } from './CatalogFormDialog';
import { customerApi } from '../api/customerApi';
import type { CreateCustomer } from '../api/customerApi';
import type { FormLookup } from '../hooks/useFormLookup';
import { customerDocumentPattern, normalizeCustomerDocument } from '../utils/customerDocument';

const documentLength = (values: FormValues) => values.documentType === 'CE' ? 15 : 8;

const fields: readonly FieldSpec[] = [
  { name: 'documentType', label: 'Tipo de documento', choices: ['DNI', 'CE'], required: true, immutable: true, resetFieldsOnChange: ['documentNumber', 'fullName'] },
  { name: 'fullName', label: 'Nombre completo', maxLength: 150, required: true, uppercase: true },
  {
    name: 'documentNumber', resetFieldsOnChange: ['fullName'], label: 'Número de documento', maxLength: documentLength,
    minLength: values => values.documentType === 'CE' ? 1 : 8, required: true, immutable: true,
    inputMode: values => values.documentType === 'CE' ? 'text' : 'numeric',
    hint: values => values.documentType === 'CE' ? 'De 1 a 15 letras o números, sin espacios ni guiones.' : 'Exactamente 8 dígitos.',
    pattern: values => customerDocumentPattern(values.documentType),
    normalizeInput: (value, values) => normalizeCustomerDocument(value, values.documentType)
  },
  { name: 'phone', label: 'Teléfono', maxLength: 20, required: false },
  { name: 'email', label: 'Correo electrónico', maxLength: 120, required: false, type: 'email' },
  { name: 'occupation', label: 'Ocupación', maxLength: 150, required: false, uppercase: true },
  { name: 'address', label: 'Dirección', maxLength: 255, required: false, uppercase: true },
  { name: 'mapReference', label: 'Referencia de ubicación', maxLength: 255, required: false, uppercase: true },
  { name: 'monthlyIncome', label: 'Ingreso mensual declarado', type: 'amount', min: 0, max: 9999999999.99, step: '0.01' }
];

const dniLookup: FormLookup = {
  key: values => values.documentType === 'DNI' && /^[0-9]{8}$/.test(values.documentNumber)
    ? values.documentNumber : null,
  resolve: async (documentNumber, signal) => {
    const result = await customerApi.lookupDni(documentNumber, signal);
    return { fullName: result.fullName };
  },
  successMessage: 'Consulta completada. Revisa el nombre antes de guardar.',
};

const optional = (value: string): string | null => value.trim() || null;

async function load(code: string) {
  const detail = await customerApi.get(code);
  return {
    revision: detail.revision,
    values: Object.fromEntries(fields.map(field => [field.name, String(detail[field.name as keyof CreateCustomer] ?? '')]))
  };
}

async function save(values: FormValues, revision: string | null, code: string | null) {
  const profile = {
    fullName: values.fullName.trim(),
    phone: optional(values.phone),
    email: optional(values.email),
    occupation: optional(values.occupation),
    monthlyIncome: values.monthlyIncome === '' ? null : Number(values.monthlyIncome),
    address: optional(values.address),
    mapReference: optional(values.mapReference),
  };

  if (code && revision)
    return customerApi.update(code, { ...profile, expectedRevision: revision });

  return customerApi.create({ ...profile, documentType: values.documentType === 'CE' ? 'CE' : 'DNI', documentNumber: values.documentNumber.trim() });
}
export default function ModalNuevoCliente(props: CatalogDialogProps) {
  return <CatalogFormDialog {...props} title="cliente" module="customers" fields={fields} load={load} save={save} lookup={dniLookup}
    note="El DNI consulta el nombre al completar 8 dígitos. El CE admite de 1 a 15 letras o números y requiere nombre manual. Revisa el nombre antes de guardar. El documento se conserva al editar; el ingreso mensual es declarado." />;
}
