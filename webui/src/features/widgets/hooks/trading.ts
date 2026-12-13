import { useMemo } from 'react'
import { useQuery, keepPreviousData, type QueryKey } from '@tanstack/react-query'
import { getTrading, type TradingData, type TimeRange } from '../utils/trading'

export type UseTradingParams = {
  symbol?: string
  range?: TimeRange
}

export type UseTradingResult = {
  data?: TradingData
  isPending: boolean
  isError: boolean
  isFetching: boolean
  retry: () => void
  error?: Error
  symbol: string
  range: TimeRange
}

const coerceRange = (v: string | undefined): TimeRange => {
  const allowed: TimeRange[] = ['1d','5d','1mo','6mo','ytd','1y','5y','max']
  return allowed.includes(v as TimeRange) ? (v as TimeRange) : '1d'
}

/** Read one quote selection and allow an explicit retry of that exact query. */
export const useTrading = (params: UseTradingParams = {}): UseTradingResult => {
  const symbol = useMemo(() => (params.symbol ?? 'AAPL').toUpperCase(), [params.symbol])
  const range = useMemo(() => coerceRange(params.range), [params.range])

  const queryKey: QueryKey = ['trading', { symbol, range }]

  const jazzRuntime = import.meta.env.VITE_DIM0_JAZZ_CANVAS === '1'
  const { data, isPending, isFetching, isError, error, refetch } = useQuery<TradingData, Error>({
    queryKey,
    queryFn: () => getTrading(symbol, range),
    placeholderData: jazzRuntime ? undefined : keepPreviousData,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: jazzRuntime ? false : undefined
  })

  return {
    data, isPending, isFetching, isError, error: error || undefined, symbol, range,
    retry: () => { void refetch({ cancelRefetch: false }) }
  }
}
