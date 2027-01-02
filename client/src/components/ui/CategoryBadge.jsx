import { Glasses, Shirt, Film, Tag } from 'lucide-react';
import { CATEGORY_SLUGS } from '@cobuy/shared';

const CATEGORY_MAP = {
  [CATEGORY_SLUGS.EYEWEAR]: {
    label: 'Eyewear',
    Icon: Glasses,
    className: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  },
  [CATEGORY_SLUGS.FASHION]: {
    label: 'Fashion',
    Icon: Shirt,
    className: 'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200',
  },
  [CATEGORY_SLUGS.MOVIES]: {
    label: 'Movies',
    Icon: Film,
    className: 'bg-sky-50 text-sky-700 ring-sky-200',
  },
  [CATEGORY_SLUGS.OTHERS]: {
    label: 'Others',
    Icon: Tag,
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  },
};

export function CategoryBadge({ slug, labelOverride }) {
  const config = CATEGORY_MAP[slug] || {
    label: labelOverride || slug || 'Category',
    Icon: Tag,
    className: 'bg-slate-100 text-slate-700 ring-slate-200',
  };
  const { Icon } = config;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${config.className}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {labelOverride || config.label}
    </span>
  );
}
