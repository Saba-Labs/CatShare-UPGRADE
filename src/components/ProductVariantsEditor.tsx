import LibraryPicker from "../variants/LibraryPicker";
import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MAX_VARIANT_GROUPS,
  MAX_VARIANT_OPTIONS_PER_GROUP,
  type ProductVariantGroup,
  createEmptyVariantGroup,
} from "../utils/productVariants";
import "./ProductVariantsEditor.css";

type Props = {
  groups: ProductVariantGroup[];
  onChange: (groups: ProductVariantGroup[]) => void;
  /** classic = light gray panels; glass = frosted cards */
  theme?: "classic" | "glass";
};

export default function ProductVariantsEditor({
  groups,
  onChange,
  theme = "classic",
}: Props) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState<{ groupIndex: number; optionIndex: number } | { groupIndex: number } | null>(null);
  const rootClass =
    theme === "glass" ? "pve pve--glass" : "pve pve--classic";

  const updateGroup = (index: number, patch: Partial<ProductVariantGroup>) => {
    const next = groups.map((g, i) => (i === index ? { ...g, ...patch } : g));
    onChange(next);
  };

  const updateOption = (groupIndex: number, optionIndex: number, value: string) => {
    const g = groups[groupIndex];
    if (!g) return;
    const options = [...g.options];
    options[optionIndex] = value;
    updateGroup(groupIndex, { options });
  };

  const addOption = (groupIndex: number) => {
    const g = groups[groupIndex];
    if (!g || g.options.length >= MAX_VARIANT_OPTIONS_PER_GROUP) return;
    updateGroup(groupIndex, { options: [...g.options, ""] });
  };

  const removeOption = (groupIndex: number, optionIndex: number) => {
    setConfirmDelete({ groupIndex, optionIndex });
  };

  const confirmRemoveOption = () => {
    if (!confirmDelete || !('optionIndex' in confirmDelete)) return;
    const { groupIndex, optionIndex } = confirmDelete;
    const g = groups[groupIndex];
    if (!g) return;
    const options = g.options.filter((_, i) => i !== optionIndex);
    if (!options.length && g.libraryId) {
      onChange(groups.filter((_,i)=>i!==groupIndex)); setCurrentIndex(0);
    } else updateGroup(groupIndex, { options: options.length > 0 ? options : [""], libraryValues:g.libraryValues?.filter(l=>options.includes(l.value)) });
    setConfirmDelete(null);
  };

  const removeGroup = (index: number) => {
    setConfirmDelete({ groupIndex: index });
  };

  const confirmRemoveGroup = () => {
    if (!confirmDelete || ('optionIndex' in confirmDelete)) return;
    const groupIndex = confirmDelete.groupIndex;
    const filtered = groups.filter((_, i) => i !== groupIndex);
    onChange(filtered);
    if (currentIndex >= filtered.length && currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
    setConfirmDelete(null);
  };

  const addGroup = () => {
    if (groups.length >= MAX_VARIANT_GROUPS) return;
    onChange([...groups, createEmptyVariantGroup("")]);
    setCurrentIndex(groups.length);
  };

  const goToPrevious = () => {
    setCurrentIndex(Math.max(0, currentIndex - 1));
  };

  const goToNext = () => {
    setCurrentIndex(Math.min(groups.length - 1, currentIndex + 1));
  };

  const currentGroup = groups[currentIndex];
  const hasGroups = groups.length > 0;

  return (
    <div className={rootClass}>
      <LibraryPicker groups={groups} apply={next=>{onChange(next);setCurrentIndex(next.length-1)}}/>
      {hasGroups && (
        <div className="pve-tabs-wrapper">
          <div className="pve-tabs-scroll">
            {groups.map((group, idx) => (
              <motion.button
                key={group.id}
                type="button"
                className={`pve-tab ${idx === currentIndex ? 'pve-tab--active' : ''}`}
                onClick={() => setCurrentIndex(idx)}
                whileTap={{ scale: 0.95 }}
              >
                <span className="pve-tab-badge">{group.options.length}</span>
                <span className="pve-tab-label">{group.name || `Group ${idx + 1}`}</span>
              </motion.button>
            ))}
          </div>
          <motion.button
            type="button"
            className="pve-tab-add"
            onClick={addGroup}
            disabled={groups.length >= MAX_VARIANT_GROUPS}
            aria-label="Add variant group"
            whileTap={groups.length < MAX_VARIANT_GROUPS ? { scale: 0.9 } : {}}
          >
            <svg className="pve-tab-add-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
            </svg>
          </motion.button>
        </div>
      )}

      {!hasGroups && (
        <motion.button
          type="button"
          className="pve-add-group-empty"
          onClick={addGroup}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
        >
          <svg className="w-8 h-8 mx-auto mb-2 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
          </svg>
          Add product-specific group
        </motion.button>
      )}

      {hasGroups && (
        <motion.div
          className="pve-partition-view"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={currentGroup.id}
              className="pve-group-card"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
            >
              <div className="pve-group-head">
                <div className="pve-group-head-input-wrapper">
                  <div className="pve-group-head-left">
                    <label className="pve-label">Group name</label>
                    <input
                      type="text"
                      className="pve-input pve-input--group-name"
                      placeholder="e.g. Size or Colour"
                      readOnly={!!currentGroup.libraryId}
                      value={currentGroup.name}
                      onChange={(e) => updateGroup(currentIndex, { name: e.target.value })}
                      maxLength={48}
                    />
                  </div>
                  <motion.button
                    type="button"
                    className="pve-remove-group"
                    onClick={() => removeGroup(currentIndex)}
                    aria-label="Remove variant group"
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                  >
                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </motion.button>
                </div>
              </div>

              <label className="pve-label pve-label--options">Options ({currentGroup.options.length})</label>
              <div className="pve-options">
                <AnimatePresence>
                  {currentGroup.options.map((opt, oi) => (
                    <motion.div
                      key={`${currentGroup.id}-opt-${oi}`}
                      className="pve-option-row"
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -10 }}
                      transition={{ duration: 0.15 }}
                    >
                      <div className="pve-option-input-wrapper">
                        <span className="pve-option-index">{oi + 1}</span>
                        <input
                          type="text"
                          className="pve-input pve-input--option"
                          placeholder={oi === 0 ? "e.g. Small" : "Another option"}
                          readOnly={!!currentGroup.libraryValues?.some(l=>l.value===opt)}
                          value={opt}
                          onChange={(e) => updateOption(currentIndex, oi, e.target.value)}
                          maxLength={64}
                        />
                      </div>
                      <motion.button
                        type="button"
                        className="pve-icon-btn"
                        onClick={() => removeOption(currentIndex, oi)}
                        disabled={currentGroup.options.length <= 1}
                        aria-label="Remove option"
                        whileHover={currentGroup.options.length > 1 ? { scale: 1.1 } : {}}
                        whileTap={currentGroup.options.length > 1 ? { scale: 0.9 } : {}}
                      >
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </motion.button>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              {currentGroup.libraryId && <p className="text-xs text-slate-500 py-2">Linked group · Use the library to add shared values. Remove an option here to deselect it for this product only.</p>}
              {currentGroup.libraryMode!=='shared' && currentGroup.options.length < MAX_VARIANT_OPTIONS_PER_GROUP && (
                <motion.button
                  type="button"
                  className="pve-add-option"
                  onClick={() => addOption(currentIndex)}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <svg className="pve-add-option-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                  Add option
                </motion.button>
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      )}

      {confirmDelete && (
        <div className="pve-modal-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="pve-modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="pve-modal-title">
              {'optionIndex' in confirmDelete ? 'Delete Option' : 'Delete Group'}
            </h3>
            <p className="pve-modal-text">
              {('optionIndex' in confirmDelete ? 'Are you sure you want to delete this option? This action cannot be undone.' : 'Are you sure you want to delete this variant group? This action cannot be undone.')}
            </p>
            <div className="pve-modal-buttons">
              <button
                type="button"
                className="pve-modal-btn pve-modal-btn--cancel"
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="pve-modal-btn pve-modal-btn--delete"
                onClick={() => {
                  if ('optionIndex' in confirmDelete) {
                    confirmRemoveOption();
                  } else {
                    confirmRemoveGroup();
                  }
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
