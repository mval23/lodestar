import { useEffect, useState, type ReactNode } from 'react';
import { formatDate, formatDateShort } from '../../lib/dates';
import { describeMoney, formatMoney, type Currency } from '../../lib/money';
import { useMediaQuery } from '../../lib/media';
import type { YearInReview } from './queries';
import {
  WEEKDAYS,
  busiestWeekday,
  heaviestWeekday,
  listOf,
  monthsAhead,
  netWorthChange,
  peakMonth,
  personality,
  share,
  whereYouStandTitle,
  type CardId,
} from './story';

// The story cards. Each one says one thing, with one bracketed figure; dark
// cards alternate with Stone ones. Every figure comes from year_in_review.

type CardProps = { y: YearInReview; currency: Currency; active: boolean };

export const DARK_CARDS: ReadonlySet<CardId> = new Set([
  'intro',
  'money-in',
  'top-category',
  'treat',
  'months',
  'paid-yourself',
  'personality',
]);

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const monthName = (month: string) => new Date(`${month}T00:00:00Z`).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
const monthLetter = (month: string) => monthName(month).slice(0, 1);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const underway = (y: YearInReview) => y.through !== `${y.year}-12-31`;

// A figure that counts up when its card comes into view. Screen readers get
// the final value at once.
function CountUp({ value, currency, active }: { value: number; currency?: Currency; active: boolean }) {
  const reduced = useMediaQuery(REDUCED_MOTION);
  const [shown, setShown] = useState(0);
  const animate = active && !reduced;
  useEffect(() => {
    if (!animate) return;
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - started) / 1400);
      setShown(Math.round(value * (1 - (1 - k) ** 3)));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate, value]);
  const text = (n: number) => (currency ? formatMoney(n, currency) : n.toLocaleString('en-US'));
  return (
    <span className="num">
      <span aria-hidden="true">{text(animate ? shown : value)}</span>
      <span className="visually-hidden">{currency ? describeMoney(value, currency) : text(value)}</span>
    </span>
  );
}

function Money({ minor, currency, signed }: { minor: number; currency: Currency; signed?: boolean }) {
  return (
    <span className="num">
      <span aria-hidden="true">{formatMoney(minor, currency, { signed })}</span>
      <span className="visually-hidden">{describeMoney(minor, currency)}</span>
    </span>
  );
}

