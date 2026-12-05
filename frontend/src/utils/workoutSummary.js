// Pure helpers for the in-progress workout screen (set summaries, elapsed time).

const fmtWeight = (w) => `${Math.round(w * 10) / 10}`;

/**
 * One-line summary of logged sets: "4 × 145–165" (weight range), "3 × 50" (one weight),
 * "3 sets" when no weight was used, "" with no sets.
 */
export function formatSetSummary(repsPerSet = [], weightsPerSet = [], sets = repsPerSet?.length ?? 0) {
  const n = Math.max(0, sets || 0);
  if (n === 0) return '';
  const weights = Array.from({ length: n }, (_, i) => Number(weightsPerSet?.[i]) || 0);
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  if (max === 0) return `${n} ${n === 1 ? 'set' : 'sets'}`;
  return min === max ? `${n} × ${fmtWeight(max)}` : `${n} × ${fmtWeight(min)}–${fmtWeight(max)}`;
}

/** Elapsed ms → "4:05", "23:14", "1:02:09". Negative/invalid → "0:00". */
export function formatElapsed(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (x) => String(x).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Σ reps × weight over sets given as [{ reps, weight }]. */
export function setsVolume(sets = []) {
  return (sets || []).reduce((sum, s) => sum + (Number(s?.reps) || 0) * (Number(s?.weight) || 0), 0);
}
