import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { getAccountGeneration, subscribeAccountChange } from '../api/client';

/** Changes whenever the signed-in account does (sign-in, sign-out, expired session). Use as a React `key` to discard everything the previous account loaded. */
export function useAccountGeneration() { return useSyncExternalStore(subscribeAccountChange, getAccountGeneration, getAccountGeneration); }

/**
 * One consistent refresh strategy for every server-backed screen:
 *  - when the screen gains focus (including returning from another screen),
 *  - when the app returns to the foreground,
 *  - when an action elsewhere announces that related data changed (emitDataChanged),
 *  - and, only while `poll` is true (a pending payment, say), on a slow interval that stops when the screen
 *    loses focus or the app goes to the background. No continuous background traffic otherwise.
 */
export type DataTopic = 'account' | 'wallet' | 'claims' | 'challenges' | 'community' | 'friends' | 'activity';

const listeners = new Set<(topic: DataTopic) => void>();

/** Announce that data changed so mounted screens that care refetch. Switching accounts emits 'account'. */
export function emitDataChanged(...topics: DataTopic[]) {
  for (const topic of topics) listeners.forEach(listener => listener(topic));
}

export function useRefreshOn(refresh: () => void | Promise<void>, options: { topics?: readonly DataTopic[]; poll?: boolean; pollMs?: number } = {}) {
  const { topics = [], poll = false, pollMs = 15_000 } = options;
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; }, [refresh]);
  const focused = useRef(false);
  const topicKey = topics.join(',');

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void latest.current();
    return () => { focused.current = false; };
  }, []));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state === 'active' && focused.current) void latest.current(); });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const wanted = new Set<string>(['account', ...(topicKey ? topicKey.split(',') : [])]);
    const listener = (topic: DataTopic) => { if (wanted.has(topic)) void latest.current(); };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [topicKey]);

  useEffect(() => {
    if (!poll) return undefined;
    const timer = setInterval(() => { if (focused.current && AppState.currentState === 'active') void latest.current(); }, pollMs);
    return () => clearInterval(timer);
  }, [poll, pollMs]);
}
