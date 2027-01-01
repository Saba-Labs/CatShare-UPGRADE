import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useNavigate, useSearchParams, useLocation, Outlet } from "react-router-dom";
import { flushSync } from "react-dom";
import { FiPlus, FiSearch, FiTrash2, FiEdit, FiMenu, FiMessageSquare, FiList, FiImage, FiChevronsDown, FiClock } from "react-icons/fi";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import SideDrawer from "./SideDrawer";
import BulkEdit from "./BulkEdit";
import CatalogueView from "./CatalogueView";
import CataloguesList from "./CataloguesList";
import ManageCatalogues from "./ManageCatalogues";
import ProductPreviewModal from "./ProductPreviewModal";
import ProductHistoryModal from "./components/ProductHistoryModal";
import EmptyStateIntro from "./EmptyStateIntro";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { v4 as uuidv4 } from "uuid";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { MdInventory2 } from "react-icons/md";
import { saveRenderedImage, deleteRenderedImageForProduct } from "./Save";
import { getAllCatalogues, type Catalogue } from "./config/catalogueConfig";
import {
  applyMasterCatalogueStockChange,
  isProductInStockForCatalogue,
  toggleProductStockForCatalogue,
} from "./config/catalogueProductUtils";
import {
  CATALOGUE_WAREHOUSE_STOCK_WARNING,
  isCatalogueLinkedToWarehouse,
} from "./utils/catalogueWarehouseStock";
import RatingModal from "./components/RatingModal";
import PopupLayer from "./components/PopupLayer";
import MainAppBottomNav from "./components/MainAppBottomNav";
import SupportWhatsAppFab from "./components/SupportWhatsAppFab";
import { useAuth } from "./context/AuthContext";
import { useToast } from "./context/ToastContext";
import { useSync } from "./context/SyncContext";
import { useCloudWriteGate } from "./hooks/useCloudWriteGate";
import {
  safeGetFromStorage,
  safeSetInStorage,
  getStorageKey,
  readProductsWithLegacyFallback,
  readDeletedProductsWithLegacyFallback,
} from "./utils/safeStorage";
import { isBrowserOnline } from "./utils/cloudWritePolicy";
import { recordProductHistory } from "./utils/productHistory";
import { fetchSellerCatalogue } from "./services/sellerCatalogueService";
import { getCatalogueRowsFromDeviceStorage } from "./utils/catalogueCachePersist";
import {
  tryReadProductSourceAsDataUrl,
  deleteProductSourceImagesBestEffort,
} from "./utils/productSourceImage";
import { HIDDEN_MENU_UNLOCKED_EVENT } from "./utils/hiddenMenuFeatures";
import { productImageDisplayUrl, parseImageVersionFromUrl } from "./utils/imageUrl";
import {
  getAllProductImageUrlsForDeletion,
  getProductPrimaryImageUrl,
  getProductPrimaryImageVersion,
} from "./utils/productImages";
import { migrateUnkeyedDataToUserKeyed } from "./utils/dataMigration";
import {
  hasSellerCatalogueCloudHydrated,
  markSellerCatalogueCloudHydrated,
} from "./utils/catalogueSessionHydration";
import Lottie from "lottie-react";
import syncAnimationData from "./loading.json";

const PRODUCT_SCROLL_KEY = "productScroll";
/** Lie-fi / hung Supabase: never block Products tab longer than this (Orders-style UX). */
const CATALOGUE_FETCH_TIMEOUT_MS = 22_000;
const SELLER_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pull-to-refresh tuning: distance (px) the user must pull past before release triggers a refresh. */
const PULL_REFRESH_THRESHOLD = 56;
/** Pull-to-refresh tuning: hard cap (px) on how far the rubber-band can stretch. */
const PULL_REFRESH_MAX_DISTANCE = 96;
/** Resting offset (px) the indicator + content hold at while a refresh is in flight. */
const PULL_REFRESH_SETTLE_DISTANCE = 56;
/** How long (ms) the "Updated" success state lingers before the pill collapses back. */
const PULL_REFRESH_SUCCESS_DISPLAY_MS = 1200;
/** Combined height (px) of the fixed black status bar (40px) + sticky products header (h-14 = 56px). The pull indicator is pinned below this so it's never covered by the header's stacking context. */
const PRODUCTS_HEADER_CHROME_HEIGHT = 96;

/** List ↔ shelf, stock in/out: cap “Syncing to cloud” overlay at 1s; Supabase upload continues; skip full cloud re-download. */
function shelfMoveCloudSyncOptions(fullListForPosition: any[], onlyProductIds?: string[]) {
  return {
    skipFullCloudRefresh: true,
    maxSyncUiMs: 1000,
    fullListForPosition,
    ...(onlyProductIds?.length ? { onlyProductIds } : {}),
  };
}

const fabDialSpring = { type: "spring" as const, stiffness: 460, damping: 26, mass: 0.85 };

/** Products tab speed-dial: stagger by index (0 = nearer main FAB). */
const fabDialItem = {
  hidden: { opacity: 0, y: 24, scale: 0.84, rotate: -6 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    rotate: 0,
    transition: { ...fabDialSpring, delay: i * 0.08 },
  }),
  leave: (i: number) => ({
    opacity: 0,
    y: 12,
    scale: 0.9,
    rotate: 4,
    transition: { duration: 0.17, ease: [0.4, 0, 1, 1] as const, delay: (1 - i) * 0.052 },
  }),
};

/**
 * Modern pull-to-refresh pill.
 * - While dragging: a thin ring fills clockwise to show progress toward the release threshold,
 *   and the label crossfades between "Pull to refresh" / "Release to refresh" (mirrors iOS/Android affordance).
 * - While refreshing: the ring becomes an indeterminate spinner and the label reads "Updating…".
 * - On success: the ring morphs into a checkmark with a green "Updated" label for a brief moment.
 * The pill's width springs to fit its content via framer-motion's `layout` animation.
 * Purely presentational — all pull physics stay in the touch handlers below.
 */
