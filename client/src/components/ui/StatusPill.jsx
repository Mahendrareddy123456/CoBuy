export function StatusPill({ tone = 'neutral', children }) {
  const styles = {
    success: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    warning: 'bg-amber-50 text-amber-700 ring-amber-200',
    info: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
    neutral: 'bg-slate-100 text-slate-600 ring-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        styles[tone] ?? styles.neutral
      }`}
    >
      {children}
    </span>
  );
}