function Ranked({ rows, from = 1 }: { rows: { key: string; name: ReactNode; detail?: ReactNode; figure: ReactNode }[]; from?: number }) {
  return (
    <ol className="yir-list">
      {rows.map((row, i) => (
        <li key={row.key}>
          <span className="yir-rank num">{i + from}</span>
          <span className="yir-name">
            {row.name}
            {row.detail && <small>{row.detail}</small>}
          </span>
          <span className="yir-figure">{row.figure}</span>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Charts: money in is ink, money out is grey, and blue marks only "now".
// ---------------------------------------------------------------------------

function DayGrid({ y }: { y: YearInReview }) {
  const start = Date.parse(`${y.from}T00:00:00Z`);
  const logged = new Set(y.logged_days);
  const streakEnd = y.streak_ends ? Date.parse(`${y.streak_ends}T00:00:00Z`) : -1;
  const streakStart = streakEnd - (y.streak_days - 1) * 864e5;
  const days = Array.from({ length: y.span_days }, (_, i) => {
    const at = start + i * 864e5;
    const iso = new Date(at).toISOString().slice(0, 10);
    return { iso, on: logged.has(iso), streak: at >= streakStart && at <= streakEnd };
  });
  return (
    <>
      <div className="yir-days" aria-hidden="true">
        {days.map((d) => (
          <i key={d.iso} className={d.on ? (d.streak ? 'is-streak' : 'is-on') : undefined} />
        ))}
      </div>
      <p className="yir-legend" aria-hidden="true">
        <span className="yir-key yir-key-ink">Logged</span>
        <span className="yir-key yir-key-blue">Longest streak</span>
        <span className="yir-key yir-key-sunk">Quiet day</span>
      </p>
    </>
  );
}

function MonthsChart({ y }: { y: YearInReview }) {
  const W = 374, H = 190, bottom = 24, top = 8;
  const gap = W / y.months.length;
  const max = Math.max(1, ...y.months.flatMap((m) => [m.money_in_minor, m.money_out_minor]));
  const h = (v: number) => (v / max) * (H - top - bottom);
  const bar = Math.min(11, gap / 3);
  const last = y.months[y.months.length - 1]?.month;
  return (
    <>
      <svg className="yir-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Money in and out each month">
        {y.months.map((m, i) => {
          const cx = i * gap + gap / 2;
          const base = H - bottom;
          const now = underway(y) && m.month === last;
          return (
            <g key={m.month}>
              <rect x={cx - bar - 1} y={base - h(m.money_in_minor)} width={bar} height={h(m.money_in_minor)} rx="2" className="yir-in" />
              <rect x={cx + 1} y={base - h(m.money_out_minor)} width={bar} height={h(m.money_out_minor)} rx="2" className="yir-out" />
              <text x={cx} y={H - 4} textAnchor="middle" className={now ? 'is-now' : undefined}>
                {monthLetter(m.month)}
              </text>
              {now && <rect x={cx - 3} y={base + 3} width="6" height="6" className="yir-fix" />}
            </g>
          );
        })}
      </svg>
      <p className="yir-legend" aria-hidden="true">
        <span className="yir-key yir-key-in">Money in</span>
        <span className="yir-key yir-key-out">Money out</span>
      </p>
    </>
  );
}

function WeekdayChart({ y }: { y: YearInReview }) {
  const W = 374, H = 150, gap = W / 7;
  const max = Math.max(1, ...y.weekdays.map((d) => d.count));
  const busiest = busiestWeekday(y).isodow;
  return (
    <svg className="yir-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Purchases on each day of the week">
      {y.weekdays.map((d, i) => {
        const h = (d.count / max) * (H - 44);
        const cx = i * gap + gap / 2;
        return (
          <g key={d.isodow}>
            <rect x={cx - 16} y={H - 22 - h} width="32" height={h} rx="4" className={d.isodow === busiest ? 'yir-in' : 'yir-out'} />
            <text x={cx} y={H - 28 - h} textAnchor="middle">
              {d.count}
            </text>
            <text x={cx} y={H - 5} textAnchor="middle">
              {(WEEKDAYS[i] ?? '').slice(0, 3)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function NetWorthLine({ y }: { y: YearInReview }) {
  const W = 374, H = 170, pad = 14, foot = 18;
  const points = [y.net_worth_start_minor, ...y.months.map((m) => m.net_worth_minor ?? y.net_worth_start_minor)];
  const lo = Math.min(...points), hi = Math.max(...points);
  const x = (i: number) => pad + (i / Math.max(1, points.length - 1)) * (W - pad * 2);
  const yy = (v: number) => pad + (hi === lo ? 0.5 : 1 - (v - lo) / (hi - lo)) * (H - pad * 2 - foot);
  const line = points.map((v, i) => `${i ? 'L' : 'M'}${Math.round(x(i) * 10) / 10},${Math.round(yy(v) * 10) / 10}`).join('');
  const end = points.length - 1;
  return (
    <svg className="yir-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Net worth at the end of each month">
      <path d={`${line}L${x(end)},${H - foot}L${x(0)},${H - foot}Z`} className="yir-area" />
      <path d={line} className="yir-line" />
      <rect x={x(end) - 4} y={yy(points[end] ?? 0) - 4} width="8" height="8" className={underway(y) ? 'yir-fix' : 'yir-end'} />
      <text x={pad} y={H - 2}>
        {formatDateShort(y.from)}
      </text>
      <text x={W - pad} y={H - 2} textAnchor="end" className={underway(y) ? 'is-now' : undefined}>
        {underway(y) ? 'Now' : 'Dec 31'}
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// The cards
// ---------------------------------------------------------------------------

export function Intro({ y, years, onStart, onYear }: CardProps & { years: number[]; onStart: () => void; onYear: (year: number) => void }) {
  return (
    <>
      <p className="yir-kicker">
        {y.year} · {formatDateShort(y.from)} – {formatDateShort(y.through)}
      </p>
      <h1 className="yir-h1">
        Your {y.year},<br />
        in money.
      </h1>
      <p className="yir-lede">
        {plural(y.entries, 'entry', 'entries')} across {plural(y.month_count, 'month')}. Here’s what they say about your year.
      </p>
      {years.length > 1 && (
        <div className="yir-years" role="group" aria-label="Year">
          {years.map((year) => (
            <button key={year} type="button" aria-pressed={year === y.year} onClick={() => onYear(year)}>
              {year}
            </button>
          ))}
        </div>
      )}
      <div className="yir-grow" />
      <button type="button" className="yir-cta" onClick={onStart}>
        Let’s go
      </button>
      <p className="yir-foot">Music plays when you start; turn it off any time. Tap the right side for next and the left for back.</p>
    </>
  );
}

function ShowedUp({ y, active }: CardProps) {
  return (
    <>
      <p className="yir-kicker">You showed up</p>
      <p className="yir-huge bracket">
        <CountUp value={y.entries} active={active} />
      </p>
      <p className="yir-lede">
        entries on <b>{y.logged_days.length} of {y.span_days} days</b>.
        {y.streak_ends && y.streak_days > 1 && (
          <>
            {' '}Your longest run was <b>{y.streak_days} days in a row</b>, ending {formatDateShort(y.streak_ends)}.
          </>
        )}
      </p>
      <DayGrid y={y} />
      <p className="yir-foot">Each square is one day, starting {formatDateShort(y.from)}.</p>
    </>
  );
}

function MoneyIn({ y, currency, active }: CardProps) {
  const top = y.income_sources[0];
  return (
    <>
      <p className="yir-kicker">Money in</p>
      <p className="yir-big bracket">
        <CountUp value={y.money_in_minor} currency={currency} active={active} />
      </p>
      <p className="yir-lede">
        came in this year.
        {top && (
          <>
            {' '}<b>{top.label}</b> brought {share(top.total_minor, y.money_in_minor)} of it.
          </>
        )}
      </p>
      <Ranked
        rows={y.income_sources.map((s) => ({
          key: s.label,
          name: s.label,
          detail: plural(s.count, 'payment'),
          figure: <Money minor={s.total_minor} currency={currency} />,
        }))}
      />
      <p className="yir-foot">{plural(y.income_count, 'payment')} in all.</p>
    </>
  );
}

function MoneyOut({ y, currency, active }: CardProps) {
  return (
    <>
      <p className="yir-kicker">Money out</p>
      <p className="yir-big bracket">
        <CountUp value={y.money_out_minor} currency={currency} active={active} />
      </p>
      <p className="yir-lede">
        went out
        {y.typical_month_out_minor !== null && (
          <>
            , about <b><Money minor={y.typical_month_out_minor} currency={currency} /></b> in a typical month
          </>
        )}
        .
      </p>
      <div className="yir-share" aria-hidden="true">
        {y.groups.map((g, i) => (
          <i key={g.label} className={`yir-sw-${Math.min(i, 7) + 1}`} style={{ flexGrow: g.total_minor }} />
        ))}
      </div>
      <ol className="yir-list yir-list-plain">
        {y.groups.slice(0, 6).map((g, i) => (
          <li key={g.label}>
            <span className="yir-name">
              <span className={`yir-swatch yir-sw-${i + 1}`} aria-hidden="true" />
              {g.label}
            </span>
            <span className="yir-figure num">{share(g.total_minor, y.money_out_minor)}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

function TopCategory({ y, currency, active }: CardProps) {
  const [first, ...rest] = y.top_categories;
  if (!first) return null;
  return (
    <>
      <p className="yir-kicker">Your top category</p>
      <h2 className="yir-h2">{first.label}</h2>
      <p className="yir-big bracket">
        <CountUp value={first.total_minor} currency={currency} active={active} />
      </p>
      <p className="yir-lede">across {plural(first.count, 'entry', 'entries')}.{rest.length > 0 && ' The rest of your top five:'}</p>
      {rest.length > 0 && (
        <Ranked
          from={2}
          rows={rest.map((c) => ({
            key: c.category_id,
            name: c.label,
            detail: plural(c.count, 'entry', 'entries'),
            figure: <Money minor={c.total_minor} currency={currency} />,
          }))}
        />
      )}
    </>
  );
}

function MostPlayed({ y, currency, active }: CardProps) {
  const top = y.most_played[0];
  if (!top) return null;
  return (
    <>
      <p className="yir-kicker">Your most-played entry</p>
      <h1 className="yir-h1">“{top.label}”</h1>
      <p className="yir-big bracket">
        <CountUp value={top.count} active={active} />
        <span className="yir-unit"> times</span>
      </p>
      <p className="yir-lede">
        for <Money minor={top.total_minor} currency={currency} /> in all, about{' '}
        <Money minor={Math.round(top.total_minor / top.count)} currency={currency} /> each time.
      </p>
      <Ranked rows={y.most_played.map((p) => ({ key: p.label, name: p.label, detail: p.category ?? undefined, figure: `${p.count}×` }))} />
    </>
  );
}

function Treat({ y, currency, active }: CardProps) {
  const [treat, runnerUp] = y.treats;
  if (!treat) return null;
  return (
    <>
      <p className="yir-kicker">Also on repeat</p>
      <h1 className="yir-h1">{treat.label}.</h1>
      <p className="yir-huge bracket">
        <CountUp value={treat.count} active={active} />
      </p>
      <p className="yir-lede">
        times this year, for <Money minor={treat.total_minor} currency={currency} /> in all.
      </p>
      <div className="yir-grow" />
      {runnerUp && (
        <p className="yir-foot">
          Runner-up: {runnerUp.label}, {plural(runnerUp.count, 'time')}.
        </p>
      )}
    </>
  );
}

function BigOne({ y, currency, active }: CardProps) {
  const [first, ...rest] = y.biggest;
  if (!first) return null;
  return (
    <>
      <p className="yir-kicker">The big one</p>
      <h1 className="yir-h1">{first.label}</h1>
      <p className="yir-big bracket">
        <CountUp value={first.amount_minor} currency={currency} active={active} />
      </p>
      <p className="yir-lede">on {formatDate(first.on)}, your largest one-off purchase of the year.</p>
      {rest.length > 0 && (
        <ol className="yir-list yir-list-plain">
          {rest.map((b) => (
            <li key={`${b.label}-${b.on}-${b.amount_minor}`}>
              <span className="yir-name">
                {b.label}
                <small>
                  {formatDateShort(b.on)}
                  {b.category && ` · ${b.category}`}
                </small>
              </span>
              <span className="yir-figure">
                <Money minor={b.amount_minor} currency={currency} />
              </span>
            </li>
          ))}
        </ol>
      )}
      {y.smallest && (
        <p className="yir-foot">
          And the smallest: <Money minor={y.smallest.amount_minor} currency={currency} /> for “{y.smallest.label}” on{' '}
          {formatDateShort(y.smallest.on)}.
        </p>
      )}
    </>
  );
}

function Months({ y, currency }: CardProps) {
  const ahead = monthsAhead(y);
  const spent = peakMonth(y, 'money_out_minor');
  const earned = peakMonth(y, 'money_in_minor');
  const last = y.months[y.months.length - 1];
  return (
    <>
      <p className="yir-kicker">Month by month</p>
      <h2 className="yir-h2">
        {ahead > 0 ? (
          <>
            More came in than went out in{' '}
            <span className="bracket yir-bracket-inline">
              {ahead} of {y.months.length}
            </span>{' '}
            months.
          </>
        ) : (
          'Money in and out, month by month.'
        )}
      </h2>
      <MonthsChart y={y} />
      <p className="yir-lede">
        {monthName(spent.month)} spent the most (<Money minor={spent.money_out_minor} currency={currency} />).{' '}
        {monthName(earned.month)} brought in the most (<Money minor={earned.money_in_minor} currency={currency} />).
      </p>
      {underway(y) && last && (
        <p className="yir-foot">
          {monthName(last.month)} is still underway: this runs to {formatDateShort(y.through)}.
        </p>
      )}
    </>
  );
}

function Rhythm({ y, currency }: CardProps) {
  const busiest = busiestWeekday(y);
  const heaviest = heaviestWeekday(y);
  const day = WEEKDAYS[busiest.isodow - 1];
  return (
    <>
      <p className="yir-kicker">Your rhythm</p>
      <h2 className="yir-h2">
        <span className="bracket yir-bracket-inline">{day}</span> was your busiest day.
      </h2>
      <WeekdayChart y={y} />
      <p className="yir-lede">
        {plural(busiest.count, 'purchase')} landed on a {day}. {WEEKDAYS[heaviest.isodow - 1]}s moved the most money (
        <Money minor={heaviest.total_minor} currency={currency} />
        ).
      </p>
      <p className="yir-foot">And {plural(y.no_spend_days, 'day')} with nothing spent at all.</p>
    </>
  );
}

function PaidYourself({ y, currency, active }: CardProps) {
  const steadiest = y.steadiest_funds;
  return (
    <>
      <p className="yir-kicker">You paid yourself</p>
      <p className="yir-big bracket">
        <CountUp value={y.saved_minor} currency={currency} active={active} />
      </p>
      <p className="yir-lede">
        moved into your goals, in <b>{y.months_saved} of {y.month_count} months</b>.
        {y.funds[0] && (
          <>
            {' '}<b>{y.funds[0].label}</b> got the most.
          </>
        )}
      </p>
      <Ranked
        rows={y.funds.map((f) => ({
          key: f.goal_id,
          name: f.label,
          detail: plural(f.count, 'deposit'),
          figure: <Money minor={f.total_minor} currency={currency} />,
        }))}
      />
      {y.steadiest_deposits > 1 && (
        <p className="yir-foot">
          Most steady: {listOf(steadiest)} {steadiest.length > 1 ? 'each got' : 'got'} a deposit {y.steadiest_deposits} times.
        </p>
      )}
    </>
  );
}

function WhereYouStand({ y, currency, active }: CardProps) {
  const { delta, percent } = netWorthChange(y);
  return (
    <>
      <p className="yir-kicker">Where you stand</p>
      <h2 className="yir-h2">{whereYouStandTitle(y)}</h2>
      <p className="yir-lede">
        Net worth went from <Money minor={y.net_worth_start_minor} currency={currency} /> on {formatDateShort(y.from)} to
      </p>
      <p className="yir-big bracket">
        <CountUp value={y.net_worth_end_minor} currency={currency} active={active} />
      </p>
      <NetWorthLine y={y} />
      <p className="yir-foot">
        <Money minor={delta} currency={currency} signed />
        {percent !== null && ` · ${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`} since{' '}
        {formatDateShort(y.from)}. Accounts left out of net worth aren’t counted.
      </p>
    </>
  );
}

function Personality({ y }: CardProps) {
  const p = personality(y);
  return (
    <>
      <p className="yir-kicker">Your money personality</p>
      <h1 className="yir-h1">{p.title}.</h1>
      <p className="yir-lede">{p.line}</p>
      <ul className="yir-traits">
        {p.traits.map((t) => (
          <li key={t.name}>
            <b>{t.name}</b>
            <span>{t.detail}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function Summary({ y, currency, onReplay, onClose }: CardProps & { onReplay: () => void; onClose: () => void }) {
  const { percent, delta } = netWorthChange(y);
  const tiles: { label: string; value: ReactNode; detail: ReactNode; key?: boolean }[] = [
    { label: 'Entries logged', value: y.entries.toLocaleString('en-US'), detail: `${y.streak_days}-day best streak` },
    {
      label: 'Net worth',
      value: percent !== null ? `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%` : <Money minor={delta} currency={currency} />,
      detail: (
        <>
          <Money minor={y.net_worth_end_minor} currency={currency} /> now
        </>
      ),
      key: true,
    },
    ...(y.top_categories[0]
      ? [{ label: 'Top category', value: y.top_categories[0].label, detail: <Money minor={y.top_categories[0].total_minor} currency={currency} /> }]
      : []),
    ...(y.most_played[0] ? [{ label: 'Most-played', value: y.most_played[0].label, detail: plural(y.most_played[0].count, 'time') }] : []),
    ...(y.saved_minor > 0
      ? [{ label: 'Paid yourself', value: <Money minor={y.saved_minor} currency={currency} />, detail: y.funds[0] ? `${y.funds[0].label} got the most` : '' }]
      : []),
    ...(y.biggest[0] ? [{ label: 'The big one', value: y.biggest[0].label, detail: <Money minor={y.biggest[0].amount_minor} currency={currency} /> }] : []),
  ];
  return (
    <>
      <p className="yir-kicker">{y.year} in review</p>
      <h2 className="yir-h2">Know where you stand.</h2>
      <div className="yir-tiles">
        {tiles.map((t) => (
          <div className="yir-tile" key={t.label}>
            <span>{t.label}</span>
            <b className={t.key ? 'bracket yir-bracket-inline' : undefined}>{t.value}</b>
            <small>{t.detail}</small>
          </div>
        ))}
      </div>
      <div className="yir-grow" />
      <div className="yir-actions">
        <button type="button" className="yir-cta" onClick={onReplay}>
          Watch again
        </button>
        <button type="button" className="yir-cta is-quiet" onClick={onClose}>
          Done
        </button>
      </div>
    </>
  );
}

export const CARD_BODIES: Partial<Record<CardId, (props: CardProps) => ReactNode>> = {
  'showed-up': ShowedUp,
  'money-in': MoneyIn,
  'money-out': MoneyOut,
  'top-category': TopCategory,
  'most-played': MostPlayed,
  treat: Treat,
  'big-one': BigOne,
  months: Months,
  rhythm: Rhythm,
  'paid-yourself': PaidYourself,
  'where-you-stand': WhereYouStand,
  personality: Personality,
};