function PullToRefreshIndicator({
  justUpdated,
}: {
  /** True for a brief window right after a refresh lands successfully. */
  justUpdated: boolean;
}) {
  // Mild breathing blink while waiting on the user or the network; holds steady once "Updated" lands.
  const blinking = !justUpdated;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={justUpdated ? "updated" : "refreshing"}
        initial={{ opacity: 0 }}
        animate={blinking ? { opacity: [0.55, 1, 0.55] } : { opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={
          blinking
            ? { duration: 1.8, repeat: Infinity, ease: "easeInOut" }
            : { duration: 0.2, ease: "easeOut" }
        }
        className="flex items-center gap-1.5 whitespace-nowrap text-[13.5px] font-medium tracking-tight text-gray-500"
      >
        {!justUpdated && <FiChevronsDown className="h-4 w-4 shrink-0" aria-hidden />}
        {justUpdated ? "Updated" : "Refreshing…"}
      </motion.span>
    </AnimatePresence>
  );
}

/** Read exact scroll: prefer main (the real list scroller); fallback to window if needed. */
function readProductsListScrollY(scrollEl: HTMLElement | null): number {
  if (scrollEl) {
    const st = scrollEl.scrollTop;
    if (st > 0 || scrollEl.scrollHeight > scrollEl.clientHeight + 1) {
      return st;
    }
  }
  return (
    window.scrollY ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  );
}

function persistProductsListScrollForEdit(scrollEl: HTMLElement | null) {
  const y = readProductsListScrollY(scrollEl);
  localStorage.setItem(PRODUCT_SCROLL_KEY, String(y));
}

declare global {
  interface Window {
    __catalogueAppState?: {
      showTutorial: boolean;
      setShowTutorial: React.Dispatch<React.SetStateAction<boolean>>;
    };
    __sideDrawerState?: any;
  }
}

export function openPreviewHtml(id, tab = null) {
  const evt = new CustomEvent("open-preview", { detail: { id, tab } });
  window.dispatchEvent(evt);
}

/** Indices are for the list before the move (@hello-pangea/dnd / react-beautiful-dnd semantics). */
function reorderList<T>(list: T[], startIndex: number, endIndex: number): T[] {
  const result = [...list];
  const [removed] = result.splice(startIndex, 1);
  result.splice(endIndex, 0, removed);
  return result;
}

/** Apply a reordered visible subset onto the full products array (supports search/filter). */
function applyVisibleOrderToProducts(products: any[], visibleBefore: any[], visibleAfter: any[]): any[] {
  const queue = [...visibleAfter];
  const visSet = new Set(visibleBefore.map((p) => p.id));
  return products.map((p) => {
    if (!visSet.has(p.id)) return p;
    return queue.shift() ?? p;
  });
}

export default function CatalogueApp({ products, setProducts, deletedProducts, setDeletedProducts, darkMode, setDarkMode, isRendering: propIsRendering, setIsRendering: propSetIsRendering, renderProgress: propRenderProgress, setRenderProgress: propSetRenderProgress, renderingTotal: propRenderingTotal, setRenderingTotal: propSetRenderingTotal, renderResult: propRenderResult, setRenderResult: propSetRenderResult, showTutorial, setShowTutorial, startupPhase = 'done', catalogueFirstLoadSettled = true, startupStatusText = 'Fetching your catalogue' }: { products: any[]; setProducts: React.Dispatch<React.SetStateAction<any[]>>; deletedProducts: any[]; setDeletedProducts: React.Dispatch<React.SetStateAction<any[]>>; darkMode: boolean; setDarkMode: React.Dispatch<React.SetStateAction<boolean>>; isRendering?: boolean; setIsRendering?: React.Dispatch<React.SetStateAction<boolean>>; renderProgress?: number; setRenderProgress?: React.Dispatch<React.SetStateAction<number>>; renderingTotal?: number; setRenderingTotal?: React.Dispatch<React.SetStateAction<number>>; renderResult?: any; setRenderResult?: React.Dispatch<React.SetStateAction<any>>; showTutorial?: boolean; setShowTutorial?: React.Dispatch<React.SetStateAction<boolean>>; startupPhase?: 'pending' | 'resolving' | 'done'; /** After first load path finished (incl. strict cloud refresh); empty list may show intro */ catalogueFirstLoadSettled?: boolean; startupStatusText?: string }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  /** Mirrors Orders.tsx `loading`: false as soon as device cache has rows; fetch runs without forcing a spinner. */
  const [catalogueLoading, setCatalogueLoading] = useState(true);

  // Match Orders.tsx: always hydrate lists from device cache on uid change before paint (no "keep prev" guard).
  useLayoutEffect(() => {
    if (!user?.uid || user.uid.trim() === '') {
      setCatalogueLoading(true);
      return;
    }
    if (user.isAnonymous && localStorage.getItem('isOfflineGuest') !== 'true') {
      setCatalogueLoading(false);
      return;
    }

    migrateUnkeyedDataToUserKeyed(user.uid);
    const p = readProductsWithLegacyFallback(user.uid);
    const d = readDeletedProductsWithLegacyFallback(user.uid);
    setProducts(p);
    setDeletedProducts(d);
    setCatalogueLoading(p.length === 0 && d.length === 0);
  }, [user?.uid, user?.isAnonymous, setProducts, setDeletedProducts]);

  // Match Orders.tsx: after paint, fetch from network (or offline short-circuit in fetchSellerCatalogue).
  useEffect(() => {
    if (!user?.uid || user.uid.trim() === '') return;
    if (user.isAnonymous && localStorage.getItem('isOfflineGuest') !== 'true') return;

    const isGuest = localStorage.getItem('isOfflineGuest') === 'true';
    if (isGuest) {
      const p = readProductsWithLegacyFallback(user.uid);
      const d = readDeletedProductsWithLegacyFallback(user.uid);
      setProducts(p);
      setDeletedProducts(d);
      setCatalogueLoading(false);
      return;
    }

    if (!SELLER_UUID_RE.test(user.uid)) {
      setCatalogueLoading(false);
      return;
    }

    const uid = user.uid;
    /** Avoid full `fetchAllUserData` on every remount when returning from /orders, /store, etc. */
    if (hasSellerCatalogueCloudHydrated(uid)) {
      setCatalogueLoading(false);
      return;
    }

    let cancelled = false;
    const pCached = readProductsWithLegacyFallback(uid);
    const dCached = readDeletedProductsWithLegacyFallback(uid);

    void (async () => {
      if (pCached.length === 0 && dCached.length === 0) {
        setCatalogueLoading(true);
      }
      try {
        type FetchResult = Awaited<ReturnType<typeof fetchSellerCatalogue>>;
        const raced = await Promise.race<FetchResult>([
          fetchSellerCatalogue(uid, true),
          new Promise<FetchResult>((resolve) =>
            setTimeout(
              () =>
                resolve({
                  data: null,
                  error: new Error('Catalogue fetch timed out'),
                }),
              CATALOGUE_FETCH_TIMEOUT_MS
            )
          ),
        ]);
        if (cancelled) return;

        let { data, error } = raced;

        if (error) {
          console.warn('Catalogue fetch failed or timed out:', error);
          const fallback = getCatalogueRowsFromDeviceStorage(uid);
          if (fallback.products.length > 0 || fallback.deletedProducts.length > 0) {
            setProducts(fallback.products);
            setDeletedProducts(fallback.deletedProducts);
            showToast(
              isBrowserOnline()
                ? 'Could not refresh catalogue. Showing saved list.'
                : 'Showing saved catalogue',
              'info'
            );
          } else if (pCached.length > 0 || dCached.length > 0) {
            setProducts(pCached);
            setDeletedProducts(dCached);
            showToast(
              isBrowserOnline()
                ? 'Could not refresh catalogue. Showing saved list.'
                : 'Showing saved catalogue',
              'info'
            );
          }
          return;
        }

        if (data) {
          let nextP = Array.isArray(data.products) ? data.products : [];
          let nextD = Array.isArray(data.deletedProducts) ? data.deletedProducts : [];
          if (
            nextP.length === 0 &&
            nextD.length === 0 &&
            (pCached.length > 0 || dCached.length > 0)
          ) {
            nextP = pCached;
            nextD = dCached;
          }
          setProducts(nextP);
          setDeletedProducts(nextD);
          if (!cancelled) {
            markSellerCatalogueCloudHydrated(uid);
          }
        }
      } finally {
        if (!cancelled) setCatalogueLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.isAnonymous, setProducts, setDeletedProducts, showToast]);

  const { syncProductsToCloud, isStrictMode } = useSync();
  const { guardCloudWrite, blocked: cloudWriteBlockedOffline } = useCloudWriteGate();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const pathname = location.pathname;
  const tab = pathname === "/catalogues" ? "catalogues" : "products";
  /** Nested routes (e.g. manage-categories) render full-page via Outlet; hide main shell. */
  const isNestedLeafRoute = pathname !== "/" && pathname !== "/catalogues";
  const scrollRef = useRef(null);
  const isNative = Capacitor.getPlatform() !== "web";

  const [catalogues, setCatalogues] = useState<Catalogue[]>([]);
  const [selectedCatalogueInCataloguesTab, setSelectedCatalogueInCataloguesTab] = useState<string | null>(null);
  const [showManageCatalogues, setShowManageCatalogues] = useState(false);
  const [renamingCatalogueIds, setRenamingCatalogueIds] = useState<Set<string>>(new Set());
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [productCountForRating, setProductCountForRating] = useState(0);
  const [historyProduct, setHistoryProduct] = useState<{ id: string; name: string } | null>(null);

  // Listen for catalogue rename events
  useEffect(() => {
    const handleRenameStart = (e: any) => {
      const { id } = e.detail;
      setRenamingCatalogueIds((prev) => new Set(prev).add(id));
    };
    const handleRenameEnd = (e: any) => {
      const { id } = e.detail;
      setRenamingCatalogueIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    };

    window.addEventListener("catalogue-rename-start", handleRenameStart);
    window.addEventListener("catalogue-rename-end", handleRenameEnd);
    return () => {
      window.removeEventListener("catalogue-rename-start", handleRenameStart);
      window.removeEventListener("catalogue-rename-end", handleRenameEnd);
    };
  }, []);

  // Initialize / refresh when auth uid resolves so keyed storage is used (same as other catalogues)
  useEffect(() => {
    const cats = getAllCatalogues(user?.uid);
    setCatalogues(cats);
  }, [user?.uid]);

  // Listen for catalogue changes (e.g., after restore or when ManageCatalogues updates)
  useEffect(() => {
    const handleCataloguesChanged = () => {
      const cats = getAllCatalogues(user?.uid);
      setCatalogues(cats);
      console.log("✅ Catalogues refreshed from event");
    };

    window.addEventListener("catalogues-changed", handleCataloguesChanged);
    return () => window.removeEventListener("catalogues-changed", handleCataloguesChanged);
  }, [user?.uid]);

  // Legacy ?tab=catalogues&catalogue= → /catalogues?catalogue=
  useEffect(() => {
    const catalogueParam = searchParams.get("catalogue");
    const tabParam = searchParams.get("tab");

    if (tabParam === "catalogues" && catalogueParam) {
      navigate(`/catalogues?catalogue=${encodeURIComponent(catalogueParam)}`, { replace: true });
    }
  }, [searchParams, navigate]);

  // /catalogues?catalogue=id — open that catalogue; bare /catalogues — list
  useEffect(() => {
    if (pathname !== "/catalogues") return;
    const catalogueParam = searchParams.get("catalogue");
    setSelectedCatalogueInCataloguesTab(catalogueParam || null);
  }, [pathname, searchParams]);

  // Handle rating modal query parameters - when returning from create product page
  useEffect(() => {
    const showRatingParam = searchParams.get("showRating");
    const productCountParam = searchParams.get("productCount");

    if (showRatingParam === "true" && productCountParam) {
      setShowRatingModal(true);
      setProductCountForRating(parseInt(productCountParam, 10));

      const cat = searchParams.get("catalogue");
      const baseUrl = cat ? `/catalogues?catalogue=${encodeURIComponent(cat)}` : "/";
      navigate(baseUrl, { replace: true });
    }
  }, [searchParams, navigate]);

  useEffect(() => {
    const handleMilestone = (event: Event) => {
      const count = (event as CustomEvent<number>).detail;
      setProductCountForRating(count);
      setShowRatingModal(true);
    };
    window.addEventListener("product-rating-milestone", handleMilestone);
    return () => window.removeEventListener("product-rating-milestone", handleMilestone);
  }, []);

  // Restore scroll position when a catalogue is displayed
  useEffect(() => {
    if (selectedCatalogueInCataloguesTab && tab === "catalogues") {
      const savedY = localStorage.getItem(`catalogueScroll-${selectedCatalogueInCataloguesTab}`);
      if (savedY && scrollRef.current) {
        // Use a timeout to ensure the DOM has fully rendered
        const timeout = setTimeout(() => {
          scrollRef.current.scrollTop = parseInt(savedY, 10);
          localStorage.removeItem(`catalogueScroll-${selectedCatalogueInCataloguesTab}`);
        }, 150);
        return () => clearTimeout(timeout);
      }
    }
  }, [selectedCatalogueInCataloguesTab, tab]);
  const [selected, setSelected] = useState([]);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("");
  const [showSortMenu, setShowSortMenu] = useState(false);
  const sortWrapRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showDesktopBulkEdit, setShowDesktopBulkEdit] = useState(false);
  /** Products tab: speed-dial open state (+ → single vs bulk create) */
  const [productFabExpanded, setProductFabExpanded] = useState(false);
  const [productPullDistance, setProductPullDistance] = useState(0);
  const [productPullRefreshing, setProductPullRefreshing] = useState(false);
  /** True only while a finger is actively dragging — disables the settle transition so the UI tracks the touch 1:1. */
  const [productPullDragging, setProductPullDragging] = useState(false);
  /** True for a brief window right after a refresh lands successfully — drives the "Updated" checkmark state. */
  const [productPullJustUpdated, setProductPullJustUpdated] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [previewProduct, setPreviewProduct] = useState(null);
  const [previewList, setPreviewList] = useState([]);
  const [imageMap, setImageMap] = useState({});
  const imageLoadGenerationRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const productPullActive = useRef(false);
  const productPullStartX = useRef(0);
  const productPullStartY = useRef(0);
  const productPullDistanceRef = useRef(0);
  const productPullSuccessTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showShelfConfirm, setShowShelfConfirm] = useState(false);
  const [shelfTarget, setShelfTarget] = useState(null);
  const [showHiddenDangerShelfActions, setShowHiddenDangerShelfActions] = useState(false);

  // Clear any pending "Updated" collapse timer on unmount.
  useEffect(() => {
    return () => {
      if (productPullSuccessTimer.current) clearTimeout(productPullSuccessTimer.current);
    };
  }, []);

  const stableImageVersionFromUrl = (url: string) => {
    const s = String(url || "").trim();
    if (!s) return 0;
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 1;
  };

  // One-time migration for older products:
  // - assign deterministic imageVersion for existing imageUrl rows
  // - clear stale inline image payload when cloud URL exists
  useEffect(() => {
    if (!Array.isArray(products) || products.length === 0) return;
    let changed = false;
    const migrated = products.map((p: any) => {
      if (!p || typeof p !== "object") return p;
      const hasCloudUrl = typeof p.imageUrl === "string" && p.imageUrl.trim().length > 0;
      if (!hasCloudUrl) return p;

      const needsVersion = !(Number(p.imageVersion) > 0);
      const hasStaleInlineImage = typeof p.image === "string" && p.image.length > 0;
      if (!needsVersion && !hasStaleInlineImage) return p;

      changed = true;
      const fromQuery = parseImageVersionFromUrl(p.imageUrl);
      return {
        ...p,
        imageVersion: needsVersion ? (fromQuery ?? stableImageVersionFromUrl(p.imageUrl)) : p.imageVersion,
        image: "",
      };
    });

    if (!changed) return;
    setProducts(migrated);
    try {
      const uid = user?.uid;
      const key = uid ? getStorageKey("products", uid) : "products";
      localStorage.setItem(key, JSON.stringify(migrated));
    } catch {
      /* ignore */
    }
  }, [products, setProducts, user?.uid]);

  useEffect(() => {
    const onUnlocked = () => setShowHiddenDangerShelfActions(true);
    window.addEventListener(HIDDEN_MENU_UNLOCKED_EVENT, onUnlocked);
    return () => window.removeEventListener(HIDDEN_MENU_UNLOCKED_EVENT, onUnlocked);
  }, []);

  const [confirmToggleStock, setConfirmToggleStock] = useState(null);
  const [bypassChecked, setBypassChecked] = useState(false);
  const [localIsRendering, setLocalIsRendering] = useState(false);
  const [localRenderProgress, setLocalRenderProgress] = useState(0);
  const [localRenderResult, setLocalRenderResult] = useState(null);
  const [displayedStartupStatus, setDisplayedStartupStatus] = useState(startupStatusText);
  const [statusDotCount, setStatusDotCount] = useState(0);

  useEffect(() => {
    if (startupPhase === "done" && catalogueFirstLoadSettled) {
      setDisplayedStartupStatus(startupStatusText);
      return;
    }
    const timer = window.setTimeout(() => {
      setDisplayedStartupStatus(startupStatusText);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [startupStatusText, startupPhase, catalogueFirstLoadSettled]);

  useEffect(() => {
    if (startupPhase === "done" && catalogueFirstLoadSettled) {
      setStatusDotCount(0);
      return;
    }
    const timer = window.setInterval(() => {
      setStatusDotCount((prev) => (prev + 1) % 4);
    }, 420);
    return () => window.clearInterval(timer);
  }, [startupPhase, catalogueFirstLoadSettled]);

  // Use passed props if available, otherwise use local state
  const isRendering = propIsRendering !== undefined ? propIsRendering : localIsRendering;
  const setIsRendering = propSetIsRendering || setLocalIsRendering;
  const renderProgress = propRenderProgress !== undefined ? propRenderProgress : localRenderProgress;
  const setRenderProgress = propSetRenderProgress || setLocalRenderProgress;
  const renderResult = propRenderResult !== undefined ? propRenderResult : localRenderResult;
  const setRenderResult = propSetRenderResult || setLocalRenderResult;

  useEffect(() => {
    if (showSearch && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [showSearch]);

  useEffect(() => {
    setSearch("");
    setShowSearch(false);
  }, [tab]);

  useEffect(() => {
    const toggleSort = () => setShowSortMenu((prev) => !prev);
    window.addEventListener("toggle-sort", toggleSort);
    return () => window.removeEventListener("toggle-sort", toggleSort);
  }, []);

  useEffect(() => {
    if (!showSortMenu) return;
    const closeOnOutsidePress = (e: PointerEvent) => {
      if (!sortWrapRef.current?.contains(e.target as Node)) setShowSortMenu(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [showSortMenu]);


  const handleSort = (type) => {
    setSortBy(type);
    setShowSortMenu(false);
  };

  // Auto-show tutorial for new users after onboarding
  useEffect(() => {
    const shouldShowTutorial = localStorage.getItem('showTutorialOnInit');
    if (shouldShowTutorial) {
      setShowTutorial(true);
      localStorage.removeItem('showTutorialOnInit');
    }
  }, []);

  useEffect(() => {
    const imageLoadGeneration = imageLoadGenerationRef.current + 1;
    imageLoadGenerationRef.current = imageLoadGeneration;

    const loadImages = async () => {
      const map = {};
      const batchSize = 8; // Load 8 images at a time to avoid memory spikes

      for (let i = 0; i < products.length; i += batchSize) {
        const batch = products.slice(i, i + batchSize);

        // Load this batch in parallel
        const promises = batch.map(async (p) => {
          const primaryUrl = getProductPrimaryImageUrl(p);
          if (primaryUrl) {
            map[p.id] = productImageDisplayUrl(
              primaryUrl,
              getProductPrimaryImageVersion(p)
            );
            return;
          }

          const resolved = await tryReadProductSourceAsDataUrl(p);
          if (resolved && resolved.startsWith("data:")) {
            map[p.id] = resolved;
            return;
          }

          if (resolved) {
            map[p.id] = resolved;
            return;
          }

          map[p.id] = (typeof p.image === "string" && p.image ? p.image : "") || "";
        });

        // Wait for batch to complete before loading next batch
        await Promise.all(promises);
        if (imageLoadGenerationRef.current !== imageLoadGeneration) return;

        // Update state incrementally so UI renders as images load
        setImageMap(prev => ({ ...prev, ...map }));
      }
    };
    // Clear old imageMap when products change to avoid stale cache
    setImageMap({});
    loadImages();
  }, [products]);

  useEffect(() => {
    if (!location.state?.openBulkEditor) return;
    setShowDesktopBulkEdit(true);
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.state, location.pathname, location.search, navigate]);

  useEffect(() => {
    const closeDesktopBulkEdit = () => setShowDesktopBulkEdit(false);
    window.addEventListener("desktop-sidebar-navigate", closeDesktopBulkEdit);
    return () => window.removeEventListener("desktop-sidebar-navigate", closeDesktopBulkEdit);
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("desktop-bulk-editor-change", { detail: showDesktopBulkEdit }));
    return () => {
      window.dispatchEvent(new CustomEvent("desktop-bulk-editor-change", { detail: false }));
    };
  }, [showDesktopBulkEdit]);

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktopQuery.matches) setMenuOpen(false); };
    closeOnDesktop();
    desktopQuery.addEventListener("change", closeOnDesktop);
    return () => desktopQuery.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    const openMenu = () => setMenuOpen(true);
    const toggleSearch = () => setShowSearch((prev) => !prev);

    window.addEventListener("toggle-menu", openMenu);
    window.addEventListener("toggle-search", toggleSearch);

    return () => {
      window.removeEventListener("toggle-menu", openMenu);
      window.removeEventListener("toggle-search", toggleSearch);
    };
  }, []);

  useEffect(() => {
    const handler = (e) => {
      const { id, tab, filtered } = e.detail || {};
      const list = filtered || products;
      const match = list.find((p) => p.id === id);
      if (match) {
        // Only set tab if it's a valid tab value (products or catalogues)
        // Ignore catalogue IDs passed from within catalogue views
        if (tab === "catalogues") {
          navigate("/catalogues");
        } else if (tab === "products") {
          navigate("/");
        }
        setPreviewList(list);
        setPreviewProduct(match);
      }
    };
    window.addEventListener("open-preview", handler);
    return () => window.removeEventListener("open-preview", handler);
  }, [products, navigate]);

  useEffect(() => {
    const handleEditProduct = (e) => {
      const { id, catalogueId, fromCatalogue } = e.detail || {};
      if (id) {
        persistProductsListScrollForEdit(scrollRef.current);
        let url = `/create?id=${id}`;
        if (catalogueId) url += `&catalogue=${catalogueId}`;
        if (fromCatalogue) url += `&from=${fromCatalogue}`;
        navigate(url);
      }
    };
    window.addEventListener("edit-product", handleEditProduct);
    return () => window.removeEventListener("edit-product", handleEditProduct);
  }, [navigate, scrollRef]);

  useEffect(() => {
    const handleNewProduct = async () => {
      const uid = user?.uid;
      const updatedRaw = uid
        ? safeGetFromStorage(getStorageKey("products", uid), [])
        : JSON.parse(localStorage.getItem("products") || "[]");
      const updated = Array.isArray(updatedRaw)
        ? updatedRaw.map((p: any) => {
            // If cloud URL exists, stale in-object data URLs should never override it.
            if (p && typeof p === "object" && typeof p.imageUrl === "string" && p.imageUrl.trim()) {
              const cloned = { ...p };
              delete cloned.image;
              return cloned;
            }
            return p;
          })
        : [];
      setProducts(updated);

      // Clear outdated imageMap entries to prevent displaying old cached images
      // This ensures products with updated imageUrl will fetch from the new cloud URL
      setImageMap((prev) => {
        const newMap = { ...prev };
        // Remove entries for products that might have been updated with new cloud URLs
        for (const p of updated) {
          // If product has a cloud imageUrl, remove local cache to force fetch from cloud
          if (p.imageUrl) {
            delete newMap[p.id];
          }
        }
        return newMap;
      });

      // Force reload thumbnails from local filesystem immediately
      // so the new image shows without waiting for R2 upload
      for (const p of updated) {
        const thumb = await tryReadProductSourceAsDataUrl(p);
        if (thumb) {
          setImageMap((prev) => ({ ...prev, [p.id]: thumb }));
        }
      }
    };
  
    window.addEventListener("product-added", handleNewProduct);
    return () => window.removeEventListener("product-added", handleNewProduct);
  }, [user?.uid]);

  useEffect(() => {
    sessionStorage.removeItem("bypassStockWarningUntil");
  }, []);

  // Handle back button for catalogue navigation
  useEffect(() => {
    let removeListener: any;
    CapacitorApp.addListener("backButton", () => {
      if ((window as unknown as { __offlineSyncInProgress?: boolean }).__offlineSyncInProgress) {
        return;
      }
      // If currently rendering, minimize app instead of navigating
      if (isRendering) {
        CapacitorApp.minimizeApp();
        return;
      }

      // 1. Check for any open modals from SideDrawer or CatalogueApp
      const sideDrawerState = (window as any).__sideDrawerState;
      const catalogueAppState = (window as any).__catalogueAppState;

      // Check SideDrawer modals first
      if (sideDrawerState?.showBackupPopup) {
        sideDrawerState.setShowBackupPopup(false);
        return;
      }
      if (sideDrawerState?.showRenderAfterRestore) {
        sideDrawerState.setShowRenderAfterRestore(false);
        return;
      }
      if (sideDrawerState?.showCategories) {
        sideDrawerState.setShowCategories(false);
        return;
      }
      if (sideDrawerState?.showBulkEdit) {
        sideDrawerState.setShowBulkEdit(false);
        return;
      }
      if (sideDrawerState?.showMediaLibrary) {
        sideDrawerState.setShowMediaLibrary(false);
        return;
      }

      // Check CatalogueApp modals
      if (catalogueAppState?.showTutorial) {
        catalogueAppState.setShowTutorial(false);
        return;
      }

      // 2. Check for open preview modals or full-screen images
      const fullScreenImageOpen = document.querySelector('[data-fullscreen-image="true"]');
      const previewModalOpen = document.querySelector(".backdrop-blur-xl.z-50");
      if (fullScreenImageOpen || previewModalOpen) {
        window.dispatchEvent(new CustomEvent("close-preview"));
        return;
      }

      // 3. If inside a catalogue view, let history management handle it (deselect or exit)
      if (tab === "catalogues" && selectedCatalogueInCataloguesTab) {
        window.history.back();
        return;
      }

      // 4. If on catalogues tab (list or same section), go to previous screen in history (e.g. another tab)
      if (tab === "catalogues") {
        navigate(-1);
        return;
      }

      // 5. If on products tab and no preview open, let App.tsx handle exit
      // Dispatch custom event so App.tsx can handle it properly
      window.dispatchEvent(new CustomEvent("catalogue-app-back-not-handled"));
    }).then((listener) => {
      removeListener = listener.remove;
    });

    return () => {
      if (removeListener) removeListener();
    };
  }, [tab, selectedCatalogueInCataloguesTab, isRendering, navigate]);

  const handleTabChange = (key: "products" | "catalogues") => {
    if (key === "catalogues") {
      navigate("/catalogues");
    } else {
      navigate("/");
    }
    setSelected([]);
    setSearch("");
    if (key === "catalogues") {
      setSelectedCatalogueInCataloguesTab(null);
    }
  };

  const toggleStock = async (id, field) => {
    const label = field === "wholesaleStock" ? "Catalogue 1 Stock" : "Catalogue 2 Stock";
    const confirm = window.confirm(`Do you want to update ${label} for this item?`);
    if (!confirm) return;
    if (!guardCloudWrite()) return;

    await Haptics.impact({ style: ImpactStyle.Medium });

    const freshProducts = products.map((p) => {
      if (p.id !== id) return p;
      const cat = catalogues.find((c) => c.stockField === field);
      if (!cat) return { ...p, [field]: !p[field] };
      return toggleProductStockForCatalogue(p, cat.id, field, cat);
    });
    const beforeProduct = products.find((p) => p.id === id);
    const afterProduct = freshProducts.find((p) => p.id === id);
    if (beforeProduct && afterProduct) {
      recordProductHistory({ userId: user?.uid, productId: String(id), before: beforeProduct, after: afterProduct });
    }
    setProducts(freshProducts);

    if (isStrictMode() && user?.uid) {
      syncProductsToCloud(freshProducts, deletedProducts, shelfMoveCloudSyncOptions(freshProducts, [String(id)])).then(cloudData => {
        setProducts(cloudData.products);
        setDeletedProducts(cloudData.deletedProducts);
      }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
    }
  };

  const handleStockToggleRequest = (id, field) => {
    const catForField = catalogues.find((c) => c.stockField === field);
    if (isCatalogueLinkedToWarehouse(catForField)) {
      showToast(CATALOGUE_WAREHOUSE_STOCK_WARNING, "warning");
      return;
    }
    const bypassUntil = parseInt(sessionStorage.getItem("bypassStockWarningUntil") || "0", 10);
    const now = Date.now();

    if (now < bypassUntil) {
      if (!guardCloudWrite()) return;
      // Bypassed within 5 minutes
      Haptics.impact({ style: ImpactStyle.Medium });
      const freshProducts = products.map((p) => {
      if (p.id !== id) return p;
      const cat = catalogues.find((c) => c.stockField === field);
      if (!cat) return { ...p, [field]: !p[field] };
      return toggleProductStockForCatalogue(p, cat.id, field, cat);
    });
      const beforeProduct = products.find((p) => p.id === id);
      const afterProduct = freshProducts.find((p) => p.id === id);
      if (beforeProduct && afterProduct) {
        recordProductHistory({ userId: user?.uid, productId: String(id), before: beforeProduct, after: afterProduct });
      }
      setProducts(freshProducts);

      if (isStrictMode() && user?.uid) {
        syncProductsToCloud(freshProducts, deletedProducts, shelfMoveCloudSyncOptions(freshProducts, [String(id)])).then(cloudData => {
          setProducts(cloudData.products);
          setDeletedProducts(cloudData.deletedProducts);
        }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
      }
    } else {
      // Show confirmation
      setConfirmToggleStock({ id, field });
    }
  };

  const handleMasterStockToggleRequest = (id) => {
    if (catalogues.some((c) => isCatalogueLinkedToWarehouse(c))) {
      showToast(CATALOGUE_WAREHOUSE_STOCK_WARNING, "warning");
      return;
    }
    const bypassUntil = parseInt(sessionStorage.getItem("bypassStockWarningUntil") || "0", 10);
    const now = Date.now();

    if (now < bypassUntil) {
      if (!guardCloudWrite()) return;
      // Bypassed within 5 minutes
      Haptics.impact({ style: ImpactStyle.Medium });
      const freshProducts = products.map((p) => {
        if (p.id === id) {
          const allInStock = catalogues.every((cat) =>
            isProductInStockForCatalogue(p, cat.id, cat)
          );
          return applyMasterCatalogueStockChange(p, catalogues, !allInStock);
        }
        return p;
      });
      const beforeProduct = products.find((p) => p.id === id);
      const afterProduct = freshProducts.find((p) => p.id === id);
      if (beforeProduct && afterProduct) {
        recordProductHistory({ userId: user?.uid, productId: String(id), before: beforeProduct, after: afterProduct });
      }
      setProducts(freshProducts);

      if (isStrictMode() && user?.uid) {
        syncProductsToCloud(freshProducts, deletedProducts, shelfMoveCloudSyncOptions(freshProducts, [String(id)])).then(cloudData => {
          setProducts(cloudData.products);
          setDeletedProducts(cloudData.deletedProducts);
        }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
      }
    } else {
      // Show confirmation with special flag for master toggle
      setConfirmToggleStock({ id, field: "MASTER" });
    }
  };

  const updateProduct = (item) => {
    if (!guardCloudWrite()) return;
    const beforeProduct = products.find((p) => p.id === item.id);
    if (beforeProduct) {
      recordProductHistory({ userId: user?.uid, productId: String(item.id), before: beforeProduct, after: item });
    }
    const freshProducts = products.map((p) => (p.id === item.id ? item : p));
    setProducts(freshProducts);

    // Clear image cache for this product to force reload from updated imageUrl
    setImageMap((prev) => {
      const updated = { ...prev };
      delete updated[item.id];
      return updated;
    });

    if (isStrictMode() && user?.uid) {
      syncProductsToCloud(freshProducts, deletedProducts, shelfMoveCloudSyncOptions(freshProducts, [String(item.id)])).then(cloudData => {
        setProducts(cloudData.products);
        setDeletedProducts(cloudData.deletedProducts);
      }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
    }
  };

  const duplicateProduct = (productToDuplicate) => {
    if (!guardCloudWrite()) return;
    const source = products.find((p) => p.id === productToDuplicate?.id) || productToDuplicate;
    if (!source) return;

    const duplicate = JSON.parse(JSON.stringify(source));
    duplicate.id = uuidv4();
    delete duplicate._csVersion;
    duplicate.name = `${source.name || 'Untitled product'} (Copy)`;
    duplicate.updatedAt = new Date().toISOString();

    const sourceIndex = products.findIndex((p) => p.id === source.id);
    const freshProducts = [...products];
    freshProducts.splice(sourceIndex + 1, 0, duplicate);

    const storageKey = user?.uid ? getStorageKey('products', user.uid) : 'products';
    if (!safeSetInStorage(storageKey, freshProducts)) {
      showToast('Product duplication failed: local storage is full.', 'error');
      return;
    }

    recordProductHistory({ userId: user?.uid, productId: String(duplicate.id), before: undefined, after: duplicate, source: "created" });
    setProducts(freshProducts);
    if (imageMap[source.id]) {
      setImageMap((prev) => ({ ...prev, [duplicate.id]: imageMap[source.id] }));
    }
    setPreviewProduct(null);
    showToast(`Duplicated ${source.name || 'product'}.`, 'success');

    if (isStrictMode() && user?.uid) {
      syncProductsToCloud(freshProducts, deletedProducts, {
        ...shelfMoveCloudSyncOptions(freshProducts, [String(duplicate.id)]),
        background: true,
      })
        .catch((err) => {
          console.error('Product duplication cloud sync failed:', err);
          showToast('Product duplicated on this device, but cloud sync failed.', 'warning');
        });
    }
  };

  const handleRenderAllImages = async (forceRerender: boolean = true) => {
    const all = products;
    if (all.length === 0) return;
    if (!guardCloudWrite()) return;

    const cats = getAllCatalogues();

    // Prevent screen from sleeping during rendering
    try {
      if (isNative) {
        await KeepAwake.keepAwake();
        console.log("🔓 Screen wakelock acquired for full rendering");
      }
    } catch (e) {
      console.warn("Could not acquire keep awake lock:", e);
    }

    // If forcing re-render, delete all existing rendered images first
    if (forceRerender) {
      console.log("🗑️ Force re-render enabled - clearing all rendered images...");
      for (const cat of cats) {
        const folderName = cat.folder || cat.label;
        try {
          const result = await Filesystem.readdir({
            path: folderName,
            directory: Directory.External,
          });

          if (result.files && result.files.length > 0) {
            for (const file of result.files) {
              try {
                await Filesystem.deleteFile({
                  path: `${folderName}/${file.name}`,
                  directory: Directory.External,
                });
                console.log(`  ✓ Deleted: ${file.name}`);
              } catch (err) {
                console.warn(`  ⚠️ Could not delete ${file.name}:`, err.message);
              }
            }
            console.log(`✅ Cleared ${result.files.length} images from ${folderName}`);
          }
        } catch (err) {
          // Folder might not exist yet, which is fine
          if (err.code !== 'NotFound') {
            console.warn(`⚠️ Could not clear folder ${folderName}:`, err.message);
          }
        }
      }
      console.log("✅ Cache cleared. Re-rendering all images with latest settings...");
    }

    // Force synchronous state updates so overlay renders with correct total
    flushSync(() => {
      propSetIsRendering?.(true);
      propSetRenderProgress?.(0);
      propSetRenderingTotal?.(all.length);
    });

    const totalRenders = all.length * cats.length;
    let renderedCount = 0;

    try {
      for (let i = 0; i < all.length; i++) {
        const product = all[i];

        // Inject base64 from imageMap (used in CatalogueApp)
        if (!product.image && imageMap[product.id]) {
          product.image = imageMap[product.id];
        }

        // Skip products without images - don't error, just skip
        if (!product.image && !product.imagePath && !product.imageUrl) {
          console.warn(`⚠️ Skipping ${product.name} - no image available`);
          flushSync(() => propSetRenderProgress?.((i + 1)));
          continue;
        }

        try {
          // Render for all catalogues
          for (const cat of cats) {
            // For backward compatibility, map cat1->wholesale and cat2->resell
            const legacyType = cat.id === "cat1" ? "wholesale" : cat.id === "cat2" ? "resell" : cat.id;

            await saveRenderedImage(product, legacyType, {
              resellUnit: product.resellUnit || "/ piece",
              wholesaleUnit: product.wholesaleUnit || "/ piece",
              packageUnit: product.packageUnit || "pcs / set",
              ageGroupUnit: product.ageUnit || "months",
              catalogueId: cat.id,
              catalogueLabel: cat.label,
              folder: cat.folder || cat.label,
              priceField: cat.priceField,
              priceUnitField: cat.priceUnitField,
            });

            renderedCount++;
            // Calculate which product we're on (product index, not total render count)
            const productIndex = Math.floor(renderedCount / cats.length);
            flushSync(() => propSetRenderProgress?.(productIndex));
          }

          console.log(`✅ Rendered images for ${product.name} (${cats.length} catalogues)`);
        } catch (err) {
          console.warn(`❌ Failed to render images for ${product.name}`, err);
        }
      }

      propSetRenderResult?.({
        status: "success",
        message: `Image rendering completed for all products and catalogues`,
      });
      propSetIsRendering?.(false);
      window.dispatchEvent(new CustomEvent("renderComplete"));
    } catch (err) {
      console.error("❌ Rendering failed:", err);
      propSetRenderResult?.({
        status: "error",
        message: `Rendering error: ${err.message}`,
      });
      propSetIsRendering?.(false);
      window.dispatchEvent(new CustomEvent("renderComplete"));
    } finally {
      // Re-enable screen sleeping after rendering is done
      try {
        if (isNative) {
          await KeepAwake.allowSleep();
          console.log("🔒 Screen wakelock released after full rendering");
        }
      } catch (e) {
        console.warn("Could not release keep awake lock:", e);
      }
    }
  };

  const handleDelete = async (id) => {
    const confirmDelete = window.confirm("Are you sure you want to delete this product?");
    if (!confirmDelete) return;
    if (!guardCloudWrite()) return;
    const toDelete = products.find((p) => p.id === id);
    if (toDelete) {
      await Haptics.impact({ style: ImpactStyle.Heavy });
      const freshProducts = products.filter((p) => p.id !== id);
      const freshDeleted = [toDelete, ...deletedProducts];
      setProducts(freshProducts);
      setDeletedProducts(freshDeleted);

      if (isStrictMode() && user?.uid) {
        syncProductsToCloud(freshProducts, freshDeleted, shelfMoveCloudSyncOptions(freshProducts)).then(cloudData => {
          setProducts(cloudData.products);
          setDeletedProducts(cloudData.deletedProducts);
        }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
      }

      // 🧹 Clean up rendered images for this product to save space
      // They can be re-rendered if the product is restored
      try {
        await deleteRenderedImageForProduct(id);
      } catch (err) {
        console.warn(`⚠️ Failed to clean up rendered images for product ${id}:`, err);
      }
    }
  };

  const handlePermanentDelete = async (id) => {
    if (window.confirm("Permanently delete this item?")) {
      if (!guardCloudWrite()) return;
      const product = deletedProducts.find(p => p.id === id);
  
      await deleteProductSourceImagesBestEffort(product || { id });
  
      // Delete image from R2 if product has a cloud URL
      if (product && getAllProductImageUrlsForDeletion(product).length > 0) {
        try {
          const { deleteAllProductImagesFromR2 } = await import('./services/cloudflareService');
          await deleteAllProductImagesFromR2(product);
        } catch (err) {
          console.warn("⚠️ Could not delete R2 image:", err);
        }
      }
  
      // ✅ Delete from Supabase (both products and deleted_products tables)
      if (user?.uid) {
        try {
          const { deleteProductFromSupabase } = await import('./services/supabaseSync');
          const result = await deleteProductFromSupabase(user.uid, id);
          if (!result.success) {
            console.warn("⚠️ Supabase delete failed:", result.error);
          } else {
            console.log(`✅ Product ${id} permanently deleted from Supabase`);
          }
        } catch (err) {
          console.warn("⚠️ Could not delete from Supabase:", err);
        }
      }
  
      // Remove from local state
      const freshDeleted = deletedProducts.filter((p) => p.id !== id);
      setDeletedProducts(freshDeleted);

      if (isStrictMode() && user?.uid) {
        syncProductsToCloud(products, freshDeleted, shelfMoveCloudSyncOptions(products)).then(cloudData => {
          setProducts(cloudData.products);
          setDeletedProducts(cloudData.deletedProducts);
        }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
      }
    }
  };

  const getLighterColor = (color) => {
    if (!color || typeof color !== "string") return "#f0f0f0";
    if (color.startsWith("#") && color.length === 7) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      const lighten = (c) => Math.min(255, c + 40);
      return `rgb(${lighten(r)}, ${lighten(g)}, ${lighten(b)})`;
    }
    const rgbMatch = color.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
    if (rgbMatch) {
      const r = parseInt(rgbMatch[1], 10);
      const g = parseInt(rgbMatch[2], 10);
      const b = parseInt(rgbMatch[3], 10);
      const lighten = (c) => Math.min(255, c + 40);
      return `rgb(${lighten(r)}, ${lighten(g)}, ${lighten(b)})`;
    }
    return color;
  };

  const filtered = useMemo(() => {
    const q = (search || "").toLowerCase();
    return products.filter((p) =>
      (p.name || "").toLowerCase().includes(q) || (p.subtitle && p.subtitle.toLowerCase().includes(q))
    );
  }, [products, search]);

  const visible = useMemo(() => {
    const v = [...filtered];
    if (sortBy === "name") v.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    else if (sortBy.endsWith(":out")) {
      const field = sortBy.replace(":out", "");
      v.sort((a, b) => (a[field] ? 1 : -1));
    }
    else if (sortBy === "wholesaleStock") v.sort((a, b) => a.wholesaleStock ? -1 : 1);
    else if (sortBy === "resellStock") v.sort((a, b) => a.resellStock ? -1 : 1);
    else if (sortBy === "category") v.sort((a, b) => {
      const aCat = Array.isArray(a.category) ? a.category[0] || "" : (a.category || "");
      const bCat = Array.isArray(b.category) ? b.category[0] || "" : (b.category || "");
      return (aCat || "").localeCompare(bCat || "");
    });
    return v;
  }, [filtered, sortBy, catalogues]);

  const refreshProducts = async () => {
    const uid = user?.uid;
    if (!uid || uid.trim() === '' || user.isAnonymous || !SELLER_UUID_RE.test(uid)) return;

    if (productPullSuccessTimer.current) {
      clearTimeout(productPullSuccessTimer.current);
      productPullSuccessTimer.current = null;
    }
    setProductPullJustUpdated(false);
    setProductPullRefreshing(true);
    try {
      type FetchResult = Awaited<ReturnType<typeof fetchSellerCatalogue>>;
      const raced = await Promise.race<FetchResult>([
        fetchSellerCatalogue(uid),
        new Promise<FetchResult>((resolve) =>
          setTimeout(
            () => resolve({ data: null, error: new Error('Catalogue fetch timed out') }),
            CATALOGUE_FETCH_TIMEOUT_MS
          )
        ),
      ]);

      if (raced.error || !raced.data) {
        const fallback = getCatalogueRowsFromDeviceStorage(uid);
        if (fallback.products.length > 0 || fallback.deletedProducts.length > 0) {
          setProducts(fallback.products);
          setDeletedProducts(fallback.deletedProducts);
        }
        showToast(
          isBrowserOnline() ? 'Could not refresh catalogue. Showing saved list.' : 'Showing saved catalogue',
          'info'
        );
        return;
      }

      setProducts(raced.data.products);
      setDeletedProducts(raced.data.deletedProducts);
      markSellerCatalogueCloudHydrated(uid);

      // Brief "Updated" confirmation before the pill collapses back.
      setProductPullJustUpdated(true);
      productPullSuccessTimer.current = setTimeout(() => {
        setProductPullJustUpdated(false);
        productPullSuccessTimer.current = null;
      }, PULL_REFRESH_SUCCESS_DISPLAY_MS);
    } finally {
      setProductPullRefreshing(false);
    }
  };

  const handleProductsTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (tab !== 'products') return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-rfd-drag-handle-draggable-id], button, input, textarea, select, a')) {
      productPullActive.current = false;
      return;
    }
    productPullStartX.current = e.touches[0].clientX;
    productPullStartY.current = e.touches[0].clientY;
    productPullActive.current =
      !productPullRefreshing && !catalogueLoading && (scrollRef.current?.scrollTop ?? 0) <= 0;
    productPullDistanceRef.current = 0;
    setProductPullDistance(0);
    if (productPullActive.current) {
      setProductPullDragging(true);
    }
  };

  const handleProductsTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    if (!productPullActive.current) return;
    const horizontalDistance = e.touches[0].clientX - productPullStartX.current;
    const verticalDistance = e.touches[0].clientY - productPullStartY.current;

    if (verticalDistance <= 0 || Math.abs(horizontalDistance) > verticalDistance * 1.2 || (scrollRef.current?.scrollTop ?? 0) > 0) {
      productPullActive.current = false;
      productPullDistanceRef.current = 0;
      setProductPullDistance(0);
      setProductPullDragging(false);
      return;
    }

    const distance = Math.min(PULL_REFRESH_MAX_DISTANCE, verticalDistance * 0.55);
    productPullDistanceRef.current = distance;
    setProductPullDistance(distance);
    e.preventDefault();
  };

  const handleProductsTouchEnd = async () => {
    if (!productPullActive.current) return;
    const shouldRefresh =
      productPullDistanceRef.current >= PULL_REFRESH_THRESHOLD &&
      !productPullRefreshing &&
      !catalogueLoading &&
      (scrollRef.current?.scrollTop ?? 0) <= 0;
    productPullActive.current = false;
    productPullDistanceRef.current = 0;
    setProductPullDistance(0);
    // Dropping the drag flag re-enables the settle transition so release/refresh/reset all glide smoothly.
    setProductPullDragging(false);
    if (shouldRefresh) {
      await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      await refreshProducts();
    }
  };

  // True while the pill should hold its resting position: during the in-flight fetch and through
  // the brief "Updated" confirmation that follows it.
  const productPullHolding = productPullRefreshing || productPullJustUpdated;
  // Effective offset the indicator + content hold at: follows the finger while dragging,
  // parks at the settle distance while holding (refresh in flight or showing "Updated"), and eases to 0 otherwise.
  const productPullOffset = productPullHolding ? PULL_REFRESH_SETTLE_DISTANCE : productPullDistance;
  const productPullProgress = Math.min(productPullOffset / PULL_REFRESH_THRESHOLD, 1);
  const productPullArmed = productPullDistance >= PULL_REFRESH_THRESHOLD;

  // After /create: restore exact main.scrollTop. ResizeObserver re-applies as list height grows (images).
  useEffect(() => {
    if (pathname !== "/" || tab !== "products") return;
    const raw = localStorage.getItem(PRODUCT_SCROLL_KEY);
    if (raw == null) return;
    const target = parseFloat(raw);
    if (Number.isNaN(target) || target < 0) {
      localStorage.removeItem(PRODUCT_SCROLL_KEY);
      return;
    }
    if (visible.length === 0) {
      localStorage.removeItem(PRODUCT_SCROLL_KEY);
      return;
    }

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const clearKey = () => {
      localStorage.removeItem(PRODUCT_SCROLL_KEY);
    };

    let ro: ResizeObserver | null = null;
    const node = scrollRef.current;

    /** Apply exact pixel scroll; returns true when target is reachable or we're pinned at bottom. */
    const applyExactScroll = (): boolean => {
      if (cancelled) return true;
      const el = scrollRef.current;
      if (!el) return true;
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const y = Math.min(target, maxScroll);
      el.scrollTop = y;

      const reached = maxScroll + 0.5 >= target;
      const pinnedBottom = target > maxScroll && maxScroll > 0 && Math.abs(y - maxScroll) < 1.5;
      return reached || pinnedBottom;
    };

    /** Must run once restore is done or timed out — otherwise RO/load keep forcing old scrollTop. */
    const finishRestore = () => {
      if (cancelled) return;
      cancelled = true;
      ro?.disconnect();
      ro = null;
      node?.removeEventListener("load", onImgLoadCapture, true);
      timers.forEach(clearTimeout);
      timers.length = 0;
      clearKey();
    };

    const onImgLoadCapture = () => {
      if (cancelled) return;
      if (applyExactScroll()) finishRestore();
    };

    if (node) {
      node.addEventListener("load", onImgLoadCapture, true);
    }
    if (node && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        if (cancelled) return;
        if (applyExactScroll()) finishRestore();
      });
      ro.observe(node);
      const droppable = node.querySelector('[data-rbd-droppable-id="product-list"]');
      if (droppable) ro.observe(droppable);
    }

    const tick = () => {
      if (cancelled) return true;
      if (applyExactScroll()) {
        finishRestore();
        return true;
      }
      return false;
    };

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!cancelled) tick();
      });
    });

    [0, 16, 50, 100, 200, 400, 700, 1200, 2000].forEach((ms) => {
      timers.push(
        setTimeout(() => {
          if (tick()) return;
        }, ms)
      );
    });

    timers.push(
      setTimeout(() => {
        if (cancelled) return;
        applyExactScroll();
        finishRestore();
      }, 2800)
    );

    return () => {
      cancelled = true;
      ro?.disconnect();
      node?.removeEventListener("load", onImgLoadCapture, true);
      timers.forEach(clearTimeout);
    };
  }, [pathname, tab, visible.length, products.length]);


  return (
    <div
      className="catalogue-app-shell w-full h-[100dvh] min-h-0 flex flex-col overflow-hidden bg-gradient-to-b from-white to-gray-100"
    >
      {isNestedLeafRoute ? (
        <Outlet />
      ) : (
        <>
      {tab === "products" && (
        <>
          <div className="fixed inset-x-0 top-0 h-[40px] bg-black z-50"></div>
          <div className="catalogue-products-toolbar sticky top-[40px] z-40 bg-white/80 backdrop-blur-sm border-b border-gray-200 shadow-sm">
          <header className="catalogue-products-toolbar__inner relative h-14 flex items-center gap-3 px-4">
        
          {/* Menu Button */}
          <button
            onClick={() => setMenuOpen(true)}
            className={`catalogue-products-menu relative w-8 h-8 shrink-0 flex items-center justify-center text-gray-700 transition-opacity duration-200 ${
              showSearch ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
            aria-label="Menu"
            title="Menu"
          >
              <span className="absolute w-6 h-0.5 bg-gray-700" style={{ top: '50%', transform: 'translateY(-8px)' }} />
              <span className="absolute w-6 h-0.5 bg-gray-700" style={{ top: '50%', transform: 'translateY(0px)' }} />
              <span className="absolute w-6 h-0.5 bg-gray-700" style={{ top: '50%', transform: 'translateY(8px)' }} />
          </button>

          {/* Center Title */}
          {!showSearch && (
            <h1
              className="catalogue-products-brand text-xl font-bold text-center flex-1 cursor-pointer transition-opacity duration-200 flex items-center justify-center leading-none"
              onClick={() => {
                navigate("/");
              }}
            >
              <span className="inline-flex items-center justify-center gap-2">
                <img src="https://cdn.builder.io/api/v1/image/assets%2F4b59de728c4149beae05f37141fcdb10%2Ff76700758c784ae1b7f01d6405d61f53?format=webp&width=800" alt="Catalogue Share" className="w-10 h-10 sm:w-12 sm:h-12 rounded object-contain shrink-0" />
                <span>CatShare</span>
              </span>
            </h1>
          )}

          <h1 className="catalogue-products-page-title">Products</h1>

          {/* Flexible Spacer */}
          <div className="flex-1" />

          {/* Expanding Search Box (larger, smoother) */}
          <div
            className={`catalogue-products-search transition-all duration-300 flex items-center overflow-hidden ${
              showSearch ? "w-80 opacity-100 scale-10" : "w-0 opacity-0 scale-95"
            }`}
          >
            <div className="relative w-full h-9">
              <input
                type="text"
                placeholder="Search..."
                className="w-full h-full px-3 pr-8 text-sm border border-gray-300 rounded-md shadow-inner bg-white/80 backdrop-blur-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                ref={searchInputRef}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  className="absolute right-0 top-0 h-full w-12 pr-2 flex items-center justify-end text-gray-400 hover:text-gray-600 text-lg"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* Fixed Icons Group (Glass + Sort) */}
          <div className="catalogue-products-actions flex items-center gap-2 shrink-0 ml-2">
            <motion.button
              type="button"
              className="hidden h-8 w-8 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100/80 disabled:opacity-40 disabled:hover:bg-transparent md:flex"
              onClick={() => void refreshProducts()}
              disabled={productPullRefreshing || catalogueLoading}
              whileHover={productPullRefreshing || catalogueLoading ? undefined : { scale: 1.08 }}
              whileTap={productPullRefreshing || catalogueLoading ? undefined : { scale: 0.86 }}
              transition={{ type: "spring", stiffness: 500, damping: 28 }}
              title="Refresh products"
              aria-label="Refresh products"
            >
              <motion.svg
                className="h-[18px] w-[18px]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                viewBox="0 0 24 24"
                animate={productPullRefreshing ? { rotate: 360 } : { rotate: 0 }}
                transition={
                  productPullRefreshing
                    ? { repeat: Infinity, ease: "linear", duration: 0.85 }
                    : { duration: 0.2, ease: "easeOut" }
                }
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M20 11a8.1 8.1 0 0 0-14.8-4L3 10" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 4v6h6" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 13a8.1 8.1 0 0 0 14.8 4L21 14" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 20v-6h-6" />
              </motion.svg>
            </motion.button>
            <button
              onClick={() => setShowSearch((prev) => !prev)}
              className="catalogue-products-search-toggle text-xl text-gray-600 hover:text-black"
              title="Search"
            >
              <FiSearch />
            </button>

            <div ref={sortWrapRef} className="catalogue-products-sort-wrap relative">
              <button
                onClick={() => window.dispatchEvent(new Event("toggle-sort"))}
                className="catalogue-products-sort text-xl text-gray-600 hover:text-black"
                title="Sort"
                aria-expanded={showSortMenu}
                aria-haspopup="menu"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M6 12h12M10 17h8" />
                </svg>
              </button>
              {showSortMenu && (
                <div
                  className="catalogue-products-sort-menu absolute right-0 top-full z-50 mt-2 w-48 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl animate-dropdown"
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                >
                  {[
                    { label: "Original", value: "" },
                    { label: "A - Z", value: "name" },
                    { label: "In Stock", value: catalogues[0]?.stockField || "wholesaleStock" },
                    { label: "Out of Stock", value: `${catalogues[0]?.stockField || "wholesaleStock"}:out` },
                  ].map((option) => (
                    <button
                      key={option.value}
                      role="menuitem"
                      onClick={() => handleSort(option.value)}
                      className={`w-full text-left px-4 py-3 text-sm tracking-wide hover:bg-gray-50 transition-all ${
                        sortBy === option.value ? "bg-gray-100 font-semibold text-blue-600" : "text-gray-800"
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              onClick={() => window.open("https://docs.google.com/forms/d/e/1FAIpQLSeRdoXJAaLXEpuyGZa3de45urVBCO86mvSUr2HO6xoHJzLlCQ/viewform?usp=dialog", "_blank")}
              className="catalogue-products-feedback text-xl text-gray-600 hover:text-blue-600 transition-colors"
              title="Send Feedback"
              aria-label="Send Feedback"
            >
              <FiMessageSquare />
            </button>
            <button
              type="button"
              className="catalogue-products-bulk-add"
              onClick={() => {
                if (!guardCloudWrite()) return;
                navigate('/create-bulk');
              }}
            >
              <FiPlus aria-hidden="true" /> Bulk import
            </button>
            <button
              type="button"
              className="catalogue-products-add"
              onClick={() => {
                if (!guardCloudWrite()) return;
                navigate('/create');
              }}
            >
              <FiPlus aria-hidden="true" /> Add product
            </button>
          </div>
        </header>
          </div>
        </>
      )}


      <main
        ref={scrollRef}
        className={`relative flex-1 min-h-0 overflow-y-auto ${tab === 'products' ? 'catalogue-products-scroll pt-6' : ''} ${tab === 'catalogues' && !selectedCatalogueInCataloguesTab ? 'catalogues-page-scroll' : ''} px-4 pb-24`}
        onTouchStart={handleProductsTouchStart}
        onTouchMove={handleProductsTouchMove}
        onTouchEnd={handleProductsTouchEnd}
      >
        {tab === 'products' && (
          <div
            className="pointer-events-none fixed inset-x-0 z-[60] flex items-center justify-center overflow-hidden"
            style={{
              top: `calc(env(safe-area-inset-top, 0px) + ${PRODUCTS_HEADER_CHROME_HEIGHT}px)`,
              height: `${productPullOffset}px`,
              opacity: productPullHolding ? 1 : Math.min(productPullProgress * 1.4, 1),
              transition: productPullDragging
                ? "none"
                : "height 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out",
            }}
            role="status"
            aria-live="polite"
          >
            <PullToRefreshIndicator justUpdated={productPullJustUpdated} />
            <span className="sr-only">
              {productPullJustUpdated
                ? "Products updated"
                : productPullRefreshing
                  ? "Refreshing products…"
                  : productPullArmed
                    ? "Release to refresh"
                    : "Pull to refresh"}
            </span>
          </div>
        )}

        <div
          className={tab === 'products' ? 'catalogue-products-content' : undefined}
          style={
            tab === 'products'
              ? {
                  position: "relative",
                  top: `${productPullOffset}px`,
                  transition: productPullDragging ? "none" : "top 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                }
              : undefined
          }
        >
        {tab === "products" &&
          visible.length === 0 &&
          products.length === 0 &&
          catalogueLoading && (
          <div
            className="flex flex-col items-center justify-center py-16 px-6 text-center"
            role="status"
            aria-live="polite"
            aria-busy="true"
            aria-label="Loading products"
          >
            <div className="w-52 h-52" aria-hidden>
              <Lottie
                animationData={syncAnimationData}
                loop
                autoplay
                style={{ width: "100%", height: "100%" }}
              />
            </div>
            <p className="text-gray-800 font-semibold text-lg mt-2 text-center px-4">
              Loading products…
            </p>
            <p className="text-gray-500 text-sm mt-1 text-center px-4">
              {displayedStartupStatus}
              <span className="inline-block w-6 text-left">{'.'.repeat(statusDotCount)}</span>
            </p>
          </div>
        )}

        {tab === "products" &&
          visible.length === 0 &&
          products.length === 0 &&
          startupPhase === "done" &&
          catalogueFirstLoadSettled &&
          readProductsWithLegacyFallback(user?.uid || "").length === 0 &&
          readDeletedProductsWithLegacyFallback(user?.uid || "").length === 0 && (
          <EmptyStateIntro
            onCreateProduct={() => {
              if (!guardCloudWrite()) return;
              navigate("/create");
            }}
            onBulkAddFromGallery={() => {
              if (!guardCloudWrite()) return;
              navigate("/create-bulk");
            }}
          />
        )}

        {tab === "products" && visible.length > 0 && (
          <div className="catalogue-products-table-head" aria-hidden="true">
            <span>PRODUCT</span>
            <span>ACTIONS</span>
          </div>
        )}

        {tab === "products" && visible.length > 0 && (
          <DragDropContext onDragEnd={({ source, destination }) => {
            if (!destination) return;
            if (source.droppableId !== destination.droppableId) return;
            if (source.index === destination.index) return;
            if (!guardCloudWrite()) return;

            const newVisible = reorderList(visible, source.index, destination.index);
            const copy = applyVisibleOrderToProducts(products, visible, newVisible);
            setProducts(copy);
            window.dispatchEvent(new CustomEvent("sync-to-supabase", {
              detail: { products: copy, deletedProducts },
            }));
          }}>
            <Droppable droppableId="product-list">
              {(provided) => (
                <div ref={provided.innerRef} {...provided.droppableProps} className="catalogue-products-list space-y-3 mt-4">
                  {visible.map((p, index) => (
                    <Draggable key={p.id} draggableId={p.id} index={index} isDragDisabled={cloudWriteBlockedOffline}>
                      {(provided) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.draggableProps}
                          data-product-row-id={p.id}
                          className="catalogue-product-row bg-white rounded-lg shadow p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between"
                        >
                          {/* Left: Name + Subtitle + Drag + Image */}
                          <div
                            className="catalogue-product-row__identity flex items-center gap-3 cursor-pointer"
                            onClick={() => {
                              setPreviewProduct(p);
                              setPreviewList(visible);
                            }}
                          >
                            <div {...provided.dragHandleProps} className="text-gray-400 shrink-0">
                              ☰
                            </div>
                            <div className="catalogue-product-row__image w-14 h-14 rounded border bg-gray-100 flex items-center justify-center overflow-hidden shrink-0">
                              {imageMap[p.id] ||
                              productImageDisplayUrl(
                                getProductPrimaryImageUrl(p),
                                getProductPrimaryImageVersion(p)
                              ) ? (
                                <img
                                  key={
                                    imageMap[p.id] ||
                                    productImageDisplayUrl(
                                      getProductPrimaryImageUrl(p),
                                      getProductPrimaryImageVersion(p)
                                    )
                                  }
                                  src={
                                    imageMap[p.id] ||
                                    productImageDisplayUrl(
                                      getProductPrimaryImageUrl(p),
                                      getProductPrimaryImageVersion(p)
                                    )
                                  }
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                    e.currentTarget.parentElement.innerHTML =
                                      '<span class="text-[10px] text-gray-400">Failed to load</span>';
                                  }}
                                />
                              ) : (
                                <span className="text-[10px] text-gray-400">Loading...</span>
                              )}
                            </div>

                            <div className="min-w-0">
                              <div className="font-semibold text-sm truncate">{p.name}</div>
                              <div className="text-xs text-gray-500 truncate">{p.subtitle}</div>
                            </div>
                          </div>

                          {/* Buttons: Stay right even when wrapped on small screens */}
                          <div className="catalogue-product-row__actions w-full sm:w-auto flex justify-end mt-3 sm:mt-0 sm:ml-4">
                            <div className="flex flex-wrap justify-end gap-2">
                              <button
                                onClick={() => {
                                  if (!guardCloudWrite()) return;
                                  persistProductsListScrollForEdit(scrollRef.current);
                                  navigate(`/create?id=${p.id}`);
                                }}
                                className="catalogue-product-action catalogue-product-edit text-blue-600 hover:text-blue-800"
                                title="Edit product"
                                aria-label="Edit product"
                              >
                                <FiEdit size={16} />
                                <span className="catalogue-product-action-label hidden">Edit</span>
                              </button>
                              <button
                                onClick={() => {
                                  if (!guardCloudWrite()) return;
                                  setShelfTarget(p);
                                  setShowShelfConfirm(true);
                                }}
                                className="catalogue-product-action catalogue-product-shelf text-red-500 hover:text-red-800"
                                title="Shelf Item"
                                aria-label="Shelf item"
                              >
                                <MdInventory2 className="text-[18px]" />
                                <span className="catalogue-product-action-label hidden">Shelf</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setHistoryProduct({ id: String(p.id), name: p.name || "Product" })}
                                className="catalogue-product-action catalogue-product-history hidden lg:inline-flex"
                                title="Product history"
                                aria-label={`History for ${p.name || "product"}`}
                              >
                                <FiClock size={14} />
                              </button>

                              {/* Master Toggle Button - All Catalogues */}
                              <button
                                onClick={() => handleMasterStockToggleRequest(p.id)}
                                className={`catalogue-product-stock-toggle text-xs font-semibold px-2 py-1 rounded ${
                                  catalogues.every((cat) => (p as any)[cat.stockField])
                                    ? "bg-green-600 text-white"
                                    : "bg-gray-300 text-gray-700"
                                }`}
                                title="Toggle all catalogues"
                              >
                                {catalogues.every((cat) => (p as any)[cat.stockField]) ? "In Stock" : "Out of Stock"}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                </div>
              )}
            </Droppable>
          </DragDropContext>
        )}

        {/* Stay mounted when switching to Products (or into a single catalogue) so preview images are not torn down */}
        <div
          className="catalogues-page relative -mx-4"
          hidden={tab !== "catalogues" || selectedCatalogueInCataloguesTab != null}
        >
          <CataloguesList
            catalogues={catalogues}
            onSelectCatalogue={(catalogueId) => {
              setSelectedCatalogueInCataloguesTab(catalogueId);
              navigate(`/catalogues?catalogue=${encodeURIComponent(catalogueId)}`);
            }}
            imageMap={imageMap}
            products={products}
            onManageCatalogues={() => setShowManageCatalogues(true)}
            renamingCatalogueIds={renamingCatalogueIds}
          />
        </div>

        {tab === "catalogues" && selectedCatalogueInCataloguesTab && (
          <div className="relative -mx-4">
            {/* Black bar for catalogues */}
            <div className="fixed inset-x-0 top-0 h-[40px] bg-black z-50"></div>
            {/* Render the selected catalogue */}
            {(() => {
              const selectedCat = catalogues.find((c) => c.id === selectedCatalogueInCataloguesTab);
              if (!selectedCat) return null;

              return (
                <div key={selectedCat.id}>
                  <CatalogueView
                    filtered={visible}
                    allProducts={products}
                    setProducts={setProducts}
                    selected={selected}
                    setSelected={setSelected}
                    getLighterColor={getLighterColor}
                    imageMap={imageMap}
                    catalogueId={selectedCat.id}
                    catalogueLabel={selectedCat.label}
                    priceField={selectedCat.priceField}
                    priceUnitField={selectedCat.priceUnitField}
                    stockField={selectedCat.stockField}
                    deletedProducts={deletedProducts}
                    onBack={() => {
                      setSelected([]);
                      setSelectedCatalogueInCataloguesTab(null);
                      navigate('/catalogues', { replace: true });
                    }}
                  />
                </div>
              );
            })()}
          </div>
        )}
        </div>
      </main>

      {showShelfConfirm && (
        <PopupLayer>
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4"
          onClick={() => {
            setShowShelfConfirm(false);
            setShelfTarget(null);
          }}
        >
          <div
            className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full text-center border border-gray-100"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-gray-800 mb-3">
              Shelf this item now?
            </h2>
            <p className="text-sm text-gray-600 mb-5">
              It stays safe and can be restored or deleted later.
            </p>
            <div className="flex justify-center gap-2 flex-wrap">
              <button
                className="px-4 py-2 bg-blue-600 text-white rounded-full hover:bg-blue-800 transition"
                onClick={async () => {
                  if (shelfTarget) {
                    if (!guardCloudWrite()) return;
                    console.log('🗑️ Shelf button clicked for product:', shelfTarget.id);
                    await Haptics.impact({ style: ImpactStyle.Heavy });
                    // ✅ CRITICAL: Get the complete product object from the products array, not from stale shelfTarget
                    // This ensures all product data (including catalogueData, fields, etc.) is preserved
                    const completeProduct = products.find(p => p.id === shelfTarget.id);
                    if (!completeProduct) {
                      console.warn("Product not found in products array, using shelfTarget as fallback");
                    }
                    const productToShelf = completeProduct || shelfTarget;

                    const freshProducts = products.filter((x) => x.id !== productToShelf.id);
                    const freshDeleted = [productToShelf, ...deletedProducts];
                    console.log('📦 Shelf state updated:', {
                      productName: productToShelf.name,
                      productsCount: freshProducts.length,
                      deletedCount: freshDeleted.length
                    });
                    setProducts(freshProducts);
                    setDeletedProducts(freshDeleted);

                    // Direct sync like updateProduct for faster response
                    if (isStrictMode() && user?.uid) {
                      console.log('📤 Direct sync for shelved product');
                      syncProductsToCloud(freshProducts, freshDeleted, shelfMoveCloudSyncOptions(freshProducts)).then(cloudData => {
                        setProducts(cloudData.products);
                        setDeletedProducts(cloudData.deletedProducts);
                      }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
                    }

                    // If currently previewing this item, move to next
                    if (previewProduct && previewProduct.id === productToShelf.id) {
                      const idx = previewList.findIndex(p => p.id === productToShelf.id);
                      if (idx !== -1) {
                        const newPreviewList = previewList.filter(p => p.id !== productToShelf.id);
                        setPreviewList(newPreviewList);
                        if (newPreviewList.length > 0) {
                          const nextIdx = idx < newPreviewList.length ? idx : newPreviewList.length - 1;
                          setPreviewProduct(newPreviewList[nextIdx]);
                        } else {
                          setPreviewProduct(null);
                        }
                      } else {
                        setPreviewProduct(null);
                      }
                    } else {
                      // Even if not previewing it, update the list in background
                      setPreviewList(prev => prev.filter(p => p.id !== productToShelf.id));
                    }
                  }
                  setShowShelfConfirm(false);
                  setShelfTarget(null);
                }}
              >
                Shelf
              </button>
              {showHiddenDangerShelfActions && (
              <button
                className="px-4 py-2 bg-orange-600 text-white rounded-full hover:bg-orange-800 transition"
                onClick={async () => {
                  if (!guardCloudWrite()) return;
                  await Haptics.impact({ style: ImpactStyle.Heavy });
                  // Move all products to shelf
                  const freshDeleted = [...deletedProducts, ...products];
                  setDeletedProducts(freshDeleted);
                  setProducts([]);
                  setPreviewProduct(null);
                  setPreviewList([]);

                  // Direct sync like updateProduct for faster response
                  if (isStrictMode() && user?.uid) {
                    console.log('📤 Direct sync for shelf all');
                    syncProductsToCloud([], freshDeleted, shelfMoveCloudSyncOptions([])).then(cloudData => {
                      setProducts(cloudData.products);
                      setDeletedProducts(cloudData.deletedProducts);
                    }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
                  }

                  setShowShelfConfirm(false);
                  setShelfTarget(null);
                }}
              >
                Shelf All
              </button>
              )}
              <button
                className="px-4 py-2 bg-gray-300 text-gray-800 rounded-full hover:bg-gray-400 transition"
                onClick={() => {
                  setShowShelfConfirm(false);
                  setShelfTarget(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
        </PopupLayer>
      )}

      {confirmToggleStock && (
        <PopupLayer>
        <div className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="bg-white rounded-xl shadow-xl border border-gray-200 p-6 max-w-sm w-full text-center">
            <h2 className="text-lg font-semibold text-gray-800 mb-3">Heads up!</h2>
            <p className="text-sm text-gray-600 mb-2">
              You're about to change stock status{confirmToggleStock.field === "MASTER" ? " for all catalogues" : ""}. Are you sure?
            </p>

            <label className="flex items-center justify-center gap-2 mt-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={bypassChecked}
                onChange={(e) => setBypassChecked(e.target.checked)}
              />
              Don't show this again for 5 minutes
            </label>

            <div className="flex justify-center gap-4 mt-5">
              <button
                className="px-4 py-2 rounded-full bg-gray-200 text-gray-800 hover:bg-gray-300 transition"
                onClick={() => {
                  setConfirmToggleStock(null);
                  setBypassChecked(false);
                }}
              >
                Cancel
              </button>
              <button
                className="px-4 py-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 transition"
                onClick={() => {
                  const { id, field } = confirmToggleStock;
                  if (!guardCloudWrite()) return;

                  if (bypassChecked) {
                    sessionStorage.setItem("bypassStockWarningUntil", (Date.now() + 5 * 60 * 1000).toString());
                  }

                  Haptics.impact({ style: ImpactStyle.Medium });

                  let freshProducts: any[];
                  if (field === "MASTER") {
                    freshProducts = products.map((p) => {
                      if (p.id === id) {
                        const allInStock = catalogues.every((cat) =>
                          isProductInStockForCatalogue(p, cat.id, cat)
                        );
                        return applyMasterCatalogueStockChange(p, catalogues, !allInStock);
                      }
                      return p;
                    });
                  } else {
                    freshProducts = products.map((p) => {
                      if (p.id !== id) return p;
                      const cat = catalogues.find((c) => c.stockField === field);
                      if (!cat) return { ...p, [field]: !p[field] };
                      return toggleProductStockForCatalogue(p, cat.id, field, cat);
                    });
                  }
                  const beforeProduct = products.find((p) => p.id === id);
                  const afterProduct = freshProducts.find((p) => p.id === id);
                  if (beforeProduct && afterProduct) {
                    recordProductHistory({ userId: user?.uid, productId: String(id), before: beforeProduct, after: afterProduct });
                  }
                  setProducts(freshProducts);

                  if (isStrictMode() && user?.uid) {
                    syncProductsToCloud(freshProducts, deletedProducts, shelfMoveCloudSyncOptions(freshProducts, [String(id)])).then(cloudData => {
                      setProducts(cloudData.products);
                      setDeletedProducts(cloudData.deletedProducts);
                    }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
                  }

                  setConfirmToggleStock(null);
                  setBypassChecked(false);
                }}
              >
                OK
              </button>
            </div>
          </div>
        </div>
        </PopupLayer>
      )}

      {historyProduct && (
        <ProductHistoryModal
          productId={historyProduct.id}
          productName={historyProduct.name}
          open
          onClose={() => setHistoryProduct(null)}
        />
      )}

      {previewProduct && (
        <ProductPreviewModal
          product={previewProduct}
          tab={tab}
          catalogueId={selectedCatalogueInCataloguesTab}
          filteredProducts={previewList}
          onClose={() => setPreviewProduct(null)}
          onEdit={() => {
            if (!guardCloudWrite()) return;
            persistProductsListScrollForEdit(scrollRef.current);
            navigate(`/create?id=${previewProduct.id}`);
          }}
          onDuplicate={duplicateProduct}
          onToggleStock={(fieldOrProduct, isMasterToggle) => {
            let updated;

            if (isMasterToggle && typeof fieldOrProduct === 'object') {
              const allInStock = catalogues.every((cat) =>
                isProductInStockForCatalogue(fieldOrProduct, cat.id, cat)
              );
              updated = applyMasterCatalogueStockChange(
                previewProduct,
                catalogues,
                !allInStock
              );
            } else {
              const field = fieldOrProduct;
              const cat = catalogues.find((c) => c.stockField === field);
              updated = cat
                ? toggleProductStockForCatalogue(previewProduct, cat.id, field, cat)
                : { ...previewProduct, [field]: !previewProduct[field] };
            }

            updateProduct(updated);
            setPreviewProduct(updated);
          }}
          onSwipeLeft={(next) => setPreviewProduct(next)}
          onSwipeRight={(prev) => setPreviewProduct(prev)}
          onShelf={(product) => {
            // Perform shelf action directly since ProductPreviewModal already showed confirmation
            const toShelf = product || previewProduct;
            if (!toShelf) return;
            if (!guardCloudWrite()) return;

            Haptics.impact({ style: ImpactStyle.Heavy });

            // ✅ CRITICAL: Get the complete product object from the products array, not from stale reference
            // This ensures all product data (including catalogueData, fields, etc.) is preserved
            const completeProduct = products.find(p => p.id === toShelf.id);
            if (!completeProduct) {
              console.warn("Product not found in products array, using toShelf as fallback");
            }
            const productToShelf = completeProduct || toShelf;

            const freshProducts = products.filter((p) => p.id !== productToShelf.id);
            const freshDeleted = [productToShelf, ...deletedProducts];
            setProducts(freshProducts);
            setDeletedProducts(freshDeleted);

            // Direct sync like updateProduct for faster response
            if (isStrictMode() && user?.uid) {
              console.log('📤 Direct sync for shelved product from preview');
              syncProductsToCloud(freshProducts, freshDeleted, shelfMoveCloudSyncOptions(freshProducts)).then(cloudData => {
                setProducts(cloudData.products);
                setDeletedProducts(cloudData.deletedProducts);
              }).catch(err => showToast(err?.message || 'Cloud save unconfirmed. Check your catalogue.', 'error'));
            }

            // Move to next item in preview
            const idx = previewList.findIndex(p => p.id === productToShelf.id);
            if (idx !== -1) {
              const newPreviewList = previewList.filter(p => p.id !== productToShelf.id);
              setPreviewList(newPreviewList);

              if (newPreviewList.length > 0) {
                const nextIdx = idx < newPreviewList.length ? idx : newPreviewList.length - 1;
                setPreviewProduct(newPreviewList[nextIdx]);
              } else {
                setPreviewProduct(null);
              }
            } else {
              setPreviewProduct(null);
            }
          }}
        />
      )}

      <MainAppBottomNav active={pathname === "/catalogues" ? "catalogues" : "products"} sideDrawerOpen={menuOpen} modalOpen={!!previewProduct} />

      {tab === "products" && (
        <>
          <SupportWhatsAppFab />

          {/* Sibling of FAB column so z-40 is not trapped under in-parent z-35 scrim */}
          <AnimatePresence>
            {productFabExpanded && (
              <motion.div
                key="fab-scrim"
                role="presentation"
                className="fixed inset-0 z-[35] cursor-default bg-slate-900/45 backdrop-blur-[2px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                onClick={() => setProductFabExpanded(false)}
              />
            )}
          </AnimatePresence>

          <div
            className="catalogue-product-fab fixed right-4 z-40 flex flex-col items-end gap-3"
            style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 64px)" }}
          >
          <AnimatePresence>
            {productFabExpanded && (
              <motion.div
                key="fab-actions"
                className="flex min-h-0 flex-col-reverse items-end gap-2.5"
                initial={false}
                aria-hidden={false}
              >
                <motion.button
                  type="button"
                  custom={0}
                  variants={fabDialItem}
                  initial="hidden"
                  animate="visible"
                  exit="leave"
                  onClick={async () => {
                    if (!guardCloudWrite()) return;
                    await Haptics.impact({ style: ImpactStyle.Medium });
                    setProductFabExpanded(false);
                    navigate("/create-bulk");
                  }}
                  className="group flex min-h-[52px] items-center gap-3 rounded-2xl py-2 pl-4 pr-2 text-left text-white shadow-xl shadow-indigo-500/35 ring-1 ring-white/15 transition-[box-shadow,filter] hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-indigo-500/40 hover:brightness-105 active:scale-[0.98] active:brightness-95 sm:pl-5"
                  style={{
                    background:
                      "linear-gradient(135deg, #7c3aed 0%, #4f46e5 45%, #4338ca 100%)",
                  }}
                  title="Bulk add from gallery"
                  aria-label="Bulk add from gallery"
                >
                  <div className="min-w-0 pr-1 text-right">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-white/70">
                      Gallery
                    </div>
                    <div className="text-[15px] font-bold tracking-tight">Bulk import</div>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 shadow-inner ring-1 ring-white/25 backdrop-blur-sm transition-transform group-hover:scale-105">
                    <FiImage size={20} className="opacity-95" strokeWidth={2.25} />
                  </span>
                </motion.button>

                <motion.button
                  type="button"
                  custom={1}
                  variants={fabDialItem}
                  initial="hidden"
                  animate="visible"
                  exit="leave"
                  onClick={async () => {
                    if (!guardCloudWrite()) return;
                    await Haptics.impact({ style: ImpactStyle.Medium });
                    setProductFabExpanded(false);
                    navigate("/create");
                  }}
                  className="group flex min-h-[52px] items-center gap-3 rounded-2xl py-2 pl-4 pr-2 text-left text-white shadow-xl shadow-sky-500/35 ring-1 ring-white/15 transition-[box-shadow,filter] hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-sky-500/40 hover:brightness-105 active:scale-[0.98] active:brightness-95 sm:pl-5"
                  style={{
                    background:
                      "linear-gradient(135deg, #0ea5e9 0%, #2563eb 50%, #1d4ed8 100%)",
                  }}
                  title="Create one product"
                  aria-label="Create one product"
                >
                  <div className="min-w-0 pr-1 text-right">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-white/70">
                      New
                    </div>
                    <div className="text-[15px] font-bold tracking-tight">Single product</div>
                  </div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 shadow-inner ring-1 ring-white/25 backdrop-blur-sm transition-transform group-hover:scale-105">
                    <FiPlus size={22} className="opacity-95" strokeWidth={2.5} />
                  </span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>

          <motion.button
            type="button"
            onClick={async () => {
              await Haptics.impact({ style: ImpactStyle.Light });
              setProductFabExpanded((v) => !v);
            }}
            animate={{ rotate: productFabExpanded ? 45 : 0 }}
            whileTap={{ scale: 0.92 }}
            transition={{
              rotate: { type: "spring", stiffness: 400, damping: 24 },
            }}
            className="relative flex h-14 w-14 items-center justify-center rounded-full text-white shadow-2xl shadow-blue-600/45 ring-2 ring-white/20 ring-offset-2 ring-offset-transparent hover:shadow-blue-500/55"
            style={{
              background: "linear-gradient(145deg, #38bdf8 0%, #2563eb 42%, #1e40af 100%)",
            }}
            aria-expanded={productFabExpanded}
            aria-haspopup="menu"
            aria-label={productFabExpanded ? "Close create options" : "Create product"}
            title="Create"
          >
            <FiPlus size={26} strokeWidth={2.75} />
            {productFabExpanded && (
              <span
                className="pointer-events-none absolute inset-0 rounded-full bg-white/10"
                aria-hidden
              />
            )}
          </motion.button>
          </div>
        </>
      )}

      <SideDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        products={products}
        imageMap={imageMap}
        setProducts={setProducts}
        setDeletedProducts={setDeletedProducts}
        selected={selected}
        onShowTutorial={() => {
          setShowTutorial(true);
          setMenuOpen(false);
        }}
        darkMode={darkMode}
        setDarkMode={setDarkMode}
        isRendering={isRendering}
        renderProgress={renderProgress}
        renderResult={renderResult}
        setRenderResult={setRenderResult}
        handleRenderAllImages={handleRenderAllImages}
      />

      {showDesktopBulkEdit && (
        <BulkEdit
          products={products}
          allProducts={products}
          imageMap={imageMap}
          setProducts={setProducts}
          onClose={() => setShowDesktopBulkEdit(false)}
          triggerRender={handleRenderAllImages}
          catalogueId={undefined}
          priceField={undefined}
          priceUnitField={undefined}
          stockField={undefined}
          setShowAddProductsModal={undefined}
        />
      )}

      {showManageCatalogues && (
        <ManageCatalogues
          onClose={() => {
            setShowManageCatalogues(false);
            // Refresh catalogues after management
            const updated = getAllCatalogues();
            setCatalogues(updated);
          }}
          onCataloguesChanged={(newCatalogues) => {
            setCatalogues(newCatalogues);
          }}
          products={products}
          setProducts={setProducts}
          renamingCatalogueIds={renamingCatalogueIds}
        />
      )}

      <RatingModal
        isOpen={showRatingModal}
        productCount={productCountForRating}
        onClose={() => {
          setShowRatingModal(false);
        }}
      />
        </>
      )}
    </div>
  );
}
