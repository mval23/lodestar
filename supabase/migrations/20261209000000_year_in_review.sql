-- Year in review: one calendar year of the caller's ledger, told as a story.
-- One read-only function, run as the caller, so row-level security decides
-- what it sees; every sum, count and ranking happens here and the browser
-- only formats and picks the words.
--
-- The year runs from Jan 1, or from the caller's first transaction if that
-- is later, through Dec 31, or through today (the profile's time zone) for
-- the year underway. Money in is income, money out is expenses; transfers
-- count only as savings, which is money into a goal's account from an
-- account that backs no goal (as in report_cash_flow).
--
-- Descriptions are grouped as typed, ignoring case and repeated spaces; the
-- label shown is the spelling used most often.

create function public.year_in_review(p_year integer, p_today date default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with today as (
    select coalesce(
             p_today,
             (select (pg_catalog.now() at time zone p.timezone)::date
                from public.profiles p
               where p.id = (select auth.uid())),
             (pg_catalog.now() at time zone 'UTC')::date) as d
  ),
  span as (
    select greatest(pg_catalog.make_date(p_year, 1, 1),
                    coalesce((select min(t.occurred_on) from public.transactions t), pg_catalog.make_date(p_year, 1, 1))) as f,
           least(pg_catalog.make_date(p_year, 12, 31), td.d) as l
      from today td
  ),
  tx as (
    select t.kind,
           t.amount_minor as amt,
           t.occurred_on as d,
           pg_catalog.btrim(pg_catalog.regexp_replace(t.description, '\s+', ' ', 'g')) as label,
           pg_catalog.lower(pg_catalog.btrim(pg_catalog.regexp_replace(t.description, '\s+', ' ', 'g'))) as k,
           t.category_id,
           t.recurring_item_id,
           c.name as category,
           case when t.category_id is null then 'Uncategorized' else coalesce(cg.name, 'No group') end as grp,
           gt.id as to_goal_id,
           gt.name as to_goal,
           gf.id is not null as from_goal
      from public.transactions t
     cross join span s
      left join public.categories c       on c.user_id = t.user_id and c.id = t.category_id
      left join public.category_groups cg on cg.user_id = c.user_id and cg.id = c.group_id
      -- goals.account_id is unique per user, so these joins never multiply rows.
      left join public.goals gt on gt.user_id = t.user_id and gt.account_id = t.to_account_id
      left join public.goals gf on gf.user_id = t.user_id and gf.account_id = t.from_account_id
     where t.occurred_on between s.f and s.l
  ),
  expense as (select * from tx where kind = 'expense'),
  income  as (select * from tx where kind = 'income'),
  saving  as (select * from tx where kind = 'transfer' and to_goal_id is not null and not from_goal),

  -- Showing up: the days with any entry, and the longest run of them.
  logged as (select distinct d from tx),
  runs as (
    select count(*)::integer as len, max(d) as ends
      from (select d, d - (row_number() over (order by d))::integer as grp from logged) x
     group by grp
  ),
  streak as (select len, ends from runs order by len desc, ends desc limit 1),

  months as (
    select gs::date as m
      from span s
     cross join pg_catalog.generate_series(pg_catalog.date_trunc('month', s.f), pg_catalog.date_trunc('month', s.l), interval '1 month') gs
  ),
  month_rows as (
    select mo.m,
           (select coalesce(sum(amt), 0) from income  i where pg_catalog.date_trunc('month', i.d) = mo.m)::bigint as money_in,
           (select coalesce(sum(amt), 0) from expense e where pg_catalog.date_trunc('month', e.d) = mo.m)::bigint as money_out,
           (select coalesce(sum(amt), 0) from saving  v where pg_catalog.date_trunc('month', v.d) = mo.m)::bigint as saved,
           nw.net_worth_minor as net_worth
      from months mo
      left join public.net_worth_by_month nw on nw.month = mo.m
  ),
  -- A month counts toward "a typical month" once it is over.
  complete as (
    select mr.* from month_rows mr cross join span s
     where mr.m < pg_catalog.date_trunc('month', s.l) or s.l = pg_catalog.make_date(p_year, 12, 31)
  ),

  -- Net worth where the year began: the month-end before it, or, for a
  -- ledger that starts this year, the opening balances it started with.
  nw_start as (
    select coalesce(
             (select nw.net_worth_minor from public.net_worth_by_month nw cross join span s
               where nw.month = (pg_catalog.date_trunc('month', s.f) - interval '1 month')::date),
             (select sum(a.opening_balance_minor) from public.accounts a cross join span s
               where a.include_in_net_worth and (a.opening_date is null or a.opening_date < s.f)),
             0)::bigint as v
  ),

  descriptions as (
    select k, pg_catalog.mode() within group (order by label) as label,
           pg_catalog.mode() within group (order by category) as category,
           count(*)::integer as n, sum(amt)::bigint as total
      from expense
     group by k
  ),
  most_played as (select * from descriptions order by n desc, total desc, label limit 5),
  top_one as (select * from most_played order by n desc, total desc, label limit 1),
  -- Also on repeat: a small, repeated purchase, at or under the year's median expense, and
  -- outside the most-played entry's category, so it is not the same story twice.
  -- Bills and subscriptions are not treats: nothing ever paid through one, and
  -- nothing bought exactly once a month for six months or more.
  median as (select pg_catalog.percentile_cont(0.5) within group (order by amt) as v from expense),
  treats as (
    select e.k, pg_catalog.mode() within group (order by e.label) as label, count(*)::integer as n, sum(e.amt)::bigint as total
      from expense e cross join median md
     where e.amt <= md.v
       and e.k <> all (select k from top_one)
       and (e.category is null or e.category is distinct from (select category from top_one))
     group by e.k
    having count(*) >= 3
       and bool_and(e.recurring_item_id is null)
       and not (count(*) >= 6 and count(*) = count(distinct pg_catalog.date_trunc('month', e.d)))
     order by count(*) desc, sum(e.amt) desc, 2
     limit 2
  ),

  -- The big one is a one-off: nothing paid through a bill or subscription,
  -- and nothing bought three or more times this year, so rent is not it.
  one_offs as (
    select e.* from expense e
     where e.recurring_item_id is null
       and (select count(*) from expense x where x.k = e.k) < 3
  ),

  funds as (
    select to_goal_id, min(to_goal) as name, sum(amt)::bigint as total, count(*)::integer as n
      from saving group by to_goal_id
  )

  select pg_catalog.jsonb_build_object(
    'year', p_year,
    'from', (select f from span),
    'through', (select l from span),
    'span_days', (select (l - f) + 1 from span),
    'entries', (select count(*) from tx),
    'logged_days', (select coalesce(pg_catalog.jsonb_agg(d order by d), '[]'::jsonb) from logged),
    'streak_days', coalesce((select len from streak), 0),
    'streak_ends', (select ends from streak),
    'no_spend_days', (select (s.l - s.f) + 1 - (select count(distinct d) from expense) from span s),

    'money_in_minor', (select coalesce(sum(amt), 0) from income),
    'money_out_minor', (select coalesce(sum(amt), 0) from expense),
    'typical_month_out_minor', (select round(avg(money_out))::bigint from complete),
    'income_count', (select count(*) from income),
    'income_sources', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', label, 'count', n, 'total_minor', total) order by total desc, label)
        from (select pg_catalog.mode() within group (order by label) as label, count(*)::integer as n, sum(amt)::bigint as total
                from income group by k order by 3 desc, 1 limit 4) x), '[]'::jsonb),

    'groups', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', grp, 'total_minor', total) order by total desc, grp)
        from (select grp, sum(amt)::bigint as total from expense group by grp) x), '[]'::jsonb),
    'top_categories', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('category_id', category_id, 'label', category, 'count', n, 'total_minor', total)
                                  order by total desc, category)
        from (select category_id, min(category) as category, count(*)::integer as n, sum(amt)::bigint as total
                from expense where category_id is not null group by category_id order by 4 desc, 2 limit 5) x), '[]'::jsonb),
    'category_count', (select count(distinct category_id) from expense),

    'most_played', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', label, 'category', category, 'count', n, 'total_minor', total)
                                  order by n desc, total desc, label)
        from most_played), '[]'::jsonb),
    'treats', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', label, 'count', n, 'total_minor', total) order by n desc, total desc, label)
        from treats), '[]'::jsonb),
    'biggest', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', label, 'category', category, 'on', d, 'amount_minor', amt)
                                  order by amt desc, d)
        from (select * from one_offs order by amt desc, d limit 3) x), '[]'::jsonb),
    'smallest', (select pg_catalog.jsonb_build_object('label', label, 'category', category, 'on', d, 'amount_minor', amt)
                   from expense order by amt, d limit 1),

    'months', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'month', m, 'money_in_minor', money_in, 'money_out_minor', money_out, 'saved_minor', saved,
               'net_worth_minor', net_worth) order by m)
        from month_rows), '[]'::jsonb),
    'weekdays', (
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'isodow', w, 'count', (select count(*) from expense e where extract(isodow from e.d) = w),
               'total_minor', (select coalesce(sum(amt), 0) from expense e where extract(isodow from e.d) = w)) order by w)
        from pg_catalog.generate_series(1, 7) w),

    'saved_minor', (select coalesce(sum(amt), 0) from saving),
    'months_saved', (select count(distinct pg_catalog.date_trunc('month', d)) from saving),
    'month_count', (select count(*) from months),
    'funds', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('goal_id', to_goal_id, 'label', name, 'count', n, 'total_minor', total)
                                  order by total desc, name)
        from (select * from funds order by total desc, name limit 5) x), '[]'::jsonb),
    'steadiest_funds', coalesce((
      select pg_catalog.jsonb_agg(name order by total desc, name) from funds where n = (select max(n) from funds)), '[]'::jsonb),
    'steadiest_deposits', coalesce((select max(n) from funds), 0),

    'net_worth_start_minor', (select v from nw_start),
    'net_worth_end_minor', coalesce((select net_worth from month_rows order by m desc limit 1), (select v from nw_start))
  );
$$;

revoke execute on function public.year_in_review(integer, date) from public, anon, authenticated, service_role;
grant  execute on function public.year_in_review(integer, date) to authenticated;
