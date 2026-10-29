'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { apiBase, getSession, homeFor, Role, SessionUser } from './api';

/** Redirects to /login (or the right home) unless the user has the given role. */
export function useRequireRole(role: Role) {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  useEffect(() => {
    const s = getSession();
    if (!s) router.replace('/login');
    else if (s.user.role !== role) router.replace(homeFor(s.user.role));
    else setUser(s.user);
  }, [role, router]);
  return user;
}

/** Live socket connection; handlers are kept fresh without reconnecting. */
export function useSocket(enabled: boolean, handlers: Record<string, (data: any) => void>) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const s = getSession();
    if (!enabled || !s) return;
    const socket: Socket = io(apiBase(), { auth: { token: s.token }, transports: ['websocket', 'polling'], extraHeaders: { 'ngrok-skip-browser-warning': '1' } });
    socket.onAny((event, data) => ref.current[event]?.(data));
    return () => {
      socket.disconnect();
    };
  }, [enabled]);
}

/** Runs fn now and then every `ms` while enabled. */
export function useInterval(fn: () => void, ms: number, enabled = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!enabled) return;
    ref.current();
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [ms, enabled]);
}
