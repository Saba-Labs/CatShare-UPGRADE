/**
 * Offline Status Indicator Component
 * Shows when the app is offline and displays sync queue status
 */

import React, { useState, useEffect } from 'react';
import { FiAlertCircle, FiCheck, FiChevronDown, FiRefreshCw } from 'react-icons/fi';
import { syncQueue, type SyncQueueItem } from '../services/syncQueue';

interface QueueStats {
  total: number;
  pending: number;
  syncing: number;
  succeeded: number;
  failed: number;
}

export const OfflineStatusIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [queueStats, setQueueStats] = useState<QueueStats>({
    total: 0,
    pending: 0,
    syncing: 0,
    succeeded: 0,
    failed: 0,
  });
  const [showDetails, setShowDetails] = useState(false);
  const [failedItems, setFailedItems] = useState<SyncQueueItem[]>([]);

  useEffect(() => {
    // Listen for online/offline status changes
    const handleOnlineStatus = (event: any) => {
      setIsOnline(event.detail.isOnline);
    };

    // Listen for queue changes
    const handleQueueChange = (event: any) => {
      setQueueStats(event.detail.stats);
      setFailedItems(event.detail.queue.filter((item: SyncQueueItem) => item.status === 'failed'));
    };

    window.addEventListener('sync-online-status', handleOnlineStatus);
    window.addEventListener('sync-queue-change', handleQueueChange);

    // Update initial queue stats
    setQueueStats(syncQueue.getQueueStats());
    setFailedItems(syncQueue.getQueue().filter((item) => item.status === 'failed'));

    return () => {
      window.removeEventListener('sync-online-status', handleOnlineStatus);
      window.removeEventListener('sync-queue-change', handleQueueChange);
    };
  }, []);

  if (isOnline && queueStats.total === 0) {
    return null; // Don't show if online and no queue
  }

  const statusLabel = queueStats.failed > 0
    ? `${queueStats.failed} failed to sync`
    : queueStats.syncing > 0
      ? `${queueStats.syncing} syncing`
      : queueStats.pending > 0
        ? `${queueStats.pending} waiting to sync`
        : `${queueStats.succeeded} synced`;
  const StatusIcon = queueStats.failed > 0
    ? FiAlertCircle
    : queueStats.pending > 0 || queueStats.syncing > 0
      ? FiRefreshCw
      : FiCheck;
  const statusTone = queueStats.failed > 0
    ? 'bg-amber-100 text-amber-800 ring-amber-200'
    : queueStats.pending > 0 || queueStats.syncing > 0
      ? 'bg-blue-100 text-blue-800 ring-blue-200'
      : 'bg-emerald-100 text-emerald-800 ring-emerald-200';
  const statusPanelTone = queueStats.failed > 0
    ? 'border-amber-200 bg-amber-50'
    : queueStats.pending > 0 || queueStats.syncing > 0
      ? 'border-blue-200 bg-blue-50'
      : 'border-emerald-200 bg-emerald-50';
  const statusDetailsTone = queueStats.failed > 0
    ? 'border-amber-200/80 bg-amber-100/50'
    : queueStats.pending > 0 || queueStats.syncing > 0
      ? 'border-blue-200/80 bg-blue-100/50'
      : 'border-emerald-200/80 bg-emerald-100/50';
  const statusHoverTone = queueStats.failed > 0
    ? 'hover:bg-amber-100/70'
    : queueStats.pending > 0 || queueStats.syncing > 0
      ? 'hover:bg-blue-100/70'
      : 'hover:bg-emerald-100/70';

  return (
    <>
      {/* Offline Banner */}
      {!isOnline && (
        <div
          className="offline-status-banner fixed top-0 left-0 right-0 z-[80] flex h-10 items-center justify-center gap-2 border-b border-red-950/40 bg-red-900 px-3 text-center font-semibold text-red-50 antialiased"
          style={{
            fontSize: 14,
            lineHeight: 1.25,
            fontFamily:
              'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"',
          }}
          role="status"
          aria-live="polite"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-red-300/90 animate-pulse" aria-hidden />
          <span className="truncate" title="Syncs when connection returns">
            Offline · syncs when online
          </span>
        </div>
      )}

      {/* Sync Queue Status */}
      {queueStats.total > 0 && (
        <section className={`fixed bottom-20 right-4 z-40 w-64 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border text-slate-800 shadow-lg shadow-slate-900/10 ${statusPanelTone}`}>
          <button
            type="button"
            className={`flex w-full items-center gap-2.5 p-2.5 text-left transition ${statusHoverTone} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500`}
            aria-expanded={showDetails}
            onClick={() => setShowDetails((expanded) => !expanded)}
          >
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${statusTone}`}>
              <StatusIcon size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{statusLabel}</span>
              <span className="mt-0.5 block text-[11px] text-slate-500">
                {isOnline ? 'Sync queue status' : 'Sync resumes when online'}
              </span>
            </span>
            <FiChevronDown
              className={`shrink-0 text-slate-400 transition-transform ${showDetails ? 'rotate-180' : ''}`}
              size={16}
              aria-hidden="true"
            />
          </button>

          {showDetails && (
            <div className={`border-t p-2.5 ${statusDetailsTone}`}>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  ['Pending', queueStats.pending],
                  ['Syncing', queueStats.syncing],
                  ['Succeeded', queueStats.succeeded],
                  ['Failed', queueStats.failed],
                ].map(([label, count]) => (
                  <div key={label} className="rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5">
                    <div className="text-[10px] font-medium text-slate-500">{label}</div>
                    <div className="text-[13px] font-semibold tabular-nums text-slate-800">{count}</div>
                  </div>
                ))}
              </div>
              {failedItems.slice(-3).map((item) => (
                <div key={item.id} className="mt-1.5 break-words rounded-lg bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-800">
                  <span className="font-semibold">{item.type}:</span> {item.error || 'Unknown sync error'}
                </div>
              ))}
              <button
                type="button"
                onClick={() => syncQueue.retryFailedItems()}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <FiRefreshCw size={12} aria-hidden="true" />
                Retry Now
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
};

export default OfflineStatusIndicator;
