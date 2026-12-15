'use client'

import { createContext, useContext } from 'react'

export type Tab = 'home' | 'reception' | 'events' | 'money' | 'more'

export interface CallOpts {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
}

export interface AdminCtx {
  call: <T>(path: string, opts?: CallOpts) => Promise<T>
  toast: (text: string, kind?: 'ok' | 'error') => void
  goTab: (tab: Tab) => void
  goReception: (eventId: number) => void
}

export const AdminContext = createContext<AdminCtx | null>(null)

export function useAdmin(): AdminCtx {
  const c = useContext(AdminContext)
  if (!c) throw new Error('AdminContext missing')
  return c
}

export function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'エラーが発生しました。'
}
