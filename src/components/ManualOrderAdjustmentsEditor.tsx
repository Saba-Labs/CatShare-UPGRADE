import { useState } from 'react';
import {
  createManualAdjustment,
  parseManualAdjustmentAmount,
  type ManualOrderAdjustment,
  type ManualOrderAdjustmentAmountKind,
} from '../utils/manualOrderAdjustments';
import './manual-order-adjustments.css';

type Props = {
  adjustments: ManualOrderAdjustment[];
  onChange: (next: ManualOrderAdjustment[]) => void;
  roundOff?: ManualOrderAdjustment | null;
  onRemoveRoundOff?: () => void;
};

function updateAdjustment(
  rows: ManualOrderAdjustment[],
  id: string,
  patch: Partial<ManualOrderAdjustment>
): ManualOrderAdjustment[] {
  return rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
}

export default function ManualOrderAdjustmentsEditor({
  adjustments,
  onChange,
  roundOff,
  onRemoveRoundOff,
}: Props) {
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const addAdjustment = (
    kind: 'discount' | 'charge',
    amountKind: ManualOrderAdjustmentAmountKind
  ) => {
    onChange([...adjustments, createManualAdjustment(kind, 0, amountKind)]);
  };

  return (
    <div className="moa-card">
      <div className="moa-toolbar">
        <span className="moa-title">Adjustments</span>
        <div className="moa-toolbar__actions">
          <select
            className="moa-add moa-add--discount"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                addAdjustment('discount', e.target.value as ManualOrderAdjustmentAmountKind);
                e.target.value = '';
              }
            }}
            aria-label="Add discount"
          >
            <option value="" disabled>+ Discount</option>
            <option value="flat">Fixed discount</option>
            <option value="percent">Percentage discount</option>
          </select>
          <select
            className="moa-add moa-add--charge"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) {
                addAdjustment('charge', e.target.value as ManualOrderAdjustmentAmountKind);
                e.target.value = '';
              }
            }}
            aria-label="Add charge"
          >
            <option value="" disabled>+ Charge</option>
            <option value="flat">Fixed charge</option>
            <option value="percent">Percentage charge</option>
          </select>
        </div>
      </div>

      {adjustments.length > 0 || roundOff ? (
        <div className="moa-list">
          {adjustments.map((row) => {
            const isCharge = row.kind === 'charge';

            return (
              <div
                key={row.id}
                className={`moa-row${isCharge ? ' moa-row--charge' : ' moa-row--discount'}`}
              >
                <input
                  type="text"
                  className="moa-input"
                  value={row.label}
                  onChange={(e) => onChange(updateAdjustment(adjustments, row.id, { label: e.target.value }))}
                  placeholder={isCharge ? 'Charge label' : 'Discount label'}
                  aria-label={isCharge ? 'Charge label' : 'Discount label'}
                />

                <div className="moa-amount-wrap">
                  <span className="moa-amount-sign" aria-hidden>
                    {isCharge ? '+' : '−'}
                  </span>
                  <span className="moa-amount-prefix" aria-hidden>
                    {row.amountKind === 'percent' ? '%' : '₹'}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="moa-amount-input"
                    value={amountDrafts[row.id] ?? (row.amount > 0 ? String(row.amount) : '')}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (/^\d*\.?\d*$/.test(raw)) {
                        setAmountDrafts((prev) => ({ ...prev, [row.id]: raw }));
                      }
                      onChange(
                        updateAdjustment(adjustments, row.id, {
                          amount: parseManualAdjustmentAmount(raw),
                        })
                      );
                    }}
                    placeholder="0"
                    aria-label={row.amountKind === 'percent' ? 'Adjustment percentage' : 'Adjustment amount'}
                  />
                </div>

                <button
                  type="button"
                  className="moa-remove"
                  onClick={() => onChange(adjustments.filter((item) => item.id !== row.id))}
                  aria-label="Remove adjustment"
                >
                  ×
                </button>
              </div>
            );
          })}
          {roundOff ? (
            <div
              className={`moa-row${roundOff.amountSign === -1 ? ' moa-row--discount' : ' moa-row--charge'}`}
            >
              <input type="text" className="moa-input" value="Round off" readOnly aria-label="Round off label" />

              <div className="moa-amount-wrap">
                <span className="moa-amount-sign" aria-hidden>
                  {roundOff.amountSign === -1 ? '−' : '+'}
                </span>
                <span className="moa-amount-prefix" aria-hidden>₹</span>
                <input
                  type="text"
                  className="moa-amount-input"
                  value={String(roundOff.amount)}
                  readOnly
                  aria-label="Round off amount"
                />
              </div>

              <button
                type="button"
                className="moa-remove"
                onClick={onRemoveRoundOff}
                aria-label="Remove round off"
              >
                ×
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
