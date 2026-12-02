import { apiFetch } from '@/api'
import camelcaseKeys from 'camelcase-keys'

export const tradingRanges = ['1d', '5d', '1mo', '6mo', 'ytd', '1y', '5y', 'max'] as const

export type TimeRange = (typeof tradingRanges)[number]

export type Point = { t: number, v: number }

export interface StockSnapshot {
  ticker: string
  currency: string
  price: number
  change: number
  changePct: number
  prevClose: number
  afterHoursPrice?: number
  afterHoursChange?: number
  afterHoursChangePct?: number
  asOf: string
}

export interface TradingData {
  points: Point[]
  snapshot: StockSnapshot
}

/** Shape from backend (snake_case) */
type BackendSnapshot = {
  ticker: string
  currency: string
  price: number
  change: number
  change_pct: number
  prev_close: number
  after_hours_price?: number
  after_hours_change?: number
  after_hours_change_pct?: number
  as_of: string
}
type BackendData = {
  trading_data: {
    points: Point[]
    snapshot: BackendSnapshot
  }
}

/** Public fetcher used by the hook */
export async function getTrading(
  symbol: string,
  range: TimeRange
): Promise<TradingData> {
  if (import.meta.env.VITE_DIM0_JAZZ_CANVAS === '1') {
    const params = new URLSearchParams({ symbol, range })
    const response = await fetch(`/patchboard-private/api/finance/trading?${params}`, {
      credentials: 'include',
      cache: 'no-store'
    })
    if (!response.ok) {
      let message = 'Trading data unavailable'
      try {
        const body: unknown = await response.json()
        if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') message = body.error
      } catch {
        // Keep the generic safe message when route errors are not JSON.
      }
      throw new Error(message)
    }
    const body = await response.json() as BackendData
    if (!Array.isArray(body?.trading_data?.points) || !body.trading_data.snapshot) throw new Error('Trading data unavailable')
    const data = camelcaseKeys(body.trading_data, { deep: true }) as {
      points: Point[]
      snapshot: StockSnapshot
    }
    return { points: data.points ?? [], snapshot: data.snapshot }
  }

  const res = await apiFetch<{ data: BackendData }>({
    path: `/finance/trading`,
    method: 'GET',
    params: { symbol, range }
  })

  // Convert snake_case -> camelCase across the whole payload
  const data = camelcaseKeys(res.data.trading_data, { deep: true }) as {
    points: Point[]
    snapshot: StockSnapshot
  }

  return {
    points: data.points ?? [],
    snapshot: data.snapshot
  }
}
