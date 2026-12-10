import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { FiEdit2, FiPackage, FiPlus, FiTrash2, FiX } from 'react-icons/fi';
import WarehouseShell from './components/WarehouseShell';
import { useWarehouse } from './WarehouseContext';
import type { InventoryRoom } from '../../types/inventory';
import PopupLayer from '../../components/PopupLayer';
import { getCardAccent } from './warehouseUtils';

export default function WarehouseInventories() {
  const {
    loading,
    error,
    mainInventoryId,
    rooms,
    addRoom,
    renameRoom,
    deleteRoom,
    linkCatalogue,
    cataloguesForRoom,
    catalogues,
    products,
  } = useWarehouse();
  const [newRoomName, setNewRoomName] = useState('');
  const [saving, setSaving] = useState(false);
  const [editTarget, setEditTarget] = useState<InventoryRoom | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [pendingTransferId, setPendingTransferId] = useState<string | null>(null);
  const [deleteStep, setDeleteStep] = useState<null | 'warn' | 'confirm'>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const linkedCatalogues = useMemo(
    () => (editTarget ? cataloguesForRoom(editTarget.id) : []),
    [editTarget, cataloguesForRoom]
  );
  const roomNameById = useMemo(() => new Map(rooms.map((r) => [r.id, r.name])), [rooms]);
  const sortedRooms = useMemo(
    () =>
      [...rooms].sort(
        (a, b) => Number(b.id === mainInventoryId) - Number(a.id === mainInventoryId)
      ),
    [rooms, mainInventoryId]
  );
  const isDefaultInventory = editTarget?.id === mainInventoryId;

  useEffect(() => {
    if (!editTarget) return;
    const t = window.setTimeout(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }, 50);
    return () => window.clearTimeout(t);
  }, [editTarget]);

  useEffect(() => {
    if (!editTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editSaving) setEditTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editTarget, editSaving]);

  const handleAddRoom = async () => {
    if (!newRoomName.trim()) return;
    setSaving(true);
    await addRoom(newRoomName.trim());
    setNewRoomName('');
    setSaving(false);
  };

  const openEdit = (room: InventoryRoom, e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDeleteStep(null);
    setPendingTransferId(null);
    setEditTarget(room);
    setRenameDraft(room.name);
  };

  const closeEdit = () => {
    if (editSaving) return;
    setEditTarget(null);
    setDeleteStep(null);
    setPendingTransferId(null);
  };

  const handleRenameSave = async () => {
    if (!editTarget) return;
    const next = renameDraft.trim();
    if (!next) return;
    if (next !== editTarget.name) {
      setEditSaving(true);
      const ok = await renameRoom(editTarget, next);
      setEditSaving(false);
      if (!ok) return;
    }
    closeEdit();
  };

  const handleToggleCatalogue = async (catalogueId: string, link: boolean) => {
    if (!editTarget) return;
    setLinkingId(catalogueId);
    await linkCatalogue(catalogueId, link ? editTarget.id : '');
    setLinkingId(null);
    setPendingTransferId(null);
  };

  const handleDeleteClick = () => {
    if (!editTarget || isDefaultInventory) return;
    if (linkedCatalogues.length > 0) {
      setDeleteStep('warn');
      return;
    }
    setDeleteStep('confirm');
  };

  const handleDeleteConfirm = async () => {
    if (!editTarget || isDefaultInventory || linkedCatalogues.length > 0) return;
    setEditSaving(true);
    const ok = await deleteRoom(editTarget);
    setEditSaving(false);
    if (ok) closeEdit();
    else setDeleteStep(null);
  };

  if (loading) {
    return (
      <WarehouseShell title="Warehouse" backTo="dashboard">
        <div className="wh-spinner" />
      </WarehouseShell>
    );
  }

  return (
    <WarehouseShell title="Warehouse" backTo="dashboard">
      {error ? <div className="wh-error">{error}</div> : null}

      <div className="wh-page-head">
        <p className="wh-page-lead">
          Each card is a separate stock space. Open one to add or update quantities.
        </p>
        <span className="wh-page-count">
          {rooms.length} {rooms.length === 1 ? 'space' : 'spaces'}
        </span>
      </div>

      <div className="wh-stats">
        <div className="wh-stat">
          <span className="wh-stat__label">Spaces</span>
          <strong className="wh-stat__value">{rooms.length}</strong>
        </div>
        <div className="wh-stat">
          <span className="wh-stat__label">Linked catalogues</span>
          <strong className="wh-stat__value">{catalogues.filter((c) => c.inventoryId).length}</strong>
        </div>
        <div className="wh-stat">
          <span className="wh-stat__label">Products</span>
          <strong className="wh-stat__value">{products.length}</strong>
        </div>
      </div>

      <div className="wh-inventory-layout">
        <section className="wh-space-list" aria-label="Spaces">
          {sortedRooms.map((room, index) => {
            const accent = getCardAccent(room.id, index);
            const linked = cataloguesForRoom(room.id);
            const linkedLabels = linked.map((c) => c.label).join(', ');
            const isDefault = room.id === mainInventoryId;
            return (
              <div
                key={room.id}
                className="wh-space-card"
                style={
                  {
                    '--space-bg': accent.bg,
                    '--space-border': accent.border,
                    '--space-icon': accent.icon,
                    '--space-stripe': accent.stripe,
                  } as CSSProperties
                }
              >
                <div className="wh-space-card__stripe" aria-hidden />
                <div className="wh-space-card__body">
                  <span className="wh-space-card__icon" aria-hidden>
                    <FiPackage size={22} />
                  </span>
                  <div className="wh-space-card__text">
                    <span className="wh-space-card__name">{room.name}</span>
                    {isDefault ? <span className="wh-space-card__tag">Default</span> : null}
                  </div>
                  <span className="wh-space-card__meta" title={linkedLabels || undefined}>
                    {linked.length === 0 ? 'No catalogues linked' : linkedLabels}
                  </span>
                  <Link
                    to={`/warehouse/inventories/${room.id}`}
                    className="wh-space-card__btn wh-space-card__btn--primary wh-space-card__btn--full"
                  >
                    <FiPlus size={15} />
                    Adjust Stocks
                  </Link>
                </div>
                <div className="wh-space-card__tools">
                  <button
                    type="button"
                    className="wh-space-card__edit"
                    aria-label={`Edit ${room.name}`}
                    onClick={(e) => openEdit(room, e)}
                  >
                    <FiEdit2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        <div className="wh-space-card wh-space-card--add">
          <div className="wh-space-card__add-inner">
            <div className="wh-space-add-heading">
              <span className="wh-space-add-title">Add a new space</span>
              <span className="wh-space-add-hint">Track stock in another location.</span>
            </div>
            <input
              className="wh-input wh-space-add-input"
              aria-label="New space name"
              placeholder="e.g. Retail"
              value={newRoomName}
              onChange={(e) => setNewRoomName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newRoomName.trim()) void handleAddRoom();
              }}
            />
            <button
              type="button"
              className="wh-btn wh-space-add-btn"
              disabled={saving || !newRoomName.trim()}
              onClick={() => void handleAddRoom()}
            >
              <FiPlus size={18} />
              Add space
            </button>
          </div>
        </div>
      </div>

      {editTarget ? (
        <PopupLayer>
          <div className="wh-rename-overlay" role="presentation" onClick={closeEdit}>
            <div
              className="wh-rename-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="wh-edit-inventory-title"
              onClick={(e) => e.stopPropagation()}
            >
              <header className="wh-rename-header">
                <h2 id="wh-edit-inventory-title" className="wh-rename-title">
                  Edit inventory
                </h2>
                <button
                  type="button"
                  className="wh-rename-close"
                  aria-label="Close"
                  disabled={editSaving}
                  onClick={closeEdit}
                >
                  <FiX size={20} />
                </button>
              </header>

              <label className="wh-rename-label" htmlFor="wh-rename-input">
                Name
              </label>
              <input
                id="wh-rename-input"
                ref={renameInputRef}
                className="wh-input wh-rename-input"
                value={renameDraft}
                disabled={editSaving}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && renameDraft.trim()) void handleRenameSave();
                }}
              />

              <div className="wh-link-section">
                <span className="wh-rename-label">Linked catalogues</span>
                {catalogues.length === 0 ? (
                  <p className="wh-link-empty">No catalogues yet.</p>
                ) : (
                  <ul className="wh-link-list">
                    {catalogues.map((cat) => {
                      const isHere = cat.inventoryId === editTarget.id;
                      const elsewhere =
                        cat.inventoryId && !isHere
                          ? (roomNameById.get(cat.inventoryId) ?? 'another space')
                          : null;
                      const isPending = pendingTransferId === cat.id;
                      return (
                        <li key={cat.id} className={isPending ? 'is-pending' : undefined}>
                          <label className="wh-link-row">
                            <input
                              type="checkbox"
                              checked={isHere}
                              disabled={editSaving || linkingId === cat.id}
                              onChange={() => {
                                if (elsewhere) {
                                  setPendingTransferId(isPending ? null : cat.id);
                                  return;
                                }
                                void handleToggleCatalogue(cat.id, !isHere);
                              }}
                            />
                            <span className="wh-link-row__name">{cat.label}</span>
                            {isHere ? (
                              <span className="wh-link-badge wh-link-badge--here">Linked here</span>
                            ) : elsewhere ? (
                              <span className="wh-link-badge wh-link-badge--other">In {elsewhere}</span>
                            ) : (
                              <span className="wh-link-badge">Not linked</span>
                            )}
                          </label>
                          {isPending && elsewhere ? (
                            <div className="wh-link-transfer" role="alert">
                              <p className="wh-link-transfer__text">
                                <strong>{cat.label}</strong> is linked to <strong>{elsewhere}</strong>.
                                Transferring it to <strong>{editTarget.name}</strong> will remove it
                                from {elsewhere}.
                              </p>
                              <div className="wh-link-transfer__actions">
                                <button
                                  type="button"
                                  className="wh-btn secondary"
                                  onClick={() => setPendingTransferId(null)}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  className="wh-btn wh-link-transfer__confirm"
                                  disabled={editSaving || linkingId === cat.id}
                                  onClick={() => void handleToggleCatalogue(cat.id, true)}
                                >
                                  Transfer to {editTarget.name}
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {!isDefaultInventory ? (
                <div className="wh-edit-delete">
                  {deleteStep === 'warn' ? (
                    <p className="wh-edit-hint wh-edit-hint--warn">
                      Uncheck <strong>{linkedCatalogues.map((c) => c.label).join(', ')}</strong>{' '}
                      above before deleting.
                    </p>
                  ) : null}
                  {deleteStep === 'confirm' ? (
                    <p className="wh-edit-delete-confirm">
                      Delete <strong>{editTarget.name}</strong> and all stock in this space? This
                      cannot be undone.
                    </p>
                  ) : null}
                  {deleteStep === 'warn' ? (
                    <button
                      type="button"
                      className="wh-btn secondary wh-edit-delete-cancel"
                      disabled={editSaving}
                      onClick={() => setDeleteStep(null)}
                    >
                      OK
                    </button>
                  ) : deleteStep === 'confirm' ? (
                    <>
                      <button
                        type="button"
                        className="wh-btn wh-edit-delete-btn confirm"
                        disabled={editSaving}
                        onClick={() => void handleDeleteConfirm()}
                      >
                        <FiTrash2 size={16} />
                        {editSaving ? 'Deleting…' : 'Yes, delete inventory'}
                      </button>
                      <button
                        type="button"
                        className="wh-btn secondary wh-edit-delete-cancel"
                        disabled={editSaving}
                        onClick={() => setDeleteStep(null)}
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="wh-btn wh-edit-delete-btn"
                      disabled={editSaving}
                      onClick={handleDeleteClick}
                    >
                      <FiTrash2 size={16} />
                      Delete inventory
                    </button>
                  )}
                </div>
              ) : null}

              <div className="wh-rename-actions">
                <button
                  type="button"
                  className="wh-btn secondary wh-rename-cancel"
                  disabled={editSaving}
                  onClick={closeEdit}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="wh-btn wh-rename-save"
                  disabled={editSaving || !renameDraft.trim()}
                  onClick={() => void handleRenameSave()}
                >
                  {editSaving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        </PopupLayer>
      ) : null}
    </WarehouseShell>
  );
}
