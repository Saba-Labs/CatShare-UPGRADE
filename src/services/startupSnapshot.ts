// Only automatic startup readers share this snapshot. Never persist profile data here.
type Result = { success: boolean; error?: string; data?: unknown };
let entry: { uid: string; task: Promise<Result> } | undefined;

export function resetStartupSnapshot() {
  entry = undefined;
}

export async function startupSnapshot(uid: string, read: (signal: AbortSignal) => Promise<Result>, timeout: number) {
  if (!entry || entry.uid !== uid) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const task = Promise.resolve().then(() => read(controller.signal)).finally(() => {
      clearTimeout(timer);
      // Cover sequential hydration and metadata reads, including failure bursts.
      setTimeout(() => {
        if (entry?.task === task) resetStartupSnapshot();
      }, 8000);
    });
    entry = { uid, task };
  }
  const pending = entry;
  const result = await pending.task;
  if (entry !== pending) return { success: false, error: 'Snapshot superseded' };
  // Hydration mutates nested product objects. Give each consumer its own copy.
  return typeof structuredClone === 'function' ? structuredClone(result) : JSON.parse(JSON.stringify(result));
}
