import {
  LayoutDashboard, ArrowLeftRight, ChartColumn, FileText, ListChecks, CalendarDays, Settings, Target, WalletCards,
} from 'lucide-react';

export const NAV = [
  {
    group: 'Финансы',
    items: [
      { id: 'overview', label: 'Главная', icon: LayoutDashboard },
      { id: 'transactions', label: 'Операции', icon: ArrowLeftRight },
      { id: 'analytics', label: 'Аналитика', icon: ChartColumn },
      { id: 'budgets', label: 'Бюджеты', icon: WalletCards },
      { id: 'invoices', label: 'Счета', icon: FileText },
      { id: 'goals', label: 'Цели', icon: Target },
    ],
  },
  {
    group: 'Планы',
    items: [
      { id: 'tasks', label: 'Дела', icon: ListChecks },
      { id: 'schedule', label: 'Календарь', icon: CalendarDays },
    ],
  },
  {
    group: 'Аккаунт',
    items: [{ id: 'settings', label: 'Настройки', icon: Settings }],
  },
];

// Suggested categories; any other name can be typed in the form.
export const CATEGORIES = {
  expense: [
    'Продукты', 'Кафе и рестораны', 'Транспорт', 'Жильё и коммунальные', 'Связь и интернет',
    'Здоровье', 'Одежда', 'Дом', 'Развлечения', 'Подписки', 'Образование', 'Подарки', 'Переводы', 'Наличные', 'Другое',
  ],
  income: ['Зарплата', 'Подработка', 'Оплата счёта', 'Проценты и кэшбэк', 'Стипендия', 'Грант', 'Подарки', 'Переводы', 'Наличные', 'Другое'],
};

// Colours for categories in charts, picked in order of size; the rest share the last one.
export const PALETTE = ['#2f5bea', '#5fa8ff', '#7b61ff', '#27b39b', '#f2a541', '#e2678a', '#8a94b0'];

export const INVOICE_STATUS = {
  draft: ['Черновик', 'p'],
  sent: ['Отправлен', ''],
  overdue: ['Просрочен', 'bad'],
  paid: ['Оплачен', 'n'],
};
