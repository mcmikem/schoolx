export default function KpiCard({ label, value, hint }: { label: string; value: string; hint?: string | null }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--sh1)]">
      <p className="text-xs font-medium text-[var(--t3)]">{label}</p>
      <p className="mt-1 break-words text-2xl font-bold tabular-nums text-[var(--t1)]">{value}</p>
      {hint && <p className="mt-1 text-xs text-[var(--t3)]">{hint}</p>}
    </div>
  );
}
