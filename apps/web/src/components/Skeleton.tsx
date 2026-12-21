/** Placeholder shapes while a page loads, so the layout does not jump. */
export function Skeleton({ lines = 3, title = true }: { lines?: number; title?: boolean }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      {title && <div className="skeleton h-7 w-56" />}
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-14" style={{ width: `${100 - (i % 3) * 12}%` }} />
      ))}
    </div>
  );
}
