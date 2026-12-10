import type { YearInReview } from './queries';

// The words of the story: which cards have something to say, and the
// personality the year adds up to. Every figure comes from year_in_review;
// this only compares them.

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export type CardId =
  | 'intro'
  | 'showed-up'
  | 'money-in'
  | 'money-out'
  | 'top-category'
  | 'most-played'
  | 'treat'
  | 'big-one'
  | 'months'
  | 'rhythm'
  | 'paid-yourself'
  | 'where-you-stand'
  | 'personality'
  | 'summary';

// A card with nothing to tell is left out rather than shown empty.
export function storyCards(y: YearInReview): CardId[] {
  const cards: (CardId | false)[] = [
    'intro',
    'showed-up',
    y.money_in_minor > 0 && 'money-in',
    y.money_out_minor > 0 && 'money-out',
    y.top_categories.length > 0 && 'top-category',
    (y.most_played[0]?.count ?? 0) > 1 && 'most-played',
    y.treats.length > 0 && 'treat',
    y.biggest.length > 0 && 'big-one',
    y.months.length > 1 && 'months',
    y.weekdays.some((d) => d.count > 0) && 'rhythm',
    y.saved_minor > 0 && 'paid-yourself',
    'where-you-stand',
    'personality',
    'summary',
  ];
  return cards.filter((c): c is CardId => c !== false);
}

export function share(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—';
}

export function netWorthChange(y: YearInReview): { delta: number; percent: number | null } {
  const delta = y.net_worth_end_minor - y.net_worth_start_minor;
  const percent = y.net_worth_start_minor > 0 ? Math.round((delta / y.net_worth_start_minor) * 100) : null;
  return { delta, percent };
}

export function whereYouStandTitle(y: YearInReview): string {
  const { delta, percent } = netWorthChange(y);
  if (percent !== null && percent >= 80) return 'You nearly doubled it.';
  if (delta > 0) return 'You grew it.';
  if (delta === 0) return 'You held steady.';
  return 'Where it landed.';
}

export function busiestWeekday(y: YearInReview) {
  return y.weekdays.reduce((best, d) => (d.count > best.count ? d : best));
}

export function heaviestWeekday(y: YearInReview) {
  return y.weekdays.reduce((best, d) => (d.total_minor > best.total_minor ? d : best));
}

export function monthsAhead(y: YearInReview): number {
  return y.months.filter((m) => m.money_in_minor > m.money_out_minor).length;
}

export function peakMonth(y: YearInReview, key: 'money_in_minor' | 'money_out_minor') {
  return y.months.reduce((best, m) => (m[key] > best[key] ? m : best));
}

export type Personality = { title: string; line: string; traits: { name: string; detail: string }[] };

// Four kinds of year, decided by two facts: whether net worth grew, and
// whether money went into goals in at least half the months. Calm in every
// case: a year that did not climb is still a year written down.
export function personality(y: YearInReview): Personality {
  const { delta, percent } = netWorthChange(y);
  const growing = delta > 0;
  const steadySaver = y.month_count > 0 && y.months_saved * 2 >= y.month_count;
  const traits = [
    { name: 'Consistent', detail: `Logged on ${y.logged_days.length} of ${y.span_days} days` },
    ...(y.months_saved > 0
      ? [{ name: 'Pays yourself first', detail: `Put money into your goals in ${y.months_saved} of ${y.month_count} months` }]
      : []),
    {
      name: growing ? 'Growing' : 'Honest',
      detail: growing
        ? percent !== null
          ? `Net worth up ${percent}% this year`
          : 'Net worth ended higher than it began'
        : 'Every entry written down, whichever way the year went',
    },
  ];
  if (growing && steadySaver)
    return { title: 'The Steady Builder', line: 'Slow and sure. You show up, you pay yourself, and the big moments are ones you chose.', traits };
  if (growing)
    return { title: 'The Quiet Climber', line: 'No fanfare, just a little more each month. You ended the year higher than you began it.', traits };
  if (steadySaver)
    return { title: 'The Fund Keeper', line: 'Even in a heavier year, you kept paying into your goals.', traits };
  return { title: 'The Honest Tracker', line: 'Not every year climbs. You wrote it all down anyway, and that is how you know where you stand.', traits };
}

// "Travel, Clothes and Gifts"
export function listOf(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
