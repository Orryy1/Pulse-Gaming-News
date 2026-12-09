interface FlairBadgeProps {
  flair: string;
  classification?: string;
}

const CLASS_CONFIG: Record<string, { bg: string; text: string; border: string; dot: string }> = {
  LEAK: {
    bg: 'bg-[#FF2D2D]/15',
    text: 'text-[#FF2D2D]',
    border: 'border-[#FF2D2D]/35',
    dot: 'bg-[#FF2D2D]',
  },
  BREAKING: {
    bg: 'bg-[#FF2D2D]/15',
    text: 'text-[#FF2D2D]',
    border: 'border-[#FF2D2D]/35',
    dot: 'bg-[#FF2D2D]',
  },
  RUMOUR: {
    bg: 'bg-[#FF6B1A]/15',
    text: 'text-[#FF6B1A]',
    border: 'border-[#FF6B1A]/35',
    dot: 'bg-[#FF6B1A]',
  },
  RUMOR: {
    bg: 'bg-[#FF6B1A]/15',
    text: 'text-[#FF6B1A]',
    border: 'border-[#FF6B1A]/35',
    dot: 'bg-[#FF6B1A]',
  },
  CONFIRMED: {
    bg: 'bg-[#22C55E]/15',
    text: 'text-[#22C55E]',
    border: 'border-[#22C55E]/35',
    dot: 'bg-[#22C55E]',
  },
  NEWS: {
    bg: 'bg-[#6B7280]/15',
    text: 'text-[#9CA3AF]',
    border: 'border-[#6B7280]/35',
    dot: 'bg-[#6B7280]',
  },
};

function getLabel(classification?: string, flair?: string): string {
  if (classification) {
    const c = classification.replace(/[\[\]]/g, '').toUpperCase();
    if (c === 'RUMOR') return 'RUMOUR';
    if (CLASS_CONFIG[c]) return c;
  }
  const f = (flair || '').toLowerCase();
  if (f.includes('verified') || f.includes('confirmed')) return 'CONFIRMED';
  if (f.includes('rumour') || f.includes('rumor')) return 'RUMOUR';
  if (f.includes('highly likely') || f.includes('leak')) return 'LEAK';
  if (f.includes('breaking')) return 'BREAKING';
  return 'RUMOUR';
}

export default function FlairBadge({ flair, classification }: FlairBadgeProps) {
  const label = getLabel(classification, flair);
  const config = CLASS_CONFIG[label] ?? CLASS_CONFIG['RUMOUR'];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em] ${config.bg} ${config.text} ${config.border}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />
      {label}
    </span>
  );
}
