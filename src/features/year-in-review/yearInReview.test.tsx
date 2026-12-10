import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { invitationYear, latestReviewYear, reviewYears, type YearInReview } from './queries';
import { listOf, personality, storyCards, whereYouStandTitle } from './story';
import { YearInReviewPage } from './YearInReviewPage';

// Synthetic data only: a made-up person's 2025.
const months = Array.from({ length: 12 }, (_, i) => ({
  month: `2025-${String(i + 1).padStart(2, '0')}-01`,
  money_in_minor: 300000,
  money_out_minor: i === 9 ? 420000 : 210000,
  saved_minor: i < 10 ? 20000 : 0,
  net_worth_minor: 500000 + (i + 1) * 70000,
}));

const YEAR: YearInReview = {
  year: 2025,
  from: '2025-01-01',
  through: '2025-12-31',
  span_days: 365,
  entries: 612,
  logged_days: ['2025-01-01', '2025-01-02', '2025-01-03', '2025-02-10'],
  streak_days: 3,
  streak_ends: '2025-01-03',
  no_spend_days: 120,
  money_in_minor: 3600000,
  money_out_minor: 2730000,
  typical_month_out_minor: 227500,
  income_count: 14,
  income_sources: [
    { label: 'Salary', count: 12, total_minor: 3400000 },
    { label: 'Side project', count: 2, total_minor: 200000 },
  ],
  groups: [
    { label: 'Essentials', total_minor: 1800000 },
    { label: 'Fun', total_minor: 930000 },
  ],
  top_categories: [
    { category_id: 'rent', label: 'Rent', count: 12, total_minor: 1440000 },
    { category_id: 'food', label: 'Groceries', count: 80, total_minor: 400000 },
  ],
  category_count: 6,
  most_played: [
    { label: 'Bus', category: 'Transport', count: 140, total_minor: 35000 },
    { label: 'Market', category: 'Groceries', count: 60, total_minor: 300000 },
  ],
  treats: [
    { label: 'Croissant', count: 9, total_minor: 2700 },
    { label: 'Tea', count: 5, total_minor: 1500 },
  ],
  biggest: [
    { label: 'Laptop', category: null, on: '2025-10-04', amount_minor: 180000 },
    { label: 'Flights', category: 'Travel', on: '2025-06-01', amount_minor: 90000 },
  ],
  smallest: { label: 'Gum', category: 'Fun', on: '2025-03-03', amount_minor: 100 },
  months,
  weekdays: [1, 2, 3, 4, 5, 6, 7].map((isodow) => ({ isodow, count: isodow === 5 ? 120 : 70, total_minor: isodow === 3 ? 600000 : 300000 })),
  saved_minor: 200000,
  months_saved: 10,
  month_count: 12,
  funds: [{ goal_id: 'trip', label: 'Trip', count: 10, total_minor: 200000 }],
  steadiest_funds: ['Trip'],
  steadiest_deposits: 10,
  net_worth_start_minor: 500000,
  net_worth_end_minor: 1340000,
};

describe('the story', () => {
  it('tells every card when the year has something for each', () => {
    expect(storyCards(YEAR)).toEqual([
      'intro', 'showed-up', 'money-in', 'money-out', 'top-category', 'most-played', 'treat', 'big-one',
      'months', 'rhythm', 'paid-yourself', 'where-you-stand', 'personality', 'summary',
    ]);
  });

  it('leaves out a card with nothing to say', () => {
    const quiet = { ...YEAR, money_in_minor: 0, saved_minor: 0, treats: [], top_categories: [], most_played: [] };
    expect(storyCards(quiet)).not.toContain('money-in');
    expect(storyCards(quiet)).not.toContain('paid-yourself');
    expect(storyCards(quiet)).not.toContain('treat');
    expect(storyCards(quiet)).not.toContain('most-played');
  });

  it('picks the personality from growth and steady saving, kindly either way', () => {
    expect(personality(YEAR).title).toBe('The Steady Builder');
    expect(personality({ ...YEAR, months_saved: 2 }).title).toBe('The Quiet Climber');
    expect(personality({ ...YEAR, net_worth_end_minor: 400000 }).title).toBe('The Fund Keeper');
    const honest = personality({ ...YEAR, net_worth_end_minor: 400000, months_saved: 0 });
    expect(honest.title).toBe('The Honest Tracker');
    expect(honest.traits.map((t) => t.name)).toEqual(['Consistent', 'Honest']);
  });

  it('says how net worth moved without shaming a fall', () => {
    expect(whereYouStandTitle(YEAR)).toBe('You nearly doubled it.');
    expect(whereYouStandTitle({ ...YEAR, net_worth_end_minor: 600000 })).toBe('You grew it.');
    expect(whereYouStandTitle({ ...YEAR, net_worth_end_minor: 300000 })).toBe('Where it landed.');
  });

  it('lists names the way a sentence does', () => {
    expect(listOf(['Trip'])).toBe('Trip');
    expect(listOf(['Trip', 'Gifts', 'Car'])).toBe('Trip, Gifts and Car');
  });
});

