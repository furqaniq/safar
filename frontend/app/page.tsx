'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getSession, homeFor } from '@/lib/api';

const STEPS = [
  ['Set your pickup and drop-off', 'Tap the map or choose a place like Liberty Market or Emporium Mall.'],
  ['See the fare, then make your offer', 'The fare is fixed upfront. Raise it to find a driver faster, or lower it by up to 20%.'],
  ['Track your driver', 'Watch the car on the map and share the trip with family in one tap.'],
  ['Pay in cash or from your wallet', 'Rate your driver, and add a tip if you like.'],
];

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    const s = getSession();
    if (s) router.replace(homeFor(s.user.role));
  }, [router]);

  return (
    <>
      <section className="hero">
        <div className="hero-inner">
          <p className="hero-urdu" lang="ur" aria-hidden="true">سفر</p>
          <div className="hero-text">
          <h1>Rides across Lahore at a fare you agree&nbsp;to.</h1>
          <p className="hero-lede">
            See the price before you book and adjust it if you want. Drivers keep 90% of every fare.
          </p>
          <div className="hero-actions">
            <Link href="/signup" className="btn accent">Book your first ride</Link>
            <Link href="/signup" className="btn on-dark">Drive with Safar</Link>
          </div>
          <p className="hero-login">Already have an account? <Link href="/login">Log in</Link></p>
          </div>
        </div>
      </section>

      <section className="landing-section">
        <h2>How a ride works</h2>
        <ol className="steps">
          {STEPS.map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="landing-section split">
        <div>
          <h2>For drivers</h2>
          <p>A flat 10% commission. You see where the passenger is going before you accept, so you never get stuck with a trip you didn&apos;t want.</p>
        </div>
        <div>
          <h2>For safety</h2>
          <p>An SOS button on every trip reaches our safety team instantly. Women riders can choose to be matched with women drivers only.</p>
        </div>
      </section>
    </>
  );
}
