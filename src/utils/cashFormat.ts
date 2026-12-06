const money = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' });
const dateTime = new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Lima',
});

export const formatCashAmount = (amount: number) => money.format(amount);
export const formatCashDate = (date: string) => dateTime.format(new Date(date));
