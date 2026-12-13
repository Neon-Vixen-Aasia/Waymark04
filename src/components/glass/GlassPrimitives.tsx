import React from 'react';

/**
 * Full-viewport animated gradient mesh + slowly drifting blurred orbs
 * sitting behind the entire Glass UI workspace.
 */
export const GlassBackdrop: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none fixed inset-0 -z-10 overflow-hidden transition-colors duration-300"
    style={{
      backgroundColor: 'var(--mesh-base)',
      backgroundImage: 'var(--mesh-gradient)',
    }}
  >
    {/* Orb 1 — Indigo / Sky */}
    <div className="animate-orb-1 absolute -top-28 -left-24 w-[460px] h-[460px] rounded-full bg-sky-300/45 dark:bg-indigo-600/30 blur-[110px]" />
    {/* Orb 2 — Lavender / Teal */}
    <div className="animate-orb-2 absolute top-1/4 -right-24 w-[440px] h-[440px] rounded-full bg-violet-300/40 dark:bg-teal-500/25 blur-[110px]" />
    {/* Orb 3 — Peach / Rose */}
    <div className="animate-orb-3 absolute -bottom-28 left-1/3 w-[480px] h-[480px] rounded-full bg-orange-200/50 dark:bg-rose-600/25 blur-[120px]" />
  </div>
);

interface GlassCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article';
  elevated?: boolean;
}

/**
 * Primary rounded-2xl glass container with 1px translucent border,
 * soft ambient shadow, backdrop blur, and subtle top-edge light highlight.
 */
export const GlassCard: React.FC<GlassCardProps> = ({
  as: Tag = 'section',
  elevated = false,
  className = '',
  children,
  ...rest
}) => (
  <Tag
    className={`${
      elevated ? 'glass-modal' : 'glass-surface'
    } rounded-2xl transition-all duration-200 ease-out ${className}`}
    {...rest}
  >
    {children}
  </Tag>
);

interface GlassPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  subtle?: boolean;
}

/**
 * Nested or secondary glass container (e.g., itinerary time-slot rows, chips, sidebars).
 */
export const GlassPanel: React.FC<GlassPanelProps> = ({
  subtle = true,
  className = '',
  children,
  ...rest
}) => (
  <div
    className={`${
      subtle ? 'glass-surface-subtle' : 'glass-surface'
    } rounded-xl transition-all duration-200 ease-out ${className}`}
    {...rest}
  >
    {children}
  </div>
);

type GlassButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface GlassButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: 'sm' | 'md';
}

/**
 * Consistent rounded-xl glass button with luminous cyan accent variant,
 * hover glow, and accessible keyboard focus ring.
 */
export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  const sizeClasses =
    size === 'sm' ? 'px-3 py-1.5 text-xs gap-1.5' : 'px-4 py-2 text-xs gap-2';

  const variantClasses: Record<GlassButtonVariant, string> = {
    primary:
      'text-white font-semibold bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 border border-white/30 shadow-[0_6px_24px_rgba(6,182,212,0.3)] hover:shadow-[0_0_24px_rgba(34,211,238,0.48)] disabled:opacity-45 disabled:shadow-none',
    secondary:
      'font-medium text-slate-800 dark:text-slate-100 bg-white/35 dark:bg-white/10 hover:bg-white/55 dark:hover:bg-white/18 border border-white/40 dark:border-white/20 backdrop-blur-md hover:shadow-[0_0_18px_rgba(34,211,238,0.22)] disabled:opacity-45',
    ghost:
      'font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/30 dark:hover:bg-white/10 border border-transparent',
    danger:
      'font-medium text-rose-800 dark:text-rose-200 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30',
  };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center rounded-xl transition-all duration-200 ease-out whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-1 focus-visible:ring-offset-transparent ${sizeClasses} ${variantClasses[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

export const GlassInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className = '', ...props }, ref) => (
  <input
    ref={ref}
    className={`glass-input w-full px-3 py-2 text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 rounded-xl ${className}`}
    {...props}
  />
));
GlassInput.displayName = 'GlassInput';

export const GlassSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className = '', children, ...props }, ref) => (
  <select
    ref={ref}
    className={`glass-input w-full px-3 py-2 text-xs text-slate-900 dark:text-slate-50 rounded-xl [&>option]:bg-white [&>option]:text-slate-900 dark:[&>option]:bg-slate-900 dark:[&>option]:text-slate-100 ${className}`}
    {...props}
  >
    {children}
  </select>
));
GlassSelect.displayName = 'GlassSelect';
