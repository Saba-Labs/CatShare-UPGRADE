import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiChevronDown, FiSearch } from 'react-icons/fi';
import WarehouseQtyStepper from '../../../components/WarehouseQtyStepper';
import { useToast } from '../../../context/ToastContext';
import { useCloudWriteGate } from '../../../hooks/useCloudWriteGate';
import { adjustInventoryLevelsBatch, fetchInventoryLevels } from '../../../services/inventoryService';
import type { InventoryLevel } from '../../../types/inventory';
import { notifyWarehouseInventoryUpdated } from '../../../utils/catalogueWarehouseStock';
import { isBrowserOnline } from '../../../utils/cloudWritePolicy';
import {
  formatVariantSelectionSummary,
  getAllVariantCombinations,
  getProductVariantGroups,
  getVariantCombinationData,
  getVariantPrimaryImageUrl,
} from '../../../utils/productVariants';
import {
  readCachedInventoryLevels,
  writeCachedInventoryLevels,
} from '../../../utils/warehouseCache';
import { useWarehouse } from '../WarehouseContext';
import { useWarehouseHeaderActions } from './WarehouseShell';
import { pickDisplayImage, stockLineKey, type WarehouseProduct } from '../warehouseUtils';

type StockTableRow = {
  key: string;
  product: WarehouseProduct;
  variantId: string | null;
  variantLabel: string;
};

function buildStockRows(list: WarehouseProduct[]): StockTableRow[] {
  return list.flatMap((product) => {
    const groups = getProductVariantGroups(product.raw);
    const combos = groups.length > 0 ? getAllVariantCombinations(groups) : [];
    if (combos.length === 0) {
      return [{ key: product.id, product, variantId: null, variantLabel: '' }];
    }
    return combos.map((combo) => ({
      key: `${product.id}:${combo.id || 'base'}`,
      product,
      variantId: combo.id || null,
      variantLabel: formatVariantSelectionSummary(groups, combo.selections) || 'Variant',
    }));
  });
}

function getProductUnit(product: WarehouseProduct): string {
  const unit = product.raw.price1Unit;
  return typeof unit === 'string' && unit !== 'None' ? unit : '';
}

function mergeSavedLevels(prev: InventoryLevel[], saved: InventoryLevel[]): InventoryLevel[] {
  const next = [...prev];
  for (const level of saved) {
    const idx = next.findIndex(
      (l) =>
        l.productId === level.productId &&
        (l.variantCombinationId ?? '') === (level.variantCombinationId ?? '')
    );
    if (idx >= 0) next[idx] = level;
    else next.push(level);
  }
  return next;
}

function applyLevelsToState(
  list: InventoryLevel[],
  setLevels: (v: InventoryLevel[]) => void,
  setQtyDraft: (v: Record<string, number>) => void
) {
  setLevels(list);
  const draft: Record<string, number> = {};
  for (const lvl of list) {
    draft[stockLineKey(lvl.productId, lvl.variantCombinationId)] = lvl.onHand;
  }
  setQtyDraft(draft);
}

