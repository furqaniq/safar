'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clearSession, getSession, homeFor, SessionUser } from '@/lib/api';

export default function Header() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const path = usePathname();
  const router = useRouter();
  useEffect(() => setUser(getSession()?.user ?? null), [path]);

  const links =
    user?.role === 'PASSENGER'
      ? [['/passenger', 'Ride'], ['/history', 'Trips'], ['/passenger/wallet', 'Wallet']]
      : user?.role === 'DRIVER'
        ? [['/driver', 'Drive'], ['/history', 'Trips']]
        : user?.role === 'ADMIN'
          ? [['/admin', 'Dashboard']]
          : [];

  return (
    <header className="header">
      <Link href={user ? homeFor(user.role) : '/'} className="brand">
        <span className="brand-urdu" lang="ur">سفر</span>
        <span className="brand-latin">Safar</span>
      </Link>
      <nav>
        {links.map(([href, label]) => (
          <Link key={href} href={href} className={path === href ? 'active' : ''}>
            {label}
          </Link>
        ))}
        {user ? (
          <button
            className="link-btn"
            data-testid="logout"
            onClick={() => {
              clearSession();
              setUser(null);
              router.push('/login');
            }}
          >
            Log out
          </button>
        ) : (
          path !== '/login' && <Link href="/login">Log in</Link>
        )}
      </nav>
    </header>
  );
}
