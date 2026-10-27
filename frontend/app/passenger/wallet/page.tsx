'use client';

import { useEffect, useState } from 'react';
import { api, pkr } from '@/lib/api';
import { useRequireRole } from '@/lib/hooks';

type Wallet = { balance: number; transactions: { id: string; type: string; amount: number; note: string; createdAt: string }[] };

const TYPE_LABEL: Record<string, string> = {
  TOPUP: 'Top-up',
  RIDE_PAYMENT: 'Ride payment',
  TIP: 'Tip',
  RIDE_EARNING: 'Ride earning',
  COMMISSION: 'Commission',
};

export default function WalletPage() {
  const user = useRequireRole('PASSENGER');
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (user) api<Wallet>('/wallet').then(setWallet);
  }, [user]);

  async function topUp(amount: number) {
    setError('');
    try {
      setWallet(await api<Wallet>('/wallet/topup', { body: { amount } }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!wallet) return null;

  return (
    <div className="narrow">
      <div className="balance-panel">
        <p>Wallet balance</p>
        <p className="balance" data-testid="wallet-balance">{pkr(wallet.balance)}</p>
        <p className="balance-note">Pay for rides and tips from here. Top-ups below are for the demo; JazzCash, Easypaisa and cards are coming.</p>
        <div className="row">
          {[500, 1000, 2000].map((a) => (
            <button key={a} className="btn on-dark" onClick={() => topUp(a)} data-testid={`topup-${a}`}>Add {a.toLocaleString('en-PK')}</button>
          ))}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      <h2>Transactions</h2>
      {wallet.transactions.length === 0 ? (
        <p className="muted">No transactions yet. Top up above or pay a ride by wallet.</p>
      ) : (
        <ul className="tx-list">
          {wallet.transactions.map((t) => (
            <li key={t.id}>
              <div>
                <strong>{TYPE_LABEL[t.type] ?? t.type}</strong>
                <span className="muted">
                  {new Date(t.createdAt).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                </span>
              </div>
              <strong className={t.amount < 0 ? 'tx-out' : 'tx-in'}>
                {t.amount < 0 ? '−' : '+'}{pkr(Math.abs(t.amount))}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