export default function InventoryStockEditor({ roomId }: { roomId: string }) {
  const { effectiveUid, products } = useWarehouse();
  const headerActionsEl = useWarehouseHeaderActions();
  const { showToast } = useToast();
  const { guardCloudWrite } = useCloudWriteGate();

  const [roomLoading, setRoomLoading] = useState(true);
  const [levels, setLevels] = useState<InventoryLevel[]>([]);
  const [qtyDraft, setQtyDraft] = useState<Record<string, number>>({});
  const [productSearch, setProductSearch] = useState('');
  const [expandedProductIds, setExpandedProductIds] = useState<Set<string>>(new Set());
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const refreshLevels = useCallback(async () => {
    if (!effectiveUid || !roomId) return;
    const cached = readCachedInventoryLevels(effectiveUid, roomId);

    if (!isBrowserOnline()) {
      if (cached.length > 0) {
        applyLevelsToState(cached, setLevels, setQtyDraft);
      }
      return;
    }

    const res = await fetchInventoryLevels(effectiveUid, roomId);
    if (!res.error) {
      const list = res.data ?? [];
      applyLevelsToState(list, setLevels, setQtyDraft);
      writeCachedInventoryLevels(effectiveUid, roomId, list);
    } else if (cached.length > 0) {
      applyLevelsToState(cached, setLevels, setQtyDraft);
    }
  }, [effectiveUid, roomId]);

  useLayoutEffect(() => {
    if (!effectiveUid || !roomId) {
      setRoomLoading(false);
      return;
    }
    const cached = readCachedInventoryLevels(effectiveUid, roomId);
    if (cached.length > 0) {
      applyLevelsToState(cached, setLevels, setQtyDraft);
      setRoomLoading(false);
    }
  }, [effectiveUid, roomId]);

  useEffect(() => {
    let cancelled = false;
    const hasCache =
      Boolean(effectiveUid && roomId) &&
      readCachedInventoryLevels(effectiveUid, roomId).length > 0;
    if (!hasCache) {
      setRoomLoading(true);
    }
    void (async () => {
      await refreshLevels();
      if (!cancelled) setRoomLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshLevels, effectiveUid, roomId]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  const stockTableRows = useMemo(() => buildStockRows(filteredProducts), [filteredProducts]);
  const allStockRows = useMemo(() => buildStockRows(products), [products]);

  useEffect(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return;
    const toExpand = new Set<string>();
    for (const product of filteredProducts) {
      const groups = getProductVariantGroups(product.raw);
      const combos = groups.length > 0 ? getAllVariantCombinations(groups) : [];
      if (combos.length === 0) continue;
      const nameMatch =
        product.name.toLowerCase().includes(q) || product.subtitle.toLowerCase().includes(q);
      const variantMatch = combos.some((combo) =>
        formatVariantSelectionSummary(groups, combo.selections).toLowerCase().includes(q)
      );
      if (nameMatch || variantMatch) toExpand.add(product.id);
    }
    if (toExpand.size > 0) {
      setExpandedProductIds((prev) => new Set([...prev, ...toExpand]));
    }
  }, [productSearch, filteredProducts]);

  const getLevelFor = useCallback(
    (productId: string, variantId: string | null) =>
      levels.find(
        (l) =>
          l.productId === productId &&
          (l.variantCombinationId ?? '') === (variantId ?? '')
      ),
    [levels]
  );

  const getQty = useCallback(
    (productId: string, variantId: string | null) => {
      const key = stockLineKey(productId, variantId);
      if (key in qtyDraft) return qtyDraft[key];
      return getLevelFor(productId, variantId)?.onHand ?? 0;
    },
    [qtyDraft, getLevelFor]
  );

  const getAvailable = useCallback(
    (productId: string, variantId: string | null) =>
      getLevelFor(productId, variantId)?.onHand ?? 0,
    [getLevelFor]
  );

  const setQty = useCallback((productId: string, variantId: string | null, next: number) => {
    const key = stockLineKey(productId, variantId);
    setQtyDraft((prev) => ({ ...prev, [key]: next }));
  }, []);

  const pendingChanges = useMemo(
    () =>
      allStockRows.flatMap((row) => {
        const total = getQty(row.product.id, row.variantId);
        const available = getAvailable(row.product.id, row.variantId);
        return total === available ? [] : [{ row, total }];
      }),
    [allStockRows, getQty, getAvailable]
  );

  const saveStock = useCallback(async () => {
    if (!effectiveUid || !roomId || pendingChanges.length === 0) return;
    if (!guardCloudWrite()) return;
    setSaving(true);
    const res = await adjustInventoryLevelsBatch(
      effectiveUid,
      roomId,
      pendingChanges.map(({ row, total }) => ({
        productId: row.product.id,
        variantCombinationId: row.variantId,
        onHand: total,
        lowStockThreshold: getLevelFor(row.product.id, row.variantId)?.lowStockThreshold ?? null,
      }))
    );
    setSaving(false);
    if (res.error || !res.data) {
      showToast('Could not save stock', 'error');
      return;
    }
    const merged = mergeSavedLevels(levels, res.data);
    setLevels(merged);
    setQtyDraft({});
    writeCachedInventoryLevels(effectiveUid, roomId, merged);
    notifyWarehouseInventoryUpdated();
    showToast('Stock saved', 'success');
  }, [effectiveUid, roomId, pendingChanges, guardCloudWrite, getLevelFor, levels, showToast]);

  const toggleProductExpanded = useCallback((productId: string) => {
    setExpandedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }, []);

  const renderQtyStepper = (productId: string, variantId: string | null) => (
    <WarehouseQtyStepper
      value={getQty(productId, variantId)}
      onChange={(next) => setQty(productId, variantId, next)}
    />
  );

  const renderSimpleProductRow = (product: WarehouseProduct) => {
    const displaySrc = pickDisplayImage(product, product.imageUrl);
    return (
      <div className="wh-product-group" key={product.id}>
        <div className="wh-product-row">
          <div className="wh-thumb">
            {displaySrc ? (
              <img src={displaySrc} alt={product.name} loading="lazy" />
            ) : (
              <span className="wh-thumb-placeholder">No img</span>
            )}
          </div>
          <div className="wh-product-text">
            <div className="wh-product-name">{product.name}</div>
            {product.subtitle ? <div className="wh-product-sub">{product.subtitle}</div> : null}
          </div>
          {renderQtyStepper(product.id, null)}
        </div>
      </div>
    );
  };

  const renderVariantProductGroup = (
    product: WarehouseProduct,
    combos: ReturnType<typeof getAllVariantCombinations>
  ) => {
    const groups = getProductVariantGroups(product.raw);
    const isOpen = expandedProductIds.has(product.id);
    const totalStock = combos.reduce(
      (sum, combo) => sum + getQty(product.id, combo.id || null),
      0
    );
    const displaySrc = pickDisplayImage(product, product.imageUrl);

    return (
      <div className="wh-product-group" key={product.id}>
        <button
          type="button"
          className={`wh-product-header${isOpen ? ' open' : ''}`}
          aria-expanded={isOpen}
          onClick={() => toggleProductExpanded(product.id)}
        >
          <span className={`wh-chevron${isOpen ? ' open' : ''}`} aria-hidden>
            <FiChevronDown size={16} />
          </span>
          <div className="wh-thumb">
            {displaySrc ? (
              <img src={displaySrc} alt={product.name} loading="lazy" />
            ) : (
              <span className="wh-thumb-placeholder">No img</span>
            )}
          </div>
          <div className="wh-product-text">
            <div className="wh-product-name">{product.name}</div>
            {product.subtitle ? <div className="wh-product-sub">{product.subtitle}</div> : null}
            <div className="wh-product-options">
              {groups.map((g) => `${g.name}: ${g.options.join(', ')}`).join(' · ')}
            </div>
            <div className="wh-variant-meta">
              <span className="wh-variant-meta-pill">
                {combos.length} variant{combos.length === 1 ? '' : 's'}
              </span>
              <span className="wh-variant-meta-pill">{totalStock} in stock</span>
            </div>
          </div>
        </button>
        {isOpen ? (
          <div className="wh-variant-panel">
            {combos.map((combo) => {
              const variantData = getVariantCombinationData(product.raw, combo.selections);
              const variantLabel =
                formatVariantSelectionSummary(groups, combo.selections) || 'Variant';
              const variantSrc = pickDisplayImage(
                product,
                getVariantPrimaryImageUrl(product.raw, variantData) ?? product.imageUrl
              );
              return (
                <div key={combo.id || 'base'} className="wh-variant-row">
                  <div className="wh-thumb sm">
                    {variantSrc ? (
                      <img src={variantSrc} alt={variantLabel} loading="lazy" />
                    ) : (
                      <span className="wh-thumb-placeholder">No img</span>
                    )}
                  </div>
                  <div className="wh-product-text">
                    <div className="wh-variant-label">Variant</div>
                    <div className="wh-variant-name">{variantLabel}</div>
                  </div>
                  {renderQtyStepper(product.id, combo.id || null)}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  };

  if (roomLoading) {
    return <div className="wh-spinner" />;
  }

  const toolbarRow = (
    <div className="wh-stock-toolbar__row">
      <div className="wh-search-wrap">
        <FiSearch className="wh-search-icon" size={18} />
        <input
          className="wh-search"
          placeholder="Search products…"
          value={productSearch}
          onChange={(e) => setProductSearch(e.target.value)}
        />
      </div>
      <button
        type="button"
        className="wh-stock-save"
        disabled={pendingChanges.length === 0 || saving}
        onClick={() => void saveStock()}
      >
        {saving ? 'Saving…' : `Save changes${pendingChanges.length > 0 ? ` (${pendingChanges.length})` : ''}`}
      </button>
    </div>
  );

  return (
    <>
      {isDesktop ? (
        headerActionsEl ? createPortal(toolbarRow, headerActionsEl) : null
      ) : (
        <div className="wh-stock-toolbar">{toolbarRow}</div>
      )}
      {filteredProducts.length === 0 ? (
        <div className="wh-card wh-empty">
          <div className="wh-empty-icon">
            <FiSearch size={22} />
          </div>
          {productSearch ? 'No products match your search.' : 'No products yet.'}
        </div>
      ) : isDesktop ? (
        <table className="wh-stock-table">
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col">Variant</th>
              <th scope="col" className="wh-stock-table__num">Currently available</th>
              <th scope="col" className="wh-stock-table__num">Total</th>
              <th scope="col" className="wh-stock-table__num">Adjust</th>
            </tr>
          </thead>
          <tbody>
            {stockTableRows.map((row) => {
              const displaySrc = pickDisplayImage(row.product, row.product.imageUrl);
              return (
                <tr key={row.key}>
                  <td>
                    <div className="wh-stock-table__product">
                      <div className="wh-thumb sm">
                        {displaySrc ? (
                          <img src={displaySrc} alt={row.product.name} loading="lazy" />
                        ) : (
                          <span className="wh-thumb-placeholder">No img</span>
                        )}
                      </div>
                      <div className="wh-stock-table__names">
                        <div className="wh-stock-table__name">{row.product.name}</div>
                        {row.product.subtitle ? (
                          <div className="wh-stock-table__sub">{row.product.subtitle}</div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  <td className="wh-stock-table__muted">{row.variantLabel || '—'}</td>
                  <td className="wh-stock-table__num">
                    <strong className="wh-stock-table__qty">
                      {getAvailable(row.product.id, row.variantId)}
                    </strong>
                    {getProductUnit(row.product) ? (
                      <span className="wh-stock-table__unit"> {getProductUnit(row.product)}</span>
                    ) : null}
                  </td>
                  <td className="wh-stock-table__num">
                    <strong className="wh-stock-table__qty">
                      {getQty(row.product.id, row.variantId)}
                    </strong>
                    {getProductUnit(row.product) ? (
                      <span className="wh-stock-table__unit"> {getProductUnit(row.product)}</span>
                    ) : null}
                  </td>
                  <td className="wh-stock-table__num">
                    <WarehouseQtyStepper
                      min={-getAvailable(row.product.id, row.variantId)}
                      value={
                        getQty(row.product.id, row.variantId) -
                        getAvailable(row.product.id, row.variantId)
                      }
                      onChange={(delta) =>
                        setQty(
                          row.product.id,
                          row.variantId,
                          getAvailable(row.product.id, row.variantId) + delta
                        )
                      }
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="wh-product-list">
          <div className="wh-stock-table-head" aria-hidden="true">
            <span>Product</span>
            <span>Stock</span>
          </div>
          {filteredProducts.map((product) => {
            const groups = getProductVariantGroups(product.raw);
            const combos = groups.length > 0 ? getAllVariantCombinations(groups) : [];
            if (combos.length === 0) return renderSimpleProductRow(product);
            return renderVariantProductGroup(product, combos);
          })}
        </div>
      )}
    </>
  );
}
