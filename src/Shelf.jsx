import React, { useState, useEffect } from "react";
import { HIDDEN_MENU_UNLOCKED_EVENT } from "./utils/hiddenMenuFeatures";
import { useNavigate } from "react-router-dom";
import { MdOutlineHome } from "react-icons/md";
import { FiArchive, FiSearch } from "react-icons/fi";
import ProductPreviewModal from "./ProductPreviewModal";
import SideDrawer from "./SideDrawer";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { deleteRenderedImageForProduct } from "./Save";
import { tryReadProductSourceAsDataUrl, deleteProductSourceImagesBestEffort } from "./utils/productSourceImage";
import { deleteAllDeletedProducts, deleteProductFromSupabase } from "./services/supabaseSync";
import { useSync } from "./context/SyncContext";
import { useCloudWriteGate } from "./hooks/useCloudWriteGate";
import { SyncBusyOverlay } from "./components/SyncBusyOverlay";
import PopupLayer from "./components/PopupLayer";

/** Full-screen delete spinner: show max this long; Supabase/R2/local cleanup may continue after. */
const SHELF_DELETE_OVERLAY_MS = 2000;

export default function Shelf({ deletedProducts, setDeletedProducts, setProducts, products, imageMap: globalImageMap, user }) {
  const { syncProductsToCloud, isStrictMode } = useSync();
  const { guardCloudWrite } = useCloudWriteGate();
  const [shelfPermanentDeleteBusy, setShelfPermanentDeleteBusy] = useState(false);
  const [previewProduct, setPreviewProduct] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktopQuery.matches) setMenuOpen(false); };
    closeOnDesktop();
    desktopQuery.addEventListener("change", closeOnDesktop);
    return () => desktopQuery.removeEventListener("change", closeOnDesktop);
  }, []);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [showDeleteAllConfirm, setShowDeleteAllConfirm] = useState(false);
  const [imageMap, setImageMap] = useState({});
  const [showHiddenShelfActions, setShowHiddenShelfActions] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const navigate = useNavigate();

  useEffect(() => {
    const onUnlocked = () => setShowHiddenShelfActions(true);
    window.addEventListener(HIDDEN_MENU_UNLOCKED_EVENT, onUnlocked);
    return () => window.removeEventListener(HIDDEN_MENU_UNLOCKED_EVENT, onUnlocked);
  }, []);

  // Load imageMap for deleted products
  useEffect(() => {
    const loadShelfImages = async () => {
      const map = {};
      for (const p of deletedProducts) {
        let resolved = await tryReadProductSourceAsDataUrl(p);
        if (!resolved) {
          resolved = (typeof p.image === "string" && p.image) || p.imageUrl || "";
        }
        map[p.id] = resolved;
      }
      setImageMap(map);
    };
    loadShelfImages();
  }, [deletedProducts]);

  const handleRestore = async (product) => {
    const freshProducts = [product, ...products];
    const freshDeleted = deletedProducts.filter((p) => p.id !== product.id);
    setProducts(freshProducts);
    setDeletedProducts(freshDeleted);

    if (isStrictMode() && user?.uid) {
      try {
        const cloudData = await syncProductsToCloud(freshProducts, freshDeleted, {
          skipFullCloudRefresh: true,
          maxSyncUiMs: 1000,
          fullListForPosition: freshProducts,
        });
        setProducts(cloudData.products);
        setDeletedProducts(cloudData.deletedProducts);
        console.log(`✅ Product ${product.id} restored and synced to cloud`);
      } catch (err) {
        console.error(`❌ Error syncing restoration:`, err);
      }
    }
  };

  const confirmDelete = (id) => {
    setDeleteTargetId(id);
    setShowDeleteConfirm(true);
  };

  const handleDelete = async () => {
    if (!deleteTargetId) return;
    if (!guardCloudWrite()) return;

    const toDelete = deletedProducts.find(p => p.id === deleteTargetId);
    if (!toDelete) {
      setDeleteTargetId(null);
      setShowDeleteConfirm(false);
      return;
    }

    if (!user?.uid) {
      alert("Please login to permanently delete from cloud.");
      return;
    }

    setShowDeleteConfirm(false);
    setDeleteTargetId(null);
    setShelfPermanentDeleteBusy(true);
    const overlayCapTimer = window.setTimeout(() => {
      setShelfPermanentDeleteBusy(false);
    }, SHELF_DELETE_OVERLAY_MS);

    try {
      // 1) Delete from Supabase + R2 FIRST
      const result = await deleteProductFromSupabase(user.uid, String(toDelete.id));
      if (!result.success) {
        console.error(`❌ Failed to delete from Supabase:`, result.error);
        alert(result.error || "Failed to delete from cloud. Please try again.");
        return;
      }
      console.log(`✅ Product ${toDelete.id} permanently deleted from Supabase`);

      // 2) After cloud success, remove from local state (no product-added event)
      setDeletedProducts((prev) => prev.filter((p) => p.id !== toDelete.id));

      // 3) Local file cleanup (best-effort; may finish after overlay hides)
      try {
        await deleteRenderedImageForProduct(toDelete.id);
        await deleteProductSourceImagesBestEffort(toDelete);
      } catch (err) {
        console.warn(`⚠️ Failed to clean up files for product ${toDelete.id}:`, err);
      }
    } finally {
      window.clearTimeout(overlayCapTimer);
      setShelfPermanentDeleteBusy(false);
    }
  };

  const handleDeleteAll = async () => {
    setShowDeleteAllConfirm(false);
    if (!guardCloudWrite()) return;

    if (!user?.uid) {
      alert("Please login to permanently delete from cloud.");
      return;
    }

    const snapshot = [...deletedProducts];
    setShelfPermanentDeleteBusy(true);
    const overlayCapTimerAll = window.setTimeout(() => {
      setShelfPermanentDeleteBusy(false);
    }, SHELF_DELETE_OVERLAY_MS);

    try {
      const result = await deleteAllDeletedProducts(user.uid);
      if (!result.success) {
        console.error('❌ Failed to delete shelf from Supabase:', result.error);
        alert(result.error || "Failed to delete shelf items from cloud. Please try again.");
        return;
      }

      console.log('✅ All shelf items permanently deleted from Supabase');
      setDeletedProducts([]);

      // Local file cleanup (best-effort; may finish after overlay hides)
      for (const product of snapshot) {
        try {
          await deleteRenderedImageForProduct(product.id);
          await deleteProductSourceImagesBestEffort(product);
        } catch (err) {
          console.warn(`⚠️ Failed to clean up files for product ${product.id}:`, err);
        }
      }
    } catch (err) {
      console.error('❌ Error deleting shelf:', err);
      alert("Failed to delete shelf items from cloud. Please try again.");
    } finally {
      window.clearTimeout(overlayCapTimerAll);
      setShelfPermanentDeleteBusy(false);
    }
  };

  const searchQuery = searchTerm.trim().toLowerCase();
  const visibleItems = deletedProducts.filter((p) => (p.name || "").toLowerCase().includes(searchQuery));

  return (
    <div className="w-full h-screen flex flex-col bg-gradient-to-b from-white to-gray-100 lg:bg-none lg:bg-[#f6f8fc] relative">
        {shelfPermanentDeleteBusy && (
          <SyncBusyOverlay
            title="Deleting…"
            subtitle="Removing from cloud and cleaning up files"
          />
        )}
        <div className="sticky top-0 h-[40px] bg-black z-50"></div>
        <header className="hidden lg:flex sticky top-[40px] z-40 bg-white border-b border-slate-200/90 shadow-sm min-h-[3.5rem] items-center justify-between gap-3 px-4 py-2.5 relative">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-600/25">
              <FiArchive size={18} strokeWidth={2.25} aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">Shelf</h1>
              <p className="text-[11px] font-medium text-slate-500 truncate">
                {deletedProducts.length} {deletedProducts.length === 1 ? "item" : "items"} · Restore or permanently delete
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative w-[min(38vw,430px)] min-w-[220px]">
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="text"
                placeholder="Search shelf..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-10 pl-9 pr-3 text-sm border border-[#dce3ee] rounded-[9px] bg-[#f8faff] focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            {showHiddenShelfActions && deletedProducts.length > 0 && (
              <button
                onClick={() => setShowDeleteAllConfirm(true)}
                className="h-10 px-4 rounded-[9px] bg-red-500 text-white text-xs font-semibold hover:bg-red-700 transition"
                title="Delete all items permanently"
              >
                Delete All
              </button>
            )}
          </div>
        </header>
        <header className="lg:hidden sticky top-[40px] z-40 bg-white/80 backdrop-blur-sm border-b border-gray-200 min-h-14 flex items-center gap-3 px-4 relative">
        <button
          onClick={() => setMenuOpen(true)}
          className="relative w-8 h-8 shrink-0 flex items-center justify-center text-gray-700"
          aria-label="Menu"
          title="Menu"
        >
          <svg
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <h1 className="text-xl font-bold flex-1 text-center">Shelf</h1>
        {showHiddenShelfActions && deletedProducts.length > 0 && (
          <button
            onClick={() => setShowDeleteAllConfirm(true)}
            className="text-xs font-medium px-3 py-1 bg-red-500 text-white rounded hover:bg-red-700 transition"
            title="Delete all items permanently"
          >
            Delete All
          </button>
        )}
        <button
          onClick={() => navigate("/")}
          className="w-8 h-8 flex items-center justify-center rounded-md text-gray-600 hover:text-blue-600 hover:bg-gray-200 transition"
          title="Go to Home"
        >
          <MdOutlineHome size={24} />
        </button>
      </header>

      <main className="flex-1 overflow-y-auto px-4 pb-24 lg:px-0 lg:pb-10">
        <div className="lg:mx-auto lg:w-full lg:max-w-[1320px] lg:px-7 lg:pt-6">
        {deletedProducts.length === 0 ? (
          <div className="text-center text-gray-500 mt-10 lg:mt-0 lg:py-20 lg:bg-white lg:border lg:border-dashed lg:border-gray-300 lg:rounded-2xl">Shelf is empty</div>
        ) : visibleItems.length === 0 ? (
          <div className="text-center text-gray-500 mt-10 lg:mt-0 lg:py-16 lg:bg-white lg:border lg:border-[#e1e6ed] lg:rounded-xl">No items match your search</div>
        ) : (
          <>
          <div className="hidden lg:grid lg:grid-cols-[minmax(0,1fr)_280px] items-center min-h-[44px] px-[22px] border border-[#e1e6ed] border-b-0 rounded-t-xl bg-[#f8fafc] text-[#78869a] text-[10px] font-bold tracking-[.1em] uppercase">
            <span>Item</span>
            <span className="text-center">Actions</span>
          </div>
          <div className="space-y-3 mt-4 lg:space-y-0 lg:mt-0 lg:rounded-b-xl lg:border lg:border-[#e1e6ed] lg:bg-white lg:overflow-hidden">
            {visibleItems.map((p) => (
              <div
                key={p.id}
                onClick={() => setPreviewProduct(p)}
                className="flex justify-between items-center gap-3 border p-3 rounded bg-gray-100 cursor-pointer min-h-[60px] lg:bg-white lg:border-0 lg:border-b lg:border-[#edf0f4] lg:rounded-none lg:px-[22px] lg:py-2.5 lg:min-h-[78px] lg:gap-6 lg:last:border-b-0 lg:hover:bg-[#f8faff]"
              >
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className="w-12 h-12 lg:w-14 lg:h-14 shrink-0 rounded-xl overflow-hidden border border-[#e5eaf1] lg:shadow-sm bg-white flex items-center justify-center">
                    {imageMap[p.id] ? (
                      <img
                        src={imageMap[p.id]}
                        alt={p.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                          e.currentTarget.parentElement.innerHTML =
                            '<span class="text-[10px] text-gray-400 text-xs">No image</span>';
                        }}
                      />
                    ) : p.id in imageMap ? (
                      <span className="text-[10px] text-gray-400">No image</span>
                    ) : (
                      <span className="text-[10px] text-gray-400">Loading...</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate lg:text-sm lg:text-[#202d43]">{p.name}</div>
                    <div className="text-xs text-gray-500 truncate">{p.field1 || p.color}</div>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0 lg:w-[280px] lg:justify-end">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRestore(p);
                    }}
                    className="text-xs font-medium px-3 py-1 bg-green-500 text-white rounded hover:bg-green-700 lg:h-9 lg:min-w-[104px] lg:border lg:border-[#d6f5e0] lg:bg-[#effcf4] lg:text-[#23804c] lg:hover:bg-[#dcf7e7] lg:rounded-lg lg:text-[11px] lg:font-semibold"
                  >
                    Restore
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      Haptics.impact({ style: ImpactStyle.Medium });
                      confirmDelete(p.id);
                    }}
                    className="text-xs font-medium px-3 py-1 bg-red-500 text-white rounded hover:bg-red-700 lg:h-9 lg:min-w-[104px] lg:border lg:border-[#fee2e2] lg:bg-[#fff7f5] lg:text-[#b54742] lg:hover:bg-[#fee2e2] lg:rounded-lg lg:text-[11px] lg:font-semibold"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
          </>
        )}
        </div>

        {previewProduct && (
          <ProductPreviewModal
            product={previewProduct}
            tab="shelf"
            filteredProducts={deletedProducts}
            onClose={() => setPreviewProduct(null)}
            onEdit={null}
            onToggleStock={null}
            onSwipeLeft={(next) => setPreviewProduct(next)}
            onSwipeRight={(prev) => setPreviewProduct(prev)}
            onShelf={() => {}}
          />
        )}
      </main>

      <SideDrawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        products={products}
        setProducts={setProducts}
        deletedProducts={deletedProducts}
        setDeletedProducts={setDeletedProducts}
        imageMap={globalImageMap}
        selected={[]}
        onShowTutorial={() => {
          navigate("/");
          setMenuOpen(false);
        }}
      />

      {showDeleteConfirm && (
        <PopupLayer>
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4"
          onClick={() => setShowDeleteConfirm(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full text-center border border-gray-100"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-gray-800 mb-3">
              Delete this item permanently?
            </h2>
            <p className="text-sm text-gray-600 mb-5">
              This action cannot be undone. The item will be permanently removed from your Catalogue.
            </p>
            <div className="flex justify-center gap-4">
              <button
                className="px-4 py-2 bg-red-600 text-white rounded-full hover:bg-red-700 transition"
                onClick={handleDelete}
              >
                Delete
              </button>
              <button
                className="px-4 py-2 bg-gray-300 text-gray-800 rounded-full hover:bg-gray-400 transition"
                onClick={() => setShowDeleteConfirm(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
        </PopupLayer>
      )}

      {showDeleteAllConfirm && (
        <PopupLayer>
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm px-4"
          onClick={() => setShowDeleteAllConfirm(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full text-center border border-gray-100"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold text-gray-800 mb-3">
              Delete all items permanently?
            </h2>
            <p className="text-sm text-gray-600 mb-2">
              This will permanently delete all {deletedProducts.length} item{deletedProducts.length !== 1 ? 's' : ''} in your Shelf.
            </p>
            <p className="text-sm text-gray-600 mb-5">
              This action cannot be undone.
            </p>
            <div className="flex justify-center gap-4">
              <button
                className="px-4 py-2 bg-red-600 text-white rounded-full hover:bg-red-700 transition"
                onClick={handleDeleteAll}
              >
                Delete All
              </button>
              <button
                className="px-4 py-2 bg-gray-300 text-gray-800 rounded-full hover:bg-gray-400 transition"
                onClick={() => setShowDeleteAllConfirm(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
        </PopupLayer>
      )}
    </div>
  );
}
