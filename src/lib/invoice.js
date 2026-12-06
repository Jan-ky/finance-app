import { today } from './format.js';

export const lineTotal = (it) => (Number(it.qty) || 0) * (Number(it.price) || 0);
export const invoiceTotal = (inv) => inv.items.reduce((a, it) => a + lineTotal(it), 0);

// A sent invoice past its due date shows as overdue; the stored status stays 'sent'.
export const invoiceState = (inv) =>
  inv.status === 'sent' && inv.due && inv.due < today() ? 'overdue' : inv.status;

export const nextNumber = (invoices) => invoices.reduce((m, i) => Math.max(m, i.number), 0) + 1;
