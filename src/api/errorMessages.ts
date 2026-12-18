/**
 * Presentacion en espanol del contrato de errores. Los mensajes tecnicos
 * del servidor nunca se interpolan en la interfaz.
 * @author DarwinG
 */
export const ERROR_MESSAGES = {
    IDENTITY_DOCUMENT_INVALID: 'El DNI debe tener exactamente ocho dígitos.',
    IDENTITY_NOT_FOUND: 'No se encontraron datos para este documento. Verifica el número.',
    IDENTITY_LOOKUP_DISABLED: 'La consulta de documentos no está habilitada. Puedes ingresar el nombre manualmente.',
    IDENTITY_RATE_LIMITED: 'Espera un momento antes de volver a consultar el documento.',
    IDENTITY_QUOTA_EXHAUSTED: 'Se alcanzó el límite de consultas. Puedes ingresar el nombre manualmente.',
    IDENTITY_PROVIDER_UNAVAILABLE: 'No se pudo consultar el documento. Puedes reintentar o ingresar el nombre manualmente.',
    IDENTITY_PROVIDER_TIMEOUT: 'La consulta del documento tardó demasiado. Puedes reintentar o ingresar el nombre manualmente.',
    IDENTITY_PROVIDER_INVALID_RESPONSE: 'No se pudieron validar los datos de la consulta. Ingresa el nombre manualmente.',
    USER_NOT_FOUND: 'No se encontró el usuario.',
    USER_ALREADY_EXISTS: 'Ya existe un usuario con ese correo electrónico.',
    USER_INACTIVE: 'El usuario está inactivo. Consulta con el administrador.',
    INVALID_CREDENTIALS: 'Correo electrónico o contraseña incorrectos.',
    ROLE_NOT_FOUND: 'No se encontró el rol.',
    ROLE_ALREADY_EXISTS: 'Ya existe un rol con ese nombre.',
    ROLE_IN_USE: 'El rol tiene usuarios asignados y no puede desactivarse.',
    BRANCH_NOT_FOUND: 'No se encontró la sucursal.',
    BRANCH_ALREADY_EXISTS: 'Ya existe una sucursal con ese código.',
    BRANCH_IN_USE: 'La sucursal tiene registros asociados y no puede desactivarse.',
    BRANCH_INACTIVE: 'La sucursal está inactiva. Consulta con el administrador.',
    ACCOUNT_DISABLED: 'La cuenta no está habilitada. Consulta con el administrador.',
    NEW_PASSWORD_MUST_BE_DIFFERENT: 'La nueva contraseña debe ser diferente de la actual.',
    PASSWORD_RESET_TOKEN_INVALID: 'El enlace es inválido, venció o ya se utilizó. Solicita un enlace nuevo.',
    INVALID_PERMISSION: 'Uno de los permisos seleccionados no es válido.',
    LAST_SECURITY_ADMIN_REQUIRED: 'Debe mantenerse al menos un administrador con todos los permisos requeridos.',
    SECURITY_SELF_DEACTIVATION: 'No puedes desactivar la cuenta que estás utilizando.',
    CUSTOMER_NOT_FOUND: 'No se encontró un cliente activo en tu sucursal.',
    CUSTOMER_ALREADY_EXISTS: 'Ya existe un cliente con ese documento.',
    CUSTOMER_INVALID_CE: 'El CE debe tener entre 1 y 15 letras o números, sin espacios ni guiones.',
    VEHICLE_NOT_FOUND: 'No se encontró el vehículo en tu sucursal.',
    VEHICLE_ALREADY_EXISTS: 'Ya existe un vehículo con esos identificadores.',
    VEHICLE_NOT_EDITABLE: 'Solo puedes editar vehículos disponibles. Actualiza el inventario.',
    VEHICLE_OUT_OF_STOCK: 'El vehículo no está disponible para esta operación. Actualiza el inventario.',
    CREDIT_APPLICATION_INVALID_STATUS_TRANSITION: 'La solicitud ya no admite esta operación. Actualiza su estado.',
    CREDIT_APPLICATION_RESOLUTION_DATE_REQUIRED: 'No se pudo registrar la fecha de resolución de la solicitud.',
    CREDIT_APPLICATION_RESOLVER_REQUIRED: 'No se pudo identificar al responsable de resolver la solicitud.',
    CREDIT_APPLICATION_REJECTION_REASON_REQUIRED: 'Ingresa el motivo del rechazo.',
    CREDIT_APPLICATION_INVALID_DOWN_PAYMENT: 'La cuota inicial debe ser mayor o igual a cero y menor que el precio del vehículo.',
    CREDIT_APPLICATION_INVALID_FINANCED_AMOUNT: 'El monto financiado no es válido. Revisa el precio y la cuota inicial.',
    CREDIT_APPLICATION_INVALID_COMPENSATORY_INTEREST_RATE: 'La tasa de interés de la solicitud no es válida.',
    CREDIT_APPLICATION_INVALID_INSTALLMENT_COUNT: 'Selecciona un plazo dentro del límite vigente.',
    CREDIT_APPLICATION_UNFEASIBLE_INSTALLMENTS: 'El monto financiado es demasiado bajo para este plazo. Ajusta la cuota inicial o el número de cuotas.',
    CREDIT_APPLICATION_PREVIEW_REQUIRES_APPROVAL: 'La solicitud ya no está aprobada. Actualiza el listado antes de consultar la propuesta.',
    CREDIT_APPLICATION_ALREADY_FORMALIZED: 'La solicitud ya tiene un crédito. Consulta el crédito guardado.',
    CREDIT_FORMALIZATION_INVALID_DATES: 'Revisa la firma y la primera fecha: debe ser posterior a la firma y no puede ser domingo.',
    CREDIT_APPLICATION_NOT_FOUND: 'No se encontró la solicitud de crédito en tu sucursal.',
    CREDIT_NOT_FOUND: 'No se encontró el crédito.',
    CREDIT_ALREADY_CANCELLED: 'El crédito ya está cancelado.',
    CREDIT_ALREADY_FINISHED: 'El crédito ya está finalizado.',
    INSTALLMENT_NOT_FOUND: 'No se encontró la cuota.',
    INSTALLMENT_ALREADY_PAID: 'La cuota ya está pagada.',
    INSTALLMENT_INVALID_NUMBER: 'El número de cuota no es válido.',
    INSTALLMENT_INVALID_PRINCIPAL_AMOUNT: 'El capital de la cuota no es válido.',
    INSTALLMENT_INVALID_COMPENSATORY_INTEREST_AMOUNT: 'El interés de la cuota no es válido.',
    INSTALLMENT_INVALID_OUTSTANDING_PRINCIPAL: 'El saldo de capital no es válido.',
    PAYMENT_NOT_FOUND: 'No se encontró el pago.',
    PAYMENT_ALREADY_APPLIED: 'El pago ya fue aplicado.',
    PAYMENT_INVALID_AMOUNT: 'Ingresa un importe positivo con hasta dos decimales.',
    PAYMENT_EXCEEDS_BALANCE: 'El importe supera el saldo contractual disponible. Actualiza la cartera.',
    PAYMENT_INSTALLMENT_NOT_DUE: 'Solo se pueden cobrar cuotas que vencen hoy o están vencidas.',
    PAYMENT_METHOD_INVALID: 'El efectivo y Yape se registran en soles. Ingresa el número de operación para Yape o transferencia.',
    PAYMENT_REQUEST_CONFLICT: 'Esta solicitud ya se usó con otros datos. Revisa el pago registrado.',
    PAYMENT_CASH_SESSION_REQUIRED: 'Abre la caja de tu sucursal para recibir efectivo.',
    CASH_TRANSACTION_NOT_FOUND: 'No se encontró el movimiento de caja.',
    CASH_SESSION_NOT_FOUND: 'No se encontró la sesión de caja.',
    CASH_SESSION_ALREADY_OPEN: 'Tu sucursal ya tiene una caja abierta. Cancela y vuelve a consultar.',
    CASH_SESSION_CLOSED: 'Esta sesión de caja ya está cerrada. Cancela y vuelve a consultar.',
    CASH_INSUFFICIENT_BALANCE: 'El egreso supera el efectivo disponible en esta sesión.',
    CASH_REQUEST_CONFLICT: 'Ya se guardó una operación con esta referencia. Cancela y revisa los movimientos.',
    CASH_MOVEMENTS_CHANGED: 'Se registraron movimientos después de iniciar el arqueo. Cancela y vuelve a revisar el saldo antes de contar el efectivo.',
    REPORT_EXPORT_LIMIT_EXCEEDED: 'La exportación admite hasta 10 000 filas. Ajusta las fechas y vuelve a consultar.',
    VALIDATION_ERROR: 'Revisa los datos ingresados. Hay campos faltantes o inválidos.',
    RESOURCE_NOT_FOUND: 'No se encontró el recurso solicitado.',
    RESOURCE_ALREADY_EXISTS: 'Ya existe un registro con esos datos.',
    UNAUTHORIZED: 'Tu sesión no es válida o ha expirado. Inicia sesión nuevamente.',
    FORBIDDEN: 'No tienes permiso para realizar esta operación.',
    CONTRACT_TEMPLATE_INVALID: 'Revisa el tipo de contrato, el tamaño y los campos de la plantilla Word.',
    CONTRACT_TEMPLATE_PREVIEW_UNAVAILABLE: 'No se pudo generar la muestra PDF. Intenta nuevamente o consulta al administrador.',
    CREDIT_CONTRACT_UNAVAILABLE: 'Revisa los requisitos de emisión de esta solicitud.',
    CREDIT_CONTRACT_DATES_INVALID: 'Revisa las fechas de firma y el primer vencimiento del Anexo A.',
    CREDIT_CONTRACT_FIELDS_INVALID: 'Completa los datos requeridos y revisa los importes y correos.',
    CREDIT_CONTRACT_SIGNATURE_INVALID: 'Confirma la copia firmada y comprueba que su fecha coincida con la impresa.',
    CREDIT_CONTRACT_PDF_INVALID: 'Adjunta el PDF completo, legible y sin contraseña.',
    CREDIT_CONTRACT_ALREADY_ARCHIVED: 'Esta revisión ya tiene una copia firmada archivada para ese contrato.',
    CONCURRENT_MODIFICATION: 'El registro cambió mientras lo editabas. Actualízalo antes de guardar.',
    DATA_INTEGRITY_CONFLICT: 'La operación entra en conflicto con los datos existentes.',
    INTERNAL_ERROR: 'No se pudo procesar la solicitud. Intenta nuevamente más tarde.',
} as const;

