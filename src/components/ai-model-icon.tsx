import { Icons } from '@/components/icons';
import { resolveAIModel } from '@/lib/ai-models/registry';
import type { CSSProperties } from 'react';
/** Local licensed assets only. GEO uses variant=theme; brand preserves the source artwork. */
export function AIModelIcon({
  model,
  variant = 'theme',
  size = 24,
  className,
  label
}: {
  model: string;
  variant?: 'theme' | 'brand';
  size?: number;
  className?: string;
  label?: string;
}) {
  const definition = resolveAIModel(model);
  if (!definition)
    return (
      <span
        role={label ? 'img' : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <Icons.sparkles size={size} className={className} />
      </span>
    );
  const hasColor = variant === 'brand' && definition.color;
  const path = `/model-icons/${definition.icon}${hasColor ? '-color' : ''}.svg`;
  const style: CSSProperties = {
    display: 'inline-block',
    flexShrink: 0,
    width: size,
    height: size,
    ...(hasColor
      ? { background: `url(${path}) center / contain no-repeat` }
      : {
          backgroundColor: 'currentColor',
          maskImage: `url(${path})`,
          maskSize: 'contain',
          maskRepeat: 'no-repeat',
          maskPosition: 'center'
        })
  };
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={style}
    />
  );
}
