// Yahoo's chart endpoint is unofficial and remains disabled without explicit operator opt-in.
export const tradingRanges = ['1d', '5d', '1mo', '6mo', 'ytd', '1y', '5y', 'max'] as const

export type TradingRange = (typeof tradingRanges)[number]

type TradingPoint = { t: number, v: number }
type TradingSnapshot = {
  ticker: string
  currency: string
  price: number
  change: number
  change_pct: number
  prev_close: number
  as_of: string
  after_hours_price?: number
  after_hours_change?: number
  after_hours_change_pct?: number
}

export class TradingProviderError extends Error {
  constructor(readonly status: 400 | 429 | 502 | 503, message: string) {
    super(message)
    this.name = 'TradingProviderError'
  }
}

const intervals: Record<TradingRange, string> = {
  '1d': '5m',
  '5d': '15m',
  '1mo': '1d',
  '6mo': '1d',
  ytd: '1d',
  '1y': '1d',
  '5y': '1wk',
  max: '1mo'
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

const round = (value: number): number => Math.round(value * 100) / 100
const epoch = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 8_640_000_000_000

/** Fetches a quote from the explicitly enabled Yahoo chart provider. */
export async function fetchTradingData(
  symbol: string,
  range: TradingRange,
  options: { fetcher?: typeof fetch, env?: NodeJS.ProcessEnv } = {}
): Promise<{ points: TradingPoint[], snapshot: TradingSnapshot }> {
  const ticker = typeof symbol === 'string' ? symbol.trim().toUpperCase() : ''
  if (!/^[A-Z0-9.^=-]{1,24}$/.test(ticker)) {
    throw new TradingProviderError(400, 'Invalid trading symbol')
  }
  if (!(tradingRanges as readonly string[]).includes(range)) {
    throw new TradingProviderError(400, 'Invalid trading range')
  }

  const env = options.env ?? process.env
  if (env.SASH_AI_FINANCE_PROVIDER !== 'yahoo-chart') {
    throw new TradingProviderError(503, 'Trading provider is not configured')
  }

  const url = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`)
  url.search = new URLSearchParams({ range, interval: intervals[range], includePrePost: 'true' }).toString()
  let response: Response
  try {
    response = await (options.fetcher ?? fetch)(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SashAI finance quote provider'
      }
    })
  } catch {
    throw new TradingProviderError(502, 'Trading provider request failed')
  }
  if (response.status === 429) throw new TradingProviderError(429, 'Trading provider rate limit reached')
  if (!response.ok) throw new TradingProviderError(502, 'Trading provider request failed')

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new TradingProviderError(502, 'Trading provider returned invalid data')
  }
  const chart = record(record(payload)?.chart)
  const result = Array.isArray(chart?.result) ? record(chart.result[0]) : undefined
  const meta = record(result?.meta)
  const indicators = record(result?.indicators)
  const quote = Array.isArray(indicators?.quote) ? record(indicators.quote[0]) : undefined
  const timestamps = result?.timestamp
  const closes = quote?.close
  if (!meta || typeof meta.currency !== 'string' || !meta.currency.trim() || !Array.isArray(timestamps) || !Array.isArray(closes)) {
    throw new TradingProviderError(502, 'Trading provider returned invalid data')
  }

  const valid = new Map<number, number>()
  const length = Math.min(timestamps.length, closes.length)
  for (let index = 0; index < length; index += 1) {
    const timestamp = timestamps[index]
    const close = closes[index]
    if (epoch(timestamp) && positive(close) && positive(round(close))) {
      valid.set(timestamp, round(close))
    }
  }
  const points = [...valid.entries()].sort(([left], [right]) => left - right).map(([t, v]) => ({ t, v }))
  if (points.length === 0) throw new TradingProviderError(502, 'Trading provider returned no valid prices')

  const price = positive(meta.regularMarketPrice) ? round(meta.regularMarketPrice) : points.at(-1)!.v
  const prev = positive(meta.previousClose) ? meta.previousClose : positive(meta.chartPreviousClose) ? meta.chartPreviousClose : points[0]!.v
  if (!positive(price) || !positive(prev)) throw new TradingProviderError(502, 'Trading provider returned invalid prices')
  const change = round(price - prev)
  const regularTime = meta.regularMarketTime
  const asOf = epoch(regularTime)
    ? regularTime
    : points.at(-1)!.t
  const snapshot: TradingSnapshot = {
    ticker,
    currency: meta.currency.trim(),
    price,
    change,
    change_pct: round((change / prev) * 100),
    prev_close: round(prev),
    as_of: new Date(asOf * 1000).toISOString()
  }

  const period = record(record(meta.currentTradingPeriod)?.post)
  if (epoch(regularTime) &&
      typeof period?.start === 'number' && Number.isFinite(period.start) &&
      typeof period.end === 'number' && Number.isFinite(period.end)) {
    const postStart = period.start
    const postEnd = period.end
    const latest = points.at(-1)!
    if (latest.t > regularTime && latest.t >= postStart && latest.t <= postEnd) {
      const afterChange = round(latest.v - price)
      snapshot.after_hours_price = latest.v
      snapshot.after_hours_change = afterChange
      snapshot.after_hours_change_pct = round((afterChange / price) * 100)
    }
  }
  return { points, snapshot }
}
