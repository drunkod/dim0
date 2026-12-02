import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchTradingData, TradingProviderError, tradingRanges } from '../src/finance-trading.ts'

const fixture = (overrides = {}) => ({
  chart: {
    result: [{
      meta: {
        currency: 'USD', regularMarketPrice: 103, previousClose: 100,
        regularMarketTime: 1_700_000_000,
        currentTradingPeriod: { post: { start: 1_700_000_100, end: 1_700_000_500 } },
        ...overrides.meta
      },
      timestamp: overrides.timestamp ?? [1_699_999_900, 1_700_000_100, 1_700_000_200],
      indicators: { quote: [{ close: overrides.close ?? [100, 104, 105] }] }
    }]
  }
})
const fetcherFor = (body, status = 200) => async () => new Response(JSON.stringify(body), { status })
const enabled = { env: { SASH_AI_FINANCE_PROVIDER: 'yahoo-chart' } }

for (const range of tradingRanges) {
  test(`requests ${range} for MSFT with the fixed chart host and interval`, async () => {
    let requested
    const data = await fetchTradingData(' msft ', range, {
      ...enabled,
      fetcher: async (url, init) => {
        requested = { url: new URL(url), init }
        return new Response(JSON.stringify(fixture()))
      }
    })
    assert.equal(requested.url.hostname, 'query1.finance.yahoo.com')
    assert.equal(requested.url.pathname, '/v8/finance/chart/MSFT')
    assert.equal(requested.url.searchParams.get('range'), range)
    assert.equal(requested.url.searchParams.get('interval'), ({'1d':'5m','5d':'15m','1mo':'1d','6mo':'1d',ytd:'1d','1y':'1d','5y':'1wk',max:'1mo'})[range])
    assert.equal(requested.url.searchParams.get('includePrePost'), 'true')
    assert.equal(requested.init.redirect, 'error')
    assert.equal(requested.init.headers.Accept, 'application/json')
    assert.ok(data.points.length)
  })
}

test('normalizes AAPL and sorts, deduplicates, and filters invalid fixture prices', async () => {
  const data = await fetchTradingData('aapl', '1d', {
    ...enabled,
    fetcher: fetcherFor(fixture({ timestamp: [30, 20, 20, -1, 40], close: [5, 4, 6, 8, 0] }))
  })
  assert.equal(data.snapshot.ticker, 'AAPL')
  assert.deepEqual(data.points, [{ t: 20, v: 6 }, { t: 30, v: 5 }])
})

test('gates after-hours values to observations after regular time inside post period', async () => {
  const data = await fetchTradingData('MSFT', '1d', { ...enabled, fetcher: fetcherFor(fixture()) })
  assert.equal(data.snapshot.after_hours_price, 105)
  const gated = await fetchTradingData('MSFT', '1d', {
    ...enabled,
    fetcher: fetcherFor(fixture({ timestamp: [1_699_999_900, 1_700_000_100, 1_700_000_600] }))
  })
  assert.equal(gated.snapshot.after_hours_price, undefined)
})

test('rejects invalid symbols and runtime ranges without fetching', async () => {
  let calls = 0
  const fetcher = async () => { calls += 1; return new Response('{}') }
  await assert.rejects(fetchTradingData('bad ticker', '1d', { ...enabled, fetcher }), TradingProviderError)
  await assert.rejects(fetchTradingData('MSFT', 'bad', { ...enabled, fetcher }), TradingProviderError)
  assert.equal(calls, 0)
})

test('unconfigured provider returns 503 without fetching', async () => {
  let calls = 0
  await assert.rejects(fetchTradingData('MSFT', '1d', { env: {}, fetcher: async () => { calls += 1; return new Response('{}') } }), error => error.status === 503 && error.message === 'Trading provider is not configured')
  assert.equal(calls, 0)
})

test('maps rate limits and upstream failures to sanitized errors', async () => {
  await assert.rejects(fetchTradingData('MSFT', '1d', { ...enabled, fetcher: async () => new Response('secret', { status: 429 }) }), error => error.status === 429 && !error.message.includes('secret'))
  await assert.rejects(fetchTradingData('MSFT', '1d', { ...enabled, fetcher: async () => new Response('secret', { status: 500 }) }), error => error.status === 502 && !error.message.includes('secret'))
})

test('does not return fake empty prices when provider data has no valid points', async () => {
  await assert.rejects(fetchTradingData('MSFT', '1d', { ...enabled, fetcher: fetcherFor(fixture({ close: [null, 0, -3] })) }), error => error.status === 502)
})
