// components/trading-card.tsx
import { useState, useCallback, useMemo } from 'react'
import { useCopy } from '@/i18n'
import TradingWidget, { TradingRangeSelector } from '../components/trading-widget'
import { useTrading } from '../hooks/trading'
import type { TimeRange } from '../utils/trading'

type Props = {
  /** List of tickers to switch between */
  symbols?: string[]
  initialRange?: TimeRange
}

/** Keep the selected ticker and range available when a Jazz quote fails. */
export default function TradingCard({
  symbols = ['AAPL', 'MSFT', 'GOOGL'],
  initialRange = '1mo'
}: Props) {
  const { t } = useCopy()
  const [range, setRange] = useState<TimeRange>(initialRange)
  const [activeIdx, setActiveIdx] = useState(0)

  const activeSymbol = useMemo(
    () => (symbols[activeIdx] ?? symbols[0] ?? 'AAPL').toUpperCase(),
    [symbols, activeIdx]
  )

  const { data, isPending, isFetching, isError, error, retry } = useTrading({ symbol: activeSymbol, range })

  const handleRangeChange = useCallback((r: TimeRange) => {
    setRange(r)
  }, [])

  const handlePick = useCallback((idx: number) => {
    setActiveIdx(idx)
  }, [])

  return (
    <div className='w-full space-y-2'>
      {/* Symbol selector */}
      <div className='w-full flex flex-row items-center justify-center gap-4'>
        {symbols.map((sym, idx) => {
          const isActive = idx === activeIdx
          return (
            <button
              key={sym}
              onClick={() => handlePick(idx)}
              className={[
                'relative pb-1 text-xs font-medium transition-colors duration-200',
                isActive
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              ].join(' ')}
            >
              {sym.toUpperCase()}
              <span
                className={[
                  'absolute left-1/2 transform -translate-x-1/2 bottom-0 h-[2px] transition-all duration-200 rounded-full',
                  isActive
                    ? 'w-full bg-primary'
                    : 'w-2/5 bg-border group-hover:w-3/5'
                ].join(' ')}
              />
            </button>
          )
        })}
      </div>

      {isPending && <p role='status'>Loading trading data…</p>}
      {isError && <p role='alert'>{error?.message || 'Trading data unavailable'}</p>}
      {isError && import.meta.env.VITE_DIM0_JAZZ_CANVAS === '1' && (
        <div className='flex flex-wrap items-center gap-2'>
          <button
            type='button'
            className='rounded-md border px-2.5 py-0.5 text-xs font-medium hover:underline disabled:opacity-50'
            disabled={isFetching}
            onClick={retry}
          >
            {t('Retry')}
          </button>
          <TradingRangeSelector currentRange={range} onPick={handleRangeChange} />
        </div>
      )}
      {!isPending && !isError && data && (
        <TradingWidget
          data={data}
          rangeLabel={range}
          onRangeChange={handleRangeChange}
        />
      )}
    </div>
  )
}
