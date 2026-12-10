-- Year in review: year_in_review runs as the caller, so B must get only B's
-- own year, A only A's, and anon must be refused outright. The figures are
-- checked by hand in supabase/tests/check-schema.mjs.
-- Synthetic data only: no real names, amounts or descriptions.
-- Run with: supabase test db   (needs `supabase start`)

begin;
create extension if not exists pgtap with schema extensions;
set local search_path to extensions, public, pg_catalog;

select no_plan();

create schema tests;

create function tests.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  if uid is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
end $$;

-- The year as the given user sees it, read back as the table owner.
create function tests.year_as(uid uuid, y integer) returns jsonb
language plpgsql as $$
declare result jsonb;
begin
  perform tests.act_as(uid);
  select public.year_in_review(y, make_date(y, 12, 31)) into result;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  return result;
end $$;

create function tests.refused(uid uuid, stmt text) returns text
language plpgsql as $$
declare code text;
begin
  perform tests.act_as(uid);
  begin
    execute stmt;
    code := null;
  exception when others then
    code := sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  return code;
end $$;

-- ---------------------------------------------------------------------------
-- Fixtures, inserted as the table owner, all in 2025.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'synthetic-a@example.test', '{"timezone":"UTC"}'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', 'synthetic-b@example.test', '{"timezone":"UTC"}');

insert into public.accounts (id, user_id, name, type, opening_balance_minor) values
  ('a0000001-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-00000000000a', 'A checking', 'checking', 100000),
  ('a0000002-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-00000000000a', 'A fund', 'savings', 0),
  ('b0000001-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-00000000000b', 'B checking', 'checking', 5000);

insert into public.categories (id, user_id, name, kind) values
  ('a0000004-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-00000000000a', 'A groceries', 'expense'),
  ('b0000004-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-00000000000b', 'B groceries', 'expense');

insert into public.goals (id, user_id, account_id, name) values
  ('a0000009-0000-4000-8000-000000000009', 'aaaaaaaa-0000-4000-8000-00000000000a',
   'a0000002-0000-4000-8000-000000000002', 'A fund goal');

insert into public.transactions
  (user_id, kind, occurred_on, amount_minor, from_account_id, to_account_id, category_id, description) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'income',   '2025-03-01', 300000,
   null, 'a0000001-0000-4000-8000-000000000001', null, 'A salary'),
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'expense',  '2025-03-02', 4550,
   'a0000001-0000-4000-8000-000000000001', null, 'a0000004-0000-4000-8000-000000000004', 'A market'),
  ('aaaaaaaa-0000-4000-8000-00000000000a', 'transfer', '2025-03-03', 20000,
   'a0000001-0000-4000-8000-000000000001', 'a0000002-0000-4000-8000-000000000002', null, 'A to fund'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', 'expense',  '2025-03-02', 1200,
   'b0000001-0000-4000-8000-000000000001', null, 'b0000004-0000-4000-8000-000000000004', 'B market');

-- A gets A's year.
select is((tests.year_as('aaaaaaaa-0000-4000-8000-00000000000a', 2025) ->> 'entries')::integer, 3, 'A counts its own three entries');
select is((tests.year_as('aaaaaaaa-0000-4000-8000-00000000000a', 2025) ->> 'money_out_minor')::bigint, 4550::bigint,
          'A''s money out is A''s own');
select is((tests.year_as('aaaaaaaa-0000-4000-8000-00000000000a', 2025) ->> 'saved_minor')::bigint, 20000::bigint,
          'A''s transfer into its goal counts as saved');
select ok(tests.year_as('aaaaaaaa-0000-4000-8000-00000000000a', 2025)::text not like '%B market%',
          'A sees none of B''s descriptions');

-- B gets B's year only.
select is((tests.year_as('bbbbbbbb-0000-4000-8000-00000000000b', 2025) ->> 'entries')::integer, 1, 'B counts its one entry, none of A''s');
select is((tests.year_as('bbbbbbbb-0000-4000-8000-00000000000b', 2025) ->> 'money_in_minor')::bigint, 0::bigint,
          'B sees none of A''s income');
select is((tests.year_as('bbbbbbbb-0000-4000-8000-00000000000b', 2025) ->> 'net_worth_end_minor')::bigint, 3800::bigint,
          'B''s net worth counts B''s account only');
select ok(tests.year_as('bbbbbbbb-0000-4000-8000-00000000000b', 2025)::text !~ 'A (salary|market|groceries|fund)',
          'B sees none of A''s names, categories or goals');

-- anon is refused, not merely shown nothing.
select is(tests.refused(null, $$select public.year_in_review(2025)$$), '42501', 'anon cannot call year_in_review');

select * from finish();
rollback;
