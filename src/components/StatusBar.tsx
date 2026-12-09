interface StatusBarProps {
  totalStories: number;
  approvedCount: number;
}

export default function StatusBar({ totalStories, approvedCount }: StatusBarProps) {
  const pendingCount = totalStories - approvedCount;
  const today = new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-2 rounded-xl border border-[#24242A] bg-[#141418]/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6B7280]">{today}</p>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-2 rounded border border-[#FF6B1A]/30 bg-[#FF6B1A]/12 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#FF6B1A]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF6B1A] shadow-[0_0_6px_#FF6B1A]" />
            {pendingCount} {pendingCount === 1 ? 'story' : 'stories'} pending
          </span>
          {approvedCount > 0 && (
            <span className="rounded border border-[#22C55E]/30 bg-[#22C55E]/12 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#22C55E]">
              {approvedCount} approved
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
