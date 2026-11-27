'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

const REFRESH_EVERY_MS = 4_000

/** Re-reads the Radar while an ingest runs, so finished sources and new updates appear without a reload. */
export function AutoRefresh() {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), REFRESH_EVERY_MS)
    return () => clearInterval(timer)
  }, [router])
  return null
}
