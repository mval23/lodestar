import { useQuery } from '@tanstack/react-query';
import { db } from '../../lib/supabase';

// Year in review is one database function, year_in_review, that sums,
// counts and ranks a calendar year of the ledger. The browser only picks the
// words and formats the figures.

export type Ranked = { label: string; count: number; total_minor: number };

export type YearInReview = {
  year: number;
  from: string;
  through: string;
  span_days: number;
  entries: number;
  logged_days: string[];
  streak_days: number;
  streak_ends: string | null;
  no_spend_days: number;
  money_in_minor: number;
  money_out_minor: number;
  typical_month_out_minor: number | null;
  income_count: number;
  income_sources: Ranked[];
  groups: { label: string; total_minor: number }[];
  top_categories: (Ranked & { category_id: string })[];
  category_count: number;
  most_played: (Ranked & { category: string | null })[];
  treats: Ranked[];
  biggest: { label: string; category: string | null; on: string; amount_minor: number }[];
  smallest: { label: string; category: string | null; on: string; amount_minor: number } | null;
  months: { month: string; money_in_minor: number; money_out_minor: number; saved_minor: number; net_worth_minor: number | null }[];
  weekdays: { isodow: number; count: number; total_minor: number }[];
  saved_minor: number;
  months_saved: number;
  month_count: number;
  funds: (Ranked & { goal_id: string })[];
  steadiest_funds: string[];
  steadiest_deposits: number;
  net_worth_start_minor: number;
  net_worth_end_minor: number;
};

export const yearInReviewKey = ['year-in-review'] as const;

export function useYearInReview(year: number | null) {
  return useQuery({
    queryKey: [...yearInReviewKey, year],
    enabled: year !== null,
    queryFn: async (): Promise<YearInReview> => {
      const { data, error } = await db().rpc('year_in_review', { p_year: year as number });
      if (error) throw error;
      return data as unknown as YearInReview;
    },
  });
}

// A year can be reviewed once it is over, and the year underway from
// December 1, when there is enough of it to tell.
export function latestReviewYear(today: string): number {
  const year = Number(today.slice(0, 4));
  return today.slice(5, 7) === '12' ? year : year - 1;
}

export function reviewYears(today: string, firstMonth: string | null): number[] {
  const last = latestReviewYear(today);
  const first = firstMonth ? Math.min(Number(firstMonth.slice(0, 4)), last) : last;
  return Array.from({ length: last - first + 1 }, (_, i) => last - i);
}

// The Overview invitation shows in December and January, for the year the
// review covers, until it is dismissed.
export function invitationYear(today: string): number | null {
  const month = today.slice(5, 7);
  if (month === '12') return Number(today.slice(0, 4));
  if (month === '01') return Number(today.slice(0, 4)) - 1;
  return null;
}
