// Money on each card or deposit: the amount the person last saw in the bank app (balance on as_of),
// plus what was recorded for that bank after that moment (later days, and that day's operations written after it). A deposit only changes when the person updates it:
// moves between own accounts and deposit interest are not in the operations.

export const KINDS = [['card', 'Карта'], ['deposit', 'Депозит'], ['cash', 'Наличные']];
export const BANK_OPTIONS = [['kaspi', 'Kaspi'], ['halyk', 'Halyk'], ['freedom', 'Freedom'], ['', 'Другой']];

// What a new person is offered to fill in: the cards and the deposit seen in their statements.
export const SUGGESTED = [
  { name: 'Kaspi Gold', bank: 'kaspi', kind: 'card' },
  { name: 'Kaspi Депозит', bank: 'kaspi', kind: 'deposit' },
  { name: 'Halyk', bank: 'halyk', kind: 'card' },
  { name: 'Freedom', bank: 'freedom', kind: 'card' },
];

// The Kaspi card that also takes operations with no bank: typed by hand, sent to the bot, recorded from the phone.
const mainCard = (accounts) => accounts.find((a) => a.kind === 'card' && a.bank === 'kaspi')?.id;

export function accountNow(a, accounts, transactions) {
  if (a.kind !== 'card' || !a.bank) return { now: a.balance, moved: 0 };
  const main = mainCard(accounts) === a.id;
  let moved = 0;
  const setAt = Date.parse(a.set_at || '') || 0;
  for (const t of transactions) {
    if (t.date < a.as_of) continue;
    if (t.date === a.as_of && !(Date.parse(t.created_at || '') > setAt)) continue;
    if (t.bank === a.bank || (!t.bank && main)) moved += t.kind === 'income' ? t.amount : -t.amount;
  }
  moved = Math.round(moved * 100) / 100;
  return { now: Math.round((a.balance + moved) * 100) / 100, moved };
}

export function accountsTotal(accounts, transactions) {
  return accounts.reduce((s, a) => s + accountNow(a, accounts, transactions).now, 0);
}
