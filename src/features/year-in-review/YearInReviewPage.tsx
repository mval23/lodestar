import { useCallback, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { todayInZone } from '../../lib/dates';
import { useCurrency, useProfile } from '../../lib/profile';
import { useMediaQuery } from '../../lib/media';
import { LogoSymbol } from '../../ui/Logo';
import { Notice } from '../../ui/Notice';
import { dataErrorMessage } from '../auth/errors';
import { useFirstActivityMonth } from '../reports/queries';
import { CARD_BODIES, DARK_CARDS, Intro, Summary } from './Cards';
import { LofiMusic, canPlayMusic } from './music';
import { latestReviewYear, reviewYears, useYearInReview } from './queries';
import { storyCards } from './story';

// Year in review: a year of the ledger as a story, one card at a time, to
// an original lo-fi loop. It fills the screen, like a story on a phone; the
// cards advance on their own and can be tapped, swiped or arrowed through.

const CARD_SECONDS = 9;
const MUTED_KEY = 'lodestar.year-in-review.muted';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

export const yearInReviewPath = (year?: number) => (year ? `/year-in-review/${year}` : '/year-in-review');

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function YearInReviewPage() {
  const params = useParams();
  const navigate = useNavigate();
  const profile = useProfile();
  const firstMonth = useFirstActivityMonth();
  const today = todayInZone(profile.data?.timezone);
  const years = reviewYears(today, firstMonth.data ?? null);
  const requested = params.year ? Number(params.year) : latestReviewYear(today);
  const valid = Number.isInteger(requested) && requested >= 1970 && requested <= latestReviewYear(today);
  const review = useYearInReview(valid ? requested : null);
  const close = useCallback(() => navigate('/reports'), [navigate]);

  if (!valid) return <Navigate to={yearInReviewPath()} replace />;

  return (
    <div className="yir-stage">
      {review.isPending ? (
        <div className="yir-frame yir-message">
          <p className="yir-lede">Looking back over {requested}…</p>
        </div>
      ) : review.isError ? (
        <div className="yir-frame yir-message">
          <Notice tone="err">{dataErrorMessage(review.error)}</Notice>
          <button type="button" className="yir-cta is-quiet" onClick={close}>
            Back to Reports
          </button>
        </div>
      ) : review.data.entries === 0 ? (
        <div className="yir-frame yir-message">
          <h1 className="yir-h2">Nothing to look back on for {requested} yet</h1>
          <p className="yir-lede">Year in review draws on your transactions. Once a year has some, its story appears here.</p>
          <button type="button" className="yir-cta is-quiet" onClick={close}>
            Back to Reports
          </button>
        </div>
      ) : (
        <Story key={requested} y={review.data} years={years} onYear={(year) => navigate(yearInReviewPath(year))} onClose={close} />
      )}
    </div>
  );
}

function Story({
  y,
  years,
  onYear,
  onClose,
}: {
  y: NonNullable<ReturnType<typeof useYearInReview>['data']>;
  years: number[];
  onYear: (year: number) => void;
  onClose: () => void;
}) {
  const currency = useCurrency();
  const reduced = useMediaQuery(REDUCED_MOTION);
  const cards = storyCards(y);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(readMuted);
  const [playing, setPlaying] = useState(false);
  const music = useRef<LofiMusic | null>(null);
  const touchX = useRef<number | null>(null);
  const last = cards.length - 1;
  const current = cards[at] ?? 'intro';
  const dark = DARK_CARDS.has(current);
  // The cards move on by themselves once the story has started, unless the
  // reader asked the system for less motion; pausing holds the bar where it is.
  const running = at > 0 && at < last && !reduced;

  // Sound may only start from a tap or a key, so it starts as the story does.
  const startMusic = useCallback(() => {
    if (music.current || !canPlayMusic()) return;
    const player = new LofiMusic();
    if (player.start(muted)) {
      music.current = player;
      setPlaying(true);
    }
  }, [muted]);

  const go = useCallback(
    (to: number) => {
      if (to < 0 || to > last) return;
      if (to > 0) startMusic();
      setAt(to);
    },
    [last, startMusic],
  );

  useEffect(() => () => music.current?.stop(), []);
  useEffect(() => {
    const onVisibility = () => music.current?.setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(at + 1);
      else if (event.key === 'ArrowLeft') go(at - 1);
      else if (event.key === 'Escape') onClose();
      else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [at, go, onClose]);

  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    try {
      localStorage.setItem(MUTED_KEY, next ? '1' : '0');
    } catch {
      // private mode: the choice lasts for this visit
    }
    if (music.current) music.current.setMuted(next);
    else if (!next) startMusic();
  };

  const onTouchStart = (event: TouchEvent) => {
    touchX.current = event.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (event: TouchEvent) => {
    const start = touchX.current;
    touchX.current = null;
    const end = event.changedTouches[0]?.clientX;
    if (start === null || end === undefined || Math.abs(end - start) < 50) return;
    event.preventDefault();
    go(at + (end < start ? 1 : -1));
  };

  return (
    <div className="yir-row">
      <button type="button" className="yir-side" aria-label="Previous card" disabled={at === 0} onClick={() => go(at - 1)}>
        <ChevronLeft size={20} strokeWidth={1.75} aria-hidden />
      </button>
      <main className="yir-frame" aria-label={`${y.year} in review`} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className={`yir-chrome${dark ? ' theme-dark' : ''}`}>
          <div className="yir-bars" aria-hidden="true">
            {cards.map((id, i) => (
              <i key={id}>
                {i < at && <b className="is-full" />}
                {i === at && (
                  <b
                    key={`${id}-${at}`}
                    className={at === last ? 'is-full' : running ? 'is-running' : undefined}
                    style={{ animationDuration: `${CARD_SECONDS}s`, animationPlayState: paused ? 'paused' : 'running' }}
                    onAnimationEnd={() => go(at + 1)}
                  />
                )}
              </i>
            ))}
          </div>
          <div className="yir-top">
            <span className="yir-brand">
              <LogoSymbol size={16} />
              Year in review
            </span>
            <span className="yir-tools">
              {at > 0 && at < last && !reduced && (
                <button type="button" className="yir-icon" aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused((p) => !p)}>
                  {paused ? <Play size={18} strokeWidth={1.75} /> : <Pause size={18} strokeWidth={1.75} />}
                </button>
              )}
              {(playing || at > 0) && canPlayMusic() && (
                <button type="button" className="yir-icon" aria-label={muted ? 'Turn music on' : 'Turn music off'} aria-pressed={!muted} onClick={toggleMuted}>
                  {muted ? <VolumeX size={18} strokeWidth={1.75} /> : <Volume2 size={18} strokeWidth={1.75} />}
                </button>
              )}
              <button type="button" className="yir-icon" aria-label="Close Year in review" onClick={onClose}>
                <X size={18} strokeWidth={1.75} />
              </button>
            </span>
          </div>
        </div>

        <button type="button" className="yir-tap is-back" tabIndex={-1} aria-hidden="true" onClick={() => go(at - 1)} />
        <button type="button" className="yir-tap is-next" tabIndex={-1} aria-hidden="true" onClick={() => go(at + 1)} />

        {cards.map((id, i) => {
          const Body = CARD_BODIES[id];
          const props = { y, currency, active: i === at };
          return (
            <section
              key={id}
              className={`yir-card${DARK_CARDS.has(id) ? ' theme-dark' : ''}${i === at ? ' is-on' : i < at ? ' is-gone' : ''}`}
              aria-hidden={i !== at}
              inert={i !== at}
              aria-label={`Card ${i + 1} of ${cards.length}`}
            >
              {id === 'intro' ? (
                <Intro {...props} years={years} onStart={() => go(1)} onYear={onYear} />
              ) : id === 'summary' ? (
                <Summary {...props} onReplay={() => go(0)} onClose={onClose} />
              ) : Body ? (
                <Body {...props} />
              ) : null}
            </section>
          );
        })}
      </main>
      <button type="button" className="yir-side" aria-label="Next card" disabled={at === last} onClick={() => go(at + 1)}>
        <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}
