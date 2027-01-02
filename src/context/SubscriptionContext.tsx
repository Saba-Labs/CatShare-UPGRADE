import {activeBusiness,businessStage} from '../ownership/sellerScope.mjs';
import {planSession} from '../utils/planSession';
import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { TRIAL_DAYS_UI_FALLBACK } from '../config/freeTierLimits';
import { useAuth } from './AuthContext';
import { getPersistedAuthUserId } from '../utils/authUserId';
import { resolveApiBaseUrl } from '../utils/apiBaseUrl';
import type { UserSubscriptionInfo } from '../utils/subscriptionDisplay';
import {
  clearCachedEntitlement,
  readCachedEntitlement,
  writeCachedEntitlement,
  normalizeCachedEntitlement,
  type CachedEntitlement,
} from '../utils/subscriptionCache';

type SubscriptionContextValue = {
  /** Full Pro access (paid subscription or active free trial). */
  isPro: boolean;
  /** Purchased subscription or lifetime (not trial-only). */
  isPaidPro: boolean;
  /** Free trial still active (Pro features via trial, no purchase yet). */
  isTrialActive: boolean;
  /** ISO date when the Pro trial ends (from account creation; length is `trialDays`). */
  trialEndsAt: string | null;
  /** Trial length in days from server (`/api/subscription`); use for UI copy. */
  trialDays: number;
  /** Paid subscription record from server (plan, expiry, status). */
  subscription: UserSubscriptionInfo | null;
  /** True while entitlement for the current user is still being resolved. */
  loading: boolean;
  verificationFailed?: boolean;
  refresh: () => Promise<void>;
};

const SubscriptionContext = createContext<SubscriptionContextValue | undefined>(undefined);

const EMPTY_ENTITLEMENT: CachedEntitlement = {
  isPro: false,
  isPaidPro: false,
  isTrialActive: false,
  trialEndsAt: null,
  trialDays: TRIAL_DAYS_UI_FALLBACK,
  subscription: null,
};

function parseSubscriptionResponse(json: unknown): CachedEntitlement | null {
  if (!json || typeof json !== 'object') return null;
  const payload = json as Record<string, unknown>;
  const nextTrialDays =
    typeof payload.trialDays === 'number' && Number.isFinite(payload.trialDays) && payload.trialDays > 0
      ? payload.trialDays
      : TRIAL_DAYS_UI_FALLBACK;
  const nextTrialEnd =
    typeof payload.trialEndsAt === 'string' && payload.trialEndsAt.length > 0
      ? payload.trialEndsAt
      : null;
  const nextSubscription =
    payload.subscription && typeof payload.subscription === 'object'
      ? ({
          platform: (payload.subscription as UserSubscriptionInfo).platform,
          productId: (payload.subscription as UserSubscriptionInfo).productId,
          status: (payload.subscription as UserSubscriptionInfo).status,
          expiresAt: (payload.subscription as UserSubscriptionInfo).expiresAt ?? null,
          createdAt:
            (payload.subscription as UserSubscriptionInfo).createdAt ??
            (payload.subscription as UserSubscriptionInfo).updatedAt,
          updatedAt: (payload.subscription as UserSubscriptionInfo).updatedAt,
        } as UserSubscriptionInfo)
      : null;

  return normalizeCachedEntitlement({
    isPro: !!payload.isPro,
    isPaidPro: !!payload.isPaidPro,
    isTrialActive: !!payload.isTrialActive,
    trialEndsAt: nextTrialEnd,
    trialDays: nextTrialDays,
    subscription: nextSubscription,
  });
}