describe('which year', () => {
  it('offers the year underway from December, and last year before that', () => {
    expect(latestReviewYear('2026-12-01')).toBe(2026);
    expect(latestReviewYear('2026-11-30')).toBe(2025);
    expect(reviewYears('2026-12-09', '2024-12-01')).toEqual([2026, 2025, 2024]);
    expect(reviewYears('2026-12-09', null)).toEqual([2026]);
  });

  it('invites on Overview in December and January only', () => {
    expect(invitationYear('2026-12-09')).toBe(2026);
    expect(invitationYear('2027-01-20')).toBe(2026);
    expect(invitationYear('2027-02-01')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------
const loaded = <T,>(data: T) => ({ data, isPending: false, isError: false, isSuccess: true, error: null });
const useYearInReview = vi.fn();

vi.mock('./queries', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./queries')>();
  return { ...actual, useYearInReview: (year: number | null) => useYearInReview(year) };
});
vi.mock('../reports/queries', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../reports/queries')>();
  return { ...actual, useFirstActivityMonth: () => loaded('2024-12-01') };
});
vi.mock('../../lib/profile', () => ({ useCurrency: () => 'USD', useProfile: () => ({ data: { timezone: 'UTC' } }) }));

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/year-in-review/:year" element={<YearInReviewPage />} />
          <Route path="/reports" element={<p>Reports hub</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const shown = () => screen.getByRole('main').querySelector('.yir-card.is-on') as HTMLElement;

describe('YearInReviewPage', () => {
  beforeEach(() => useYearInReview.mockReturnValue(loaded(YEAR)));

  it('opens on the intro for the year in the address', () => {
    renderAt('/year-in-review/2025');
    expect(useYearInReview).toHaveBeenLastCalledWith(2025);
    expect(within(shown()).getByRole('heading', { name: /your 2025,\s*in money/i })).toBeInTheDocument();
    expect(within(shown()).getByText(/612 entries across 12 months/)).toBeInTheDocument();
  });

  it('moves through the cards with the keyboard and the buttons', async () => {
    const user = userEvent.setup();
    renderAt('/year-in-review/2025');
    await user.click(within(shown()).getByRole('button', { name: /let’s go/i }));
    expect(within(shown()).getByText('You showed up')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(within(shown()).getByText('Money in')).toBeInTheDocument();
    expect(within(shown()).getAllByText('Salary')).toHaveLength(2);
    await user.keyboard('{ArrowLeft}');
    expect(within(shown()).getByText('You showed up')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next card' }));
    expect(within(shown()).getByText('Money in')).toBeInTheDocument();
  });

  it('reaches a summary with the year’s figures, and Done goes back to Reports', async () => {
    const user = userEvent.setup();
    renderAt('/year-in-review/2025');
    for (let i = 0; i < 13; i++) await user.keyboard('{ArrowRight}');
    expect(within(shown()).getByText('Know where you stand.')).toBeInTheDocument();
    expect(within(shown()).getByText('+168%')).toBeInTheDocument();
    await user.click(within(shown()).getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Reports hub')).toBeInTheDocument();
  });

  it('says so when a year has nothing in it', () => {
    useYearInReview.mockReturnValue(loaded({ ...YEAR, entries: 0 }));
    renderAt('/year-in-review/2025');
    expect(screen.getByRole('heading', { name: /nothing to look back on for 2025 yet/i })).toBeInTheDocument();
  });
});
