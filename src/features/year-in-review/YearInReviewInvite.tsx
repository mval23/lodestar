import { useState } from 'react';
import { Link } from 'react-router';
import { X } from 'lucide-react';
import { LogoSymbol } from '../../ui/Logo';
import { useFirstActivityMonth } from '../reports/queries';
import { invitationYear } from './queries';

// On Overview in December and January only: an invitation to the year's
// review, until it is dismissed for that year. The rest of the year it
// lives on the Reports hub.

const dismissedKey = (year: number) => `lodestar.year-in-review.dismissed.${year}`;

function isDismissed(year: number): boolean {
  try {
    return localStorage.getItem(dismissedKey(year)) === '1';
  } catch {
    return false;
  }
}

export function YearInReviewInvite({ today }: { today: string }) {
  const year = invitationYear(today);
  const firstMonth = useFirstActivityMonth();
  const [dismissed, setDismissed] = useState(() => (year === null ? true : isDismissed(year)));
  const hasYear = Boolean(firstMonth.data && year !== null && Number(firstMonth.data.slice(0, 4)) <= year);
  if (year === null || dismissed || !hasYear) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(dismissedKey(year), '1');
    } catch {
      // private mode: hidden for this visit only
    }
    setDismissed(true);
  };

  return (
    <section className="yir-invite theme-dark" aria-label={`Your ${year} in review`}>
      <LogoSymbol size={24} />
      <div className="yir-invite-text">
        <strong>Your {year} in review is ready</strong>
        <span>A look back at your year in money, with music.</span>
      </div>
      <Link className="yir-cta" to={`/year-in-review/${year}`}>
        Play
      </Link>
      <button type="button" className="yir-icon" aria-label={`Hide the ${year} review from Overview`} onClick={dismiss}>
        <X size={18} strokeWidth={1.75} />
      </button>
    </section>
  );
}
