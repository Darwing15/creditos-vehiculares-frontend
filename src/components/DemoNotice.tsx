import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

/** Aviso comun para pantallas y formularios con información de ejemplo. */
export function DemoNotice() {
    return (
        <div role="note" aria-label="Vista de demostración" className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <Info size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
            <p><strong>Vista de demostración.</strong> Los datos son de ejemplo. Las operaciones y los cambios no se guardan ni se ejecutan.</p>
        </div>
    );
}

export function DemoPage({ children }: { children: ReactNode }) {
    return <><div className="mx-6 mt-6"><DemoNotice /></div>{children}</>;
}