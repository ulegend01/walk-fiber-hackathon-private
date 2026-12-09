import { useCallback, useState } from 'react';

import { apiRequest, getApiToken } from '../api/client';
import { useRefreshOn } from './refresh';

/** True only when the signed-in account is authorised for the experimental custodial testnet wallet.
 *  Ordinary users never see wallet entry points. The server enforces access regardless of what the app shows. */
export function useWalletEnabled() {
  const [enabled, setEnabled] = useState(false);
  const check = useCallback(async () => {
    try {
      if (!(await getApiToken())) { setEnabled(false); return; }
      setEnabled(Boolean((await apiRequest<{ enabled?: boolean }>('/v1/wallet')).enabled));
    } catch { setEnabled(false); }
  }, []);
  useRefreshOn(check, { topics: ['wallet'] });
  return enabled;
}