/** 
 * Mensajes seguros que no dependen del texto de una excepcion. 
 * @author DarwinG 
 */
export const UI_MESSAGES = {
    REPORT_EXPORT_LIMIT_EXCEEDED: ERROR_MESSAGES.REPORT_EXPORT_LIMIT_EXCEEDED,
    INVALID_IDENTITY_RESPONSE: 'No se pudieron validar los datos del documento consultado.',
    VEHICLE_EDIT_BLOCKED: 'El vehículo ya está reservado o vendido. Cierra el formulario y actualiza el inventario.',
    SERVICE_UNAVAILABLE: 'Servicio no disponible. Revisa tu conexión e intenta nuevamente más tarde.',
    TIMEOUT: 'El servicio tardó demasiado en responder. Intenta nuevamente más tarde.',
    OPERATION_CANCELLED: 'La operación fue cancelada.',
    LOGIN_CANCELLED: 'El inicio de sesión fue cancelado.',
    INVALID_SESSION_RESPONSE: 'No se pudo iniciar sesión. El servidor devolvió una respuesta inválida.',
    INVALID_PERMISSION_RESPONSE: 'No se pudieron cargar los permisos de tu cuenta. Inicia sesión nuevamente.',
    UNEXPECTED: 'No se pudo completar la operación. Intenta nuevamente.',
} as const;

