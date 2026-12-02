import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiFetch } from '@/api'
import { getTrading } from './trading'

vi.mock('@/api', () => ({ apiFetch: vi.fn() }))

const response = {
  trading_data: {
    points: [{ t: 1_700_000_000, v: 123.45 }],
    snapshot: {
      ticker: 'MSFT', currency: 'USD', price: 123.45, change: 1.25,
      change_pct: 1.02, prev_close: 122.2, as_of: '2023-11-14T22:13:20.000Z'
    }
  }
}

describe('getTrading', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('uses the private Jazz route with credentials and converts its response', async () => {
    vi.stubEnv('VITE_DIM0_JAZZ_CANVAS', '1')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(response)))
    vi.stubGlobal('fetch', fetchMock)

    const data = await getTrading('MSFT', '5d')

    expect(fetchMock).toHaveBeenCalledWith(
      '/patchboard-private/api/finance/trading?symbol=MSFT&range=5d',
      { credentials: 'include', cache: 'no-store' }
    )
    expect(data.snapshot.changePct).toBe(1.02)
    expect(data.snapshot.prevClose).toBe(122.2)
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('throws the sanitized route message for private route failures', async () => {
    vi.stubEnv('VITE_DIM0_JAZZ_CANVAS', '1')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Trading provider is not configured' }), { status: 503 })))
    await expect(getTrading('MSFT', '1d')).rejects.toThrow('Trading provider is not configured')
  })

  it('retains the legacy apiFetch route when Jazz mode is disabled', async () => {
    vi.stubEnv('VITE_DIM0_JAZZ_CANVAS', '0')
    vi.mocked(apiFetch).mockResolvedValue({ data: response } as never)

    const data = await getTrading('MSFT', '1mo')

    expect(apiFetch).toHaveBeenCalledWith({ path: '/finance/trading', method: 'GET', params: { symbol: 'MSFT', range: '1mo' } })
    expect(data.snapshot.changePct).toBe(1.02)
  })
})
