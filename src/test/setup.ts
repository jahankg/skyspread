import '@testing-library/jest-dom/vitest'

// lightweight-charts draws on canvas, which jsdom doesn't have. Stub it down
// to the handful of calls PriceChart makes.
vi.mock('lightweight-charts', () => {
  const series = () => ({ setData: vi.fn(), createPriceLine: vi.fn(() => ({})), removePriceLine: vi.fn() })
  return {
    createChart: vi.fn(() => ({
      addSeries: vi.fn(series),
      panes: () => [{}, { setStretchFactor: vi.fn() }],
      subscribeCrosshairMove: vi.fn(),
      // 10px per bar, candle 0 centred at x = 0
      timeScale: () => ({
        fitContent: vi.fn(),
        width: () => 2000,
        logicalToCoordinate: (l: number) => l * 10,
        subscribeVisibleLogicalRangeChange: vi.fn(),
        unsubscribeVisibleLogicalRangeChange: vi.fn(),
        subscribeSizeChange: vi.fn(),
        unsubscribeSizeChange: vi.fn(),
      }),
      remove: vi.fn(),
    })),
    createSeriesMarkers: vi.fn(() => ({ setMarkers: vi.fn() })),
    CandlestickSeries: {},
    BaselineSeries: {},
    HistogramSeries: {},
    ColorType: { Solid: 'solid' },
    CrosshairMode: { Normal: 0 },
    LineStyle: { Dashed: 2 },
  }
})
