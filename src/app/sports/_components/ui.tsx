'use client'

import { useEffect, useRef, useState, useCallback, type ReactNode } from 'react'

// ボトムシート（Esc/外側タップで閉じる）
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])
  return (
    <div className="sp-overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="sp-sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="sp-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="sp-x" onClick={onClose} aria-label="閉じる">×</button>
        </div>
        {children}
      </div>
    </div>
  )
}

export interface ToastState {
  text: string
  kind: 'ok' | 'error'
}

export function useToast() {
  const [toast, setToast] = useState<ToastState | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    setToast({ text, kind })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(null), kind === 'error' ? 5000 : 2600)
  }, [])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const node = toast ? (
    <div className={`sp-toast ${toast.kind}`} role="status" aria-live="polite">{toast.text}</div>
  ) : null
  return { show, node }
}

export function Stepper({
  value, min, max, onChange, small = false, label,
}: { value: number; min: number; max: number; onChange: (n: number) => void; small?: boolean; label: string }) {
  return (
    <div className={`sp-stepper${small ? ' sm' : ''}`} role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`${label}を減らす`}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`${label}を増やす`}>＋</button>
    </div>
  )
}

export function Alert({ kind, children }: { kind: 'error' | 'ok' | 'info'; children: ReactNode }) {
  return <div className={`sp-alert ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}