async function fetchSubscriptionFromServer(accessToken: string): Promise<CachedEntitlement | null> {
  // Keep the Blush preview's authenticated request on its own Vercel deployment.
  // Production, native apps and all other deployments keep their configured API.
  const scope=activeBusiness();
  if(businessStage() && !scope)return null;
  const baseUrl = businessStage() || window.location.origin === 'https://cat-share-upgrade-git-feature-cf53df-bazelwings-7854s-projects.vercel.app'
    ? window.location.origin
    : resolveApiBaseUrl();
  if (!baseUrl) return null;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort('timeout'), 12000);

  try {
    const resp = await fetch(`${baseUrl}/api/subscription`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
        ...(scope ? {'x-cs-business':scope.id,'x-cs-generation':String(scope.generation)} : {}),
      },
      signal: controller.signal,
    });

    if (!resp.ok) {
      console.debug(`Subscription API returned status ${resp.status}`);
      return null;
    }

    const json = await resp.json();
    return parseSubscriptionResponse(json);
  } catch (fetchError) {
    if (fetchError instanceof Error) {
      if (fetchError.name === 'AbortError') {
        console.debug('Subscription fetch timeout');
      } else {
        console.debug('Subscription fetch error:', fetchError.message);
      }
    }
    return null;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export const SubscriptionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const initialEntitlement = useMemo(() => {
    const cached = readCachedEntitlement(getPersistedAuthUserId());
    return cached ?? EMPTY_ENTITLEMENT;
  }, []);
  const [isPro, setIsPro] = useState(initialEntitlement.isPro);
  const [isPaidPro, setIsPaidPro] = useState(initialEntitlement.isPaidPro);
  const [isTrialActive, setIsTrialActive] = useState(initialEntitlement.isTrialActive);
  const [trialEndsAt, setTrialEndsAt] = useState<string | null>(initialEntitlement.trialEndsAt);
  const [trialDays, setTrialDays] = useState<number>(initialEntitlement.trialDays);
  const [subscription, setSubscription] = useState<UserSubscriptionInfo | null>(
    initialEntitlement.subscription
  );
  const [verificationFailed,setVerificationFailed]=useState(false);
  const [loading, setLoading] = useState(true);
  const activeUserIdRef = useRef<string | null>(getPersistedAuthUserId());
  const refreshInFlightRef = useRef<{ uid: string } | null>(null);
  const lastCheck = useRef({ uid: '', until: 0 });

  const setEntitlementState = useCallback((entitlement: CachedEntitlement) => {
    const normalized = normalizeCachedEntitlement(entitlement);
    setIsPro(normalized.isPro);
    setIsPaidPro(normalized.isPaidPro);
    setIsTrialActive(normalized.isTrialActive);
    setTrialEndsAt(normalized.trialEndsAt);
    setTrialDays(normalized.trialDays);
    setSubscription(normalized.subscription);
  }, []);

  const hydrateFromCache = useCallback(
    (userId: string | null | undefined): CachedEntitlement | null => {
      const cached = readCachedEntitlement(userId);
      if (!cached) return null;
      setEntitlementState(cached);
      return cached;
    },
    [setEntitlementState]
  );

  const clearSubscriptionCache = useCallback(() => {
    setVerificationFailed(false);
    lastCheck.current = { uid: '', until: 0 };
    refreshInFlightRef.current = null;
    setEntitlementState(EMPTY_ENTITLEMENT);
    clearCachedEntitlement();
  }, [setEntitlementState]);

  const refresh = useCallback(async (automatic = false, eventToken?: string) => {
    const userId = activeUserIdRef.current;
    if (!userId) return;

    if (refreshInFlightRef.current?.uid === userId) return;
    if (automatic && lastCheck.current.uid === userId && Date.now() < lastCheck.current.until) {
      setLoading(false);
      return;
    }
    const request = { uid: userId };
    const current = () => refreshInFlightRef.current === request && activeUserIdRef.current === userId;
    refreshInFlightRef.current = request;
    setLoading(true);
    setVerificationFailed(false);

    try {
      // Auth events already carry the token. Avoid a nested auth request.
      let accessToken = eventToken;
      if (!accessToken) {
        const {data:{session}}=await planSession(supabase.auth.getSession());
        if (!current()) return;
        if (!session || session.user.id !== userId) {
          setVerificationFailed(true);
          return;
        }
        accessToken=session.access_token;
      }
      const parsed = accessToken ? await fetchSubscriptionFromServer(accessToken) : null;
      if (!current()) return;
      lastCheck.current = { uid: userId, until: Date.now() + (parsed ? 60000 : 15000) };
      if (parsed) {
        setEntitlementState(parsed);
        writeCachedEntitlement(userId, parsed);
        return;
      }

      setVerificationFailed(true);
      hydrateFromCache(userId);
    } catch (error) {
      console.debug(
        'Subscription refresh error:',
        error instanceof Error ? error.message : String(error)
      );
      if (current()) { setVerificationFailed(true); hydrateFromCache(userId); }
    } finally {
      if (refreshInFlightRef.current === request) {
        refreshInFlightRef.current = null;
        setLoading(false);
      }
    }
  }, [hydrateFromCache, setEntitlementState]);

  useEffect(() => {
    const isGuestUser = localStorage.getItem('isOfflineGuest') === 'true';
    if (isGuestUser) {
      activeUserIdRef.current = null;
      clearSubscriptionCache();
      setLoading(false);
      return;
    }

    if (authLoading) return;

    if (!user?.uid) {
      activeUserIdRef.current = null;
      clearSubscriptionCache();
      setLoading(false);
      return;
    }

    if (activeUserIdRef.current !== user.uid) setEntitlementState(EMPTY_ENTITLEMENT);
    activeUserIdRef.current = user.uid;
    hydrateFromCache(user.uid);
    refresh(true).catch(() => setLoading(false));
  }, [user?.uid, authLoading, refresh, clearSubscriptionCache, hydrateFromCache]);

  useEffect(() => {
    const isGuestUser = localStorage.getItem('isOfflineGuest') === 'true';
    if (isGuestUser) return;

    const { data: { subscription: authSubscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return;

      if (event === 'SIGNED_OUT') {
        activeUserIdRef.current = null;
        clearSubscriptionCache();
        setLoading(false);
        return;
      }

      if (
        session?.user &&
        (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'USER_UPDATED')
      ) {
        if (activeUserIdRef.current !== session.user.id) setEntitlementState(EMPTY_ENTITLEMENT);
        activeUserIdRef.current = session.user.id;
        hydrateFromCache(session.user.id);
        refresh(true, session.access_token).catch(() => setLoading(false));
      }
    });

    return () => authSubscription.unsubscribe();
  }, [refresh, clearSubscriptionCache, hydrateFromCache]);

  // Re-check plan when app/tab becomes visible (e.g. after purchase on another device).
  useEffect(() => {
    if (!user?.uid) return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        refresh(true).catch(() => undefined);
      }, 800);
    };

    document.addEventListener('visibilitychange', scheduleRefresh);
    window.addEventListener('pageshow', scheduleRefresh);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', scheduleRefresh);
      window.removeEventListener('pageshow', scheduleRefresh);
    };
  }, [user?.uid, refresh]);

  const value = useMemo(
    () => ({ isPro, isPaidPro, isTrialActive, trialEndsAt, trialDays, subscription, loading, verificationFailed, refresh: () => refresh(false) }),
    [isPro, isPaidPro, isTrialActive, trialEndsAt, trialDays, subscription, loading, verificationFailed, refresh]
  );

  return <SubscriptionContext.Provider value={value}>{children}</SubscriptionContext.Provider>;
};

export function useSubscription(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) throw new Error('useSubscription must be used within SubscriptionProvider');
  return ctx;
}
