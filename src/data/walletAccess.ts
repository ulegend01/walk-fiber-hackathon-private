import { useCallback, useState } from 'react';

import { apiRequest, getApiToken } from '../api/client';
import { useRefreshOn } from './refresh';

/** True only when the signed-in account is authorised for the experimental custodial testnet wallet.
 *  Ordinary users never see wallet entry points. The server enforces access regardless of what the app shows. */
export type WalletStatus = { enabled: boolean; attention: boolean; availableShannons: string | null };

/** Authorisation plus a small "something needs you" signal (a reward ready to claim, or a payment in progress). */
export function useWalletStatus(): WalletStatus {
  const [status, setStatus] = useState<WalletStatus>({ enabled: false, attention: false, availableShannons: null });
  const check = useCallback(async () => {
    try {
      if (!(await getApiToken())) { setStatus({ enabled: false, attention: false, availableShannons: null }); return; }
      const data = await apiRequest<{ enabled?: boolean; availableShannons?: string; rewardsToClaim?: unknown[]; pendingWithdrawals?: unknown[]; pendingDeposits?: unknown[] }>('/v1/wallet');
      setStatus({ enabled: Boolean(data.enabled), attention: Boolean(data.rewardsToClaim?.length || data.pendingWithdrawals?.length || data.pendingDeposits?.length), availableShannons: data.availableShannons ?? null });
    } catch { setStatus({ enabled: false, attention: false, availableShannons: null }); }
  }, []);
  useRefreshOn(check, { topics: ['wallet', 'account', 'claims'] });
  return status;
}

export function useWalletEnabled() {
  return useWalletStatus().enabled;
}
