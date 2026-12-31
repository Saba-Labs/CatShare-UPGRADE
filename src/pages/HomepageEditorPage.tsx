import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useEffect, useMemo, useState, useLayoutEffect } from 'react';
import { getSellerStore, type Store, type StorePublic } from '../services/storeService';
import { ensureCataloguesForStorefront, getAllCatalogues } from '../config/catalogueConfig';
import { isOfflineBuilderMode } from '../config/offlineBuilder';
import { readCachedSellerStore } from '../utils/storePageCache';
import { getPersistedAuthUserId } from '../utils/authUserId';
import HomepageBuilder from '../components/HomepageBuilder/HomepageBuilder';
import { DEFAULT_CHECKOUT_SETTINGS } from '../types/checkoutSettings';
import { builderAccess } from '../utils/planSession';
import StoreLayout from './store/components/StoreLayout';

function HomepageBuilderShell({ children }: { children: React.ReactNode }) {
  return (
    <StoreLayout immersive hideBottomNav>
      {children}
    </StoreLayout>
  );
}

const STORE_FETCH_TIMEOUT_MS = isOfflineBuilderMode() ? 1_500 : 6_000;

/** Minimal local store so the editor can open without a Supabase round-trip. */
function buildLocalFallbackStore(uid: string): Store {
  return {
    id: `local-${uid}`,
    sellerUserId: uid,
    storeSlug: 'preview',
    catalogueId: '',
    createdAt: new Date().toISOString(),
    isLive: false,
    storeWhatsapp: null,
    minimumOrderValue: null,
    viewMode: 'grid',
    homepageEnabled: true,
    websiteModeEnabled: true,
    customHostname: null,
    customDomainStatus: null,
    maintenanceMode: false,
    checkoutSettings: { ...DEFAULT_CHECKOUT_SETTINGS },
  };
}

function toBuilderStorePublic(store: Store, sellerUserId: string): StorePublic {
  return {
    id: store.id,
    storeId: store.id,
    sellerUserId: store.sellerUserId || sellerUserId,
    storeSlug: store.storeSlug,
    catalogueId: store.catalogueId,
    sellerCurrencyCode: 'INR',
    sellerLogoUrl: '',
    createdAt: store.createdAt,
    storeWhatsapp: store.storeWhatsapp,
    minimumOrderValue: store.minimumOrderValue,
    viewMode: store.viewMode,
    isLive: store.isLive,
    maintenanceMode: store.maintenanceMode,
    homepageEnabled: store.homepageEnabled,
    websiteModeEnabled: store.websiteModeEnabled,
    checkoutSettings: store.checkoutSettings,
    productCategories: store.productCategories,
  };
}

