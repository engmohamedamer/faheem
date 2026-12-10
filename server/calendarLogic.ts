// Pure scheduling logic: conflicts and free slots. Times are epoch milliseconds.

export interface Ev { id: string; title: string; start: number; end: number; allDay?: boolean; transparent?: boolean }
export interface Conflict { a: Ev; b: Ev; overlapStart: number; overlapEnd: number }

export function findConflicts(events: Ev[]): Conflict[] {
  const timed = events.filter(e => !e.allDay && !e.transparent).sort((x, y) => x.start - y.start);
  const out: Conflict[] = [];
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length && timed[j].start < timed[i].end; j++) {
      out.push({ a: timed[i], b: timed[j], overlapStart: timed[j].start, overlapEnd: Math.min(timed[i].end, timed[j].end) });
    }
  }
  return out;
}

export function mergeBusy(busy: { start: number; end: number }[]) {
  const s = [...busy].sort((a, b) => a.start - b.start);
  const out: { start: number; end: number }[] = [];
  for (const b of s) {
    const last = out[out.length - 1];
    if (last && b.start <= last.end) last.end = Math.max(last.end, b.end);
    else out.push({ ...b });
  }
  return out;
}

/**
 * Free windows of at least `durationMs` inside [from, to], avoiding busy blocks.
 * Returns whole windows; callers propose the window start (rounded) as a slot.
 */
export function freeWindows(busy: { start: number; end: number }[], from: number, to: number, durationMs: number) {
  const out: { start: number; end: number }[] = [];
  let cursor = from;
  for (const b of mergeBusy(busy)) {
    if (b.end <= cursor) continue;
    if (b.start >= to) break;
    if (b.start - cursor >= durationMs) out.push({ start: cursor, end: Math.min(b.start, to) });
    cursor = Math.max(cursor, b.end);
  }
  if (to - cursor >= durationMs) out.push({ start: cursor, end: to });
  return out;
}

/** Round up to the next quarter hour. */
export const ceilQuarter = (t: number) => Math.ceil(t / 900000) * 900000;