/** 
 * Error local controlado con codigo estable; no transporta secretos. 
 * @author DarwinG 
 */
export class UiError extends Error {
    readonly code: keyof typeof UI_MESSAGES;
    constructor(code: keyof typeof UI_MESSAGES) {
        super(code);
        this.name = 'UiError';
        this.code = code;
    }
}

/** 
 * Datos minimos para clasificar transporte y contrato sin depender de Axios. 
 * @author DarwinG 
 */
export interface ApiFailure {
    hasResponse: boolean;
    status?: number;
    errorCode?: unknown;
    transportCode?: string;
    isLogin?: boolean;
}

/**
 * Traduce por codigo, con respaldo por estado HTTP. Una respuesta de proxy
 * sin contrato puede contener HTML, estar vacia o usar un estado 500.
 * @param failure clasificación del fallo; no se utiliza message del servidor
 * @returns texto seguro en espanol
 * @author DarwinG
 */
export function userMessageForFailure(failure: ApiFailure): string {
    if (failure.transportCode === 'ERR_CANCELED')
        return UI_MESSAGES.OPERATION_CANCELLED;
    /* Codigos de consulta externa: conservar el mensaje sin ocultar fallos de autenticacion. */
    if (typeof failure.errorCode === 'string' && failure.errorCode.startsWith('IDENTITY_')
        && Object.hasOwn(ERROR_MESSAGES, failure.errorCode)) {
        if (failure.status === 401) return ERROR_MESSAGES.UNAUTHORIZED;
        if (failure.status === 403) return ERROR_MESSAGES.FORBIDDEN;
        return ERROR_MESSAGES[failure.errorCode as keyof typeof ERROR_MESSAGES];
    }
    if (['ECONNABORTED', 'ETIMEDOUT'].includes(failure.transportCode ?? '') ||
        failure.status === 408 || failure.status === 504)
        return UI_MESSAGES.TIMEOUT;
    if (failure.status === 503 && failure.errorCode === 'CONTRACT_TEMPLATE_PREVIEW_UNAVAILABLE')
        return ERROR_MESSAGES.CONTRACT_TEMPLATE_PREVIEW_UNAVAILABLE;
    if (!failure.hasResponse || failure.status === 502 || failure.status === 503)
        return UI_MESSAGES.SERVICE_UNAVAILABLE;
    if (failure.status === 500 && failure.errorCode !== 'INTERNAL_ERROR')
        return UI_MESSAGES.SERVICE_UNAVAILABLE;
    if (failure.status !== undefined && failure.status >= 500)
        return ERROR_MESSAGES.INTERNAL_ERROR;
    if (failure.status === 401 && failure.isLogin)
        return ERROR_MESSAGES.INVALID_CREDENTIALS;
    if (failure.status === 403)
        return ERROR_MESSAGES.FORBIDDEN;
    if (typeof failure.errorCode === 'string' && Object.hasOwn(ERROR_MESSAGES, failure.errorCode))
        return ERROR_MESSAGES[failure.errorCode as keyof typeof ERROR_MESSAGES];

    switch (failure.status) {
        case 400:
        case 422:
            return ERROR_MESSAGES.VALIDATION_ERROR;
        case 401:
            return ERROR_MESSAGES.UNAUTHORIZED;
        case 404:
            return ERROR_MESSAGES.RESOURCE_NOT_FOUND;
        case 409:
            return ERROR_MESSAGES.DATA_INTEGRITY_CONFLICT;
        case 429:
            return 'Se realizaron demasiadas solicitudes. Espera un momento e intenta nuevamente.';
        default: return UI_MESSAGES.UNEXPECTED;
    }
}
