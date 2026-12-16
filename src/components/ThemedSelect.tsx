import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';
import { GradientTheme } from '../types';

export interface ThemedSelectOption<T extends string | number> {
  value: T;
  label: string;
}

interface ThemedSelectProps<T extends string | number> {
  id?: string;
  ariaLabel?: string;
  value: T;
  options: ThemedSelectOption<T>[];
  onChange: (value: T) => void;
  theme: GradientTheme;
  className?: string;
  align?: 'left' | 'right';
}

export function ThemedSelect<T extends string | number>({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  theme,
  className = '',
  align = 'left',
}: ThemedSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="dk-tactile w-full h-11 px-3.5 rounded-xl border bg-[var(--dk-bg-alt)] hover:bg-[var(--dk-surface-hover)] text-sm font-medium text-[var(--dk-text)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
        style={
          open
            ? {
                borderColor: theme.from,
                boxShadow: `0 0 0 2px ${theme.from}28`,
              }
            : { borderColor: 'var(--dk-border)' }
        }
      >
        <span className="truncate flex items-center gap-2 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: theme.gradient }}
            aria-hidden="true"
          />
          <span className="truncate">{selectedOption?.label ?? ''}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[var(--dk-text-subtle)] transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          style={open ? { color: theme.from } : undefined}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="listbox"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={`absolute z-50 mt-1.5 min-w-full w-max max-w-[260px] dk-surface border border-[var(--dk-border)] rounded-2xl shadow-xl p-1.5 max-h-64 overflow-y-auto ${
              align === 'right' ? 'right-0' : 'left-0'
            }`}
          >
            {options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-left text-xs sm:text-sm font-medium flex items-center justify-between gap-2.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'text-white font-semibold shadow-sm'
                      : 'text-[var(--dk-text)] hover:bg-[var(--dk-surface-hover)]'
                  }`}
                  style={isSelected ? { background: theme.gradient } : undefined}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-white" />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
