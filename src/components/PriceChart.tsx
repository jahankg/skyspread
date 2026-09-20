import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type Logical,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts'
import { useHistory } from '../hooks/useHistory'
import { useLocalStorage } from '../hooks/useLocalStorage'
import { localTickMark, localTime } from '../lib/chartTime'
import {
  eventBands,
  labelRows,
  nextEvent,
  timeToLogical,
  type EventBand,
  type EventMode,
} from '../lib/calendar/markers'
import { countdown, pct, price } from '../lib/format'
import { TIMEFRAMES, toCandles, toSpreadBars, type Candle, type PriceSide, type Timeframe } from '../lib/history'

const COLORS = {
  bg: '#131722',
  grid: '#1e222d',
  text: '#787b86',
  up: '#26a69a',
  down: '#ef5350',
  spread: 'rgba(41, 98, 255, 0.55)',
}

/** Bands that last most of a season would tint half the chart, so they're fainter. */
const LONG_EVENT = 12 * 3600

function tint(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

interface PlacedBand {
  band: EventBand
  left: number
  width: number
  row: number
}

const SOURCE_LABEL = { recorder: 'SkySpread recorder', archive: 'SkySpread archive', coflnet: 'Coflnet' }

interface Props {
  itemId: string | null
  bid: number
  ask: number
}

export function PriceChart({ itemId, bid, ask }: Props) {
  const [tf, setTf] = useState<Timeframe>(TIMEFRAMES[1])
  const [side, setSide] = useState<PriceSide>('mid')
  const [hover, setHover] = useState<Candle | null>(null)
  const [eventMode, setEventMode] = useLocalStorage<EventMode>('skyspread:chart-events', 'all')
  const [placed, setPlaced] = useState<PlacedBand[]>([])
  const { points, source, loading, error } = useHistory(itemId, tf.range)

  const candles = useMemo(() => toCandles(points, side, tf.interval), [points, side, tf])
  const spreads = useMemo(() => toSpreadBars(points, tf.interval), [points, tf])
  const bands = useMemo(
    () =>
      itemId && candles.length
        ? eventBands(candles[0].time, candles[candles.length - 1].time + tf.interval, itemId, eventMode)
        : [],
    [candles, tf, itemId, eventMode],
  )

  const box = useRef<HTMLDivElement>(null)
  const chart = useRef<IChartApi | null>(null)
  const candleSeries = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const spreadSeries = useRef<ISeriesApi<'Histogram'> | null>(null)
  const lines = useRef<IPriceLine[]>([])
  const layout = useRef<() => void>(() => {})

  // build the chart once
  useEffect(() => {
    if (!box.current) return
    const c = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: COLORS.bg },
        textColor: COLORS.text,
        fontSize: 11,
        panes: { separatorColor: '#2a2e39' },
        // credited in the header's info menu instead, see AboutMenu
        attributionLogo: false,
      },
      grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#2a2e39' },
      timeScale: { borderColor: '#2a2e39', timeVisible: true, secondsVisible: false, tickMarkFormatter: localTickMark },
      localization: { timeFormatter: localTime },
    })
    candleSeries.current = c.addSeries(CandlestickSeries, {
      upColor: COLORS.up,
      downColor: COLORS.down,
      wickUpColor: COLORS.up,
      wickDownColor: COLORS.down,
      borderVisible: false,
      priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
    })
    spreadSeries.current = c.addSeries(
      HistogramSeries,
      { color: COLORS.spread, priceFormat: { type: 'percent', precision: 1 }, lastValueVisible: true },
      1,
    )
    c.panes()[1]?.setStretchFactor(0.25)
    // event bands are HTML laid over the canvas, so they have to follow every pan, zoom and resize
    const relayout = () => layout.current()
    c.timeScale().subscribeVisibleLogicalRangeChange(relayout)
    c.timeScale().subscribeSizeChange(relayout)

    c.subscribeCrosshairMove((param) => {
      const d = candleSeries.current && param.seriesData.get(candleSeries.current)
      setHover(d && 'open' in d ? { ...d, time: Number(d.time) } : null)
    })

    chart.current = c
    return () => {
      c.timeScale().unsubscribeVisibleLogicalRangeChange(relayout)
      c.timeScale().unsubscribeSizeChange(relayout)
      c.remove()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    candleSeries.current?.setData(candles.map((c) => ({ ...c, time: c.time as UTCTimestamp })))
    spreadSeries.current?.setData(spreads.map((s) => ({ time: s.time as UTCTimestamp, value: s.value * 100 })))
    chart.current?.timeScale().fitContent()
  }, [candles, spreads])

  // pixel positions for the event bands, recomputed whenever the view moves
  useEffect(() => {
    layout.current = () => {
      const ts = chart.current?.timeScale()
      if (!ts || !bands.length) return setPlaced([])
      const times = candles.map((c) => c.time)
      const plotWidth = ts.width()
      // the chart only converts whole bar indexes (fractions come back as 0),
      // and event edges fall mid-candle, so measure two bars and interpolate
      const x0 = ts.logicalToCoordinate(0 as Logical)
      const x1 = ts.logicalToCoordinate(1 as Logical)
      if (x0 === null || x1 === null) return setPlaced([])
      const toX = (t: number) => x0 + timeToLogical(times, tf.interval, t) * (x1 - x0)
      const spans = bands
        .map((band) => {
          const a = toX(band.start)
          const b = toX(band.end)
          const left = Math.max(0, a)
          const right = Math.min(plotWidth, b)
          return right > left ? { band, left, width: right - left } : null
        })
        .filter((x): x is Omit<PlacedBand, 'row'> => x !== null)
      // label width is a guess from the text, it only has to keep rows apart
      const rows = labelRows(spans.map((x) => ({ left: x.left, width: x.band.short.length * 6.5 + 14 })))
      setPlaced(spans.map((x, i) => ({ ...x, row: rows[i] })))
    }
    layout.current()
  }, [bands, candles, tf])

  // live bid/ask lines from the current snapshot, like the bid/ask lines on a real terminal
  useEffect(() => {
    const s = candleSeries.current
    if (!s) return
    lines.current.forEach((l) => s.removePriceLine(l))
    lines.current = []
    if (bid > 0)
      lines.current.push(
        s.createPriceLine({ price: bid, color: COLORS.up, lineStyle: LineStyle.Dashed, lineWidth: 1, title: 'Bid' }),
      )
    if (ask > 0)
      lines.current.push(
        s.createPriceLine({ price: ask, color: COLORS.down, lineStyle: LineStyle.Dashed, lineWidth: 1, title: 'Ask' }),
      )
  }, [bid, ask])

  const shown = hover ?? candles[candles.length - 1]
  const lastSpread = spreads[spreads.length - 1]
  const hoverEvents = hover ? bands.filter((b) => b.start < hover.time + tf.interval && b.end > hover.time) : []
  const now = Date.now()
  const next = itemId ? nextEvent(now, itemId, eventMode) : null

  return (
    <div className="chart-panel">
      <div className="chart-toolbar">
        <div className="btn-group" role="group" aria-label="Timeframe">
          {TIMEFRAMES.map((t) => (
            <button key={t.label} className={`btn ${t === tf ? 'active' : ''}`} onClick={() => setTf(t)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="toolbar-sep" />
        <div className="btn-group" role="group" aria-label="Price side">
          {(['bid', 'mid', 'ask'] as const).map((s) => (
            <button key={s} className={`btn ${s === side ? 'active' : ''}`} onClick={() => setSide(s)}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <div className="toolbar-sep" />
        <span className="toolbar-label">Events</span>
        <div className="btn-group" role="group" aria-label="Calendar events">
          {(
            [
              ['off', 'Off', 'Hide calendar events'],
              ['item', 'This item', "Only events that tend to move this item's price"],
              ['all', 'All', 'Every yearly SkyBlock event'],
            ] as const
          ).map(([m, label, title]) => (
            <button
              key={m}
              className={`btn ${m === eventMode ? 'active' : ''}`}
              title={title}
              onClick={() => setEventMode(m)}
            >
              {label}
            </button>
          ))}
        </div>
        {next && (
          <span className="toolbar-label next-event" title={`${next.event.name}: ${next.event.note}`}>
            Next: <b style={{ color: next.event.color }}>{next.event.short}</b> in {countdown(next.start - now)}
          </span>
        )}
      </div>

      <div className="chart-area">
        {shown && (
          <div className="chart-legend num" data-testid="legend">
            <span>
              O <b className={shown.close >= shown.open ? 'up' : 'down'}>{price(shown.open)}</b>
            </span>
            <span>
              H <b className={shown.close >= shown.open ? 'up' : 'down'}>{price(shown.high)}</b>
            </span>
            <span>
              L <b className={shown.close >= shown.open ? 'up' : 'down'}>{price(shown.low)}</b>
            </span>
            <span>
              C <b className={shown.close >= shown.open ? 'up' : 'down'}>{price(shown.close)}</b>
            </span>
            {lastSpread && !hover && <span className="muted">Spread {pct(lastSpread.value, 1)}</span>}
            {hoverEvents.map((b) => (
              <span key={b.eventId + b.start} className="legend-event" style={{ color: b.color }}>
                {b.name}
              </span>
            ))}
            {source && (
              <span className="muted" title="Where this history came from">
                {SOURCE_LABEL[source]}
              </span>
            )}
          </div>
        )}
        <div ref={box} className="chart-canvas" />
        {placed.length > 0 && (
          <div className="event-layer" aria-hidden>
            {placed.map(({ band, left, width, row }) => (
              <div
                key={band.eventId + band.start}
                className="event-band"
                data-event={band.eventId}
                style={{
                  left,
                  width,
                  background: tint(band.color, band.end - band.start > LONG_EVENT ? 0.06 : 0.16),
                  borderLeft: `1px solid ${tint(band.color, 0.6)}`,
                }}
              >
                <span className="event-band-label" style={{ top: 30 + row * 16, color: band.color }}>
                  {band.short}
                </span>
              </div>
            ))}
          </div>
        )}
        {!itemId && <div className="chart-overlay">Pick an item from the screener</div>}
        {itemId && loading && <div className="chart-overlay">Loading history…</div>}
        {itemId && !loading && error && <div className="chart-overlay">Couldn't load history ({error})</div>}
        {itemId && !loading && !error && candles.length === 0 && (
          <div className="chart-overlay">No history for this item yet</div>
        )}
      </div>
    </div>
  )
}