export default function HomepageEditorPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { isPro, loading: checking, verificationFailed, refresh } = useSubscription();
  const access = builderAccess(isPro, checking, !!verificationFailed);
  const [slow,setSlow]=useState(false);
  useEffect(()=>{
    if(access!=='checking'){setSlow(false);return}
    const timer=window.setTimeout(()=>setSlow(true),20000);
    return ()=>window.clearTimeout(timer);
  },[access]);
  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);

  const effectiveUid = user?.uid ?? getPersistedAuthUserId() ?? null;

  useLayoutEffect(() => {
    if (!effectiveUid) return;
    const cached = readCachedSellerStore(effectiveUid);
    if (cached) {
      setStore(cached);
      setLoading(false);
    }
  }, [effectiveUid]);

  const catalogues = useMemo(
    () =>
      store && effectiveUid
        ? ensureCataloguesForStorefront(getAllCatalogues(effectiveUid), store.catalogueId)
        : [],
    [effectiveUid, store]
  );

  const builderStore = useMemo(
    () => (store && effectiveUid ? toBuilderStorePublic(store, effectiveUid) : null),
    [store, effectiveUid]
  );

  useEffect(() => {
    let cancelled = false;

    const loadStore = async () => {
      if (!effectiveUid) {
        setLoading(false);
        return;
      }

      const cached = readCachedSellerStore(effectiveUid);

      if (isOfflineBuilderMode()) {
        setStore(cached ?? buildLocalFallbackStore(effectiveUid));
        setLoading(false);
        if (!cached) {
          showToast('Website builder is offline — layouts save on this device', 'warning');
        }
        return;
      }

      if (cached) {
        setStore(cached);
        setLoading(false);
        getSellerStore(effectiveUid)
          .then((result) => {
            if (!cancelled && result.success && result.data) setStore(result.data);
          })
          .catch(() => {/* offline: keep cached store */});
        return;
      }

      try {
        setLoading(true);
        type StoreResult = Awaited<ReturnType<typeof getSellerStore>>;
        const result = await Promise.race<StoreResult>([
          getSellerStore(effectiveUid),
          new Promise<StoreResult>((resolve) =>
            setTimeout(() => resolve({ success: false, error: 'Store fetch timed out' }), STORE_FETCH_TIMEOUT_MS)
          ),
        ]);

        if (cancelled) return;

        if (result.success && result.data) {
          setStore(result.data);
        } else {
          setStore(buildLocalFallbackStore(effectiveUid));
          showToast('Editing offline — changes are saved locally', 'warning');
        }
      } catch (error) {
        if (cancelled) return;
        console.error('Error loading store:', error);
        setStore(buildLocalFallbackStore(effectiveUid));
        showToast('Editing offline — changes are saved locally', 'warning');
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadStore();

    return () => {
      cancelled = true;
    };
  }, [effectiveUid, showToast]);

  if (loading) {
    return (
      <HomepageBuilderShell>
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-12">
          <div className="animate-pulse space-y-4 w-full max-w-md">
            <div className="h-24 rounded-xl bg-gray-200 dark:bg-gray-800" />
            <div className="h-3 w-2/3 rounded bg-gray-200 dark:bg-gray-800" />
          </div>
          <p className="mt-4 text-sm text-gray-600 dark:text-gray-400">Preparing homepage builder…</p>
        </div>
      </HomepageBuilderShell>
    );
  }

  if (!effectiveUid) {
    return (
      <HomepageBuilderShell>
        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <div className="max-w-md w-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 shadow-sm text-center">
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">
              Sign in to edit your website
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
              Or open the app once while online so your account is cached on this device.
            </p>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors"
            >
              Log in
            </button>
          </div>
        </div>
      </HomepageBuilderShell>
    );
  }

  if (!store) {
    return (
      <HomepageBuilderShell>
        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <div className="max-w-md w-full rounded-2xl border border-red-200 dark:border-red-900/40 bg-white dark:bg-gray-900 p-6 shadow-sm text-center">
            <div className="text-4xl mb-2" aria-hidden>⚠️</div>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-gray-100 mb-2">
              Unable to Load Store
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-5">
              There was an error loading your store. Please try refreshing the page or go back to
              the store page.
            </p>
            <button
              type="button"
              onClick={() => navigate('/store')}
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors"
            >
              Go Back to Store
            </button>
          </div>
        </div>
      </HomepageBuilderShell>
    );
  }

  if (access !== 'editor') {
    const waiting = access === 'checking' && !slow;
    const locked = access === 'locked';
    return (
      <HomepageBuilderShell>
        <div className="flex flex-1 flex-col px-6 py-8">
          <button type="button" onClick={() => navigate('/store')}
            className="self-start mb-6 text-sm font-medium text-blue-600 dark:text-blue-400">
            ← Back to Store
          </button>
          <section className="m-auto w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm dark:bg-gray-900">
            <h1 className="text-xl font-semibold text-gray-900 dark:text-white">Homepage Builder</h1>
            <p role="status" className="mt-3 text-sm text-gray-600 dark:text-gray-300">
              {waiting ? 'Checking your plan…' : locked ? 'Homepage Builder is included with CatShare Pro.' :
               'We couldn’t verify your plan. Check your connection and try again. Your saved homepage is unchanged.'}
            </p>
            {waiting ? <div className="mx-auto mt-5 h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" aria-hidden/> :
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button type="button" className="rounded-xl bg-blue-600 px-4 py-2 text-white"
                  onClick={()=>checking ? window.location.reload() : void refresh()}>
                  {locked ? 'Recheck plan' : checking ? 'Reload builder' : 'Try again'}
                </button>
                {locked && <button type="button" className="rounded-xl px-4 py-2 text-blue-600" onClick={()=>navigate('/settings/pro')}>View Pro plan</button>}
              </div>}
          </section>
        </div>
      </HomepageBuilderShell>
    );
  }

  return (
    <HomepageBuilderShell>
      <div className="flex min-h-0 flex-1 flex-col">
        <HomepageBuilder
          storeId={store.id}
          storeSlug={store.storeSlug}
          sellerUserId={store.sellerUserId || effectiveUid}
          store={builderStore}
          catalogues={catalogues}
          catalogueId={store.catalogueId}
          storeWhatsapp={store.storeWhatsapp}
          onClose={() => navigate('/store')}
        />
      </div>
    </HomepageBuilderShell>
  );
}
