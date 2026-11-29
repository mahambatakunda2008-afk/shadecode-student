export function restoreExamSeconds(
  savedSeconds: number,
  totalSeconds: number,
  startedAt: number,
  now = Date.now(),
): number {
  const total = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const saved = Number.isFinite(savedSeconds) ? Math.max(0, Math.min(total, Math.floor(savedSeconds))) : 0;
  if (total <= 0 || !Number.isFinite(startedAt) || startedAt <= 0 || !Number.isFinite(now)) return saved;
  const deadline = startedAt + total * 1000;
  if (!Number.isFinite(deadline)) return saved;
  const remainingAtDeadline = Math.max(0, Math.ceil((deadline - now) / 1000));
  return Math.min(saved, remainingAtDeadline);
}
