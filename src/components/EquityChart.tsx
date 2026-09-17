import { useEffect, useRef } from 'react'
import { localTickMark, localTime } from '../lib/chartTime'
import { BaselineSeries, ColorType, createChart, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts'

interface Props {
  points: { time: number; value: number }[]
}

/** Cumulative realized P&L. Baseline series so it's green above 0 and red below. */
export function EquityChart({ points }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const series = useRef<ISeriesApi<'Baseline'> | null>(null)
  const fit = useRef<() => void>(() => {})

  useEffect(() => {
    if (!box.current) return
    const chart = createChart(box.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: '#1e222d' },
        textColor: '#787b86',
        fontSize: 11,
        attributionLogo: false,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: '#2a2e39' } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, tickMarkFormatter: localTickMark },
      localization: { timeFormatter: localTime },
      handleScroll: false,
      handleScale: false,
    })
    series.current = chart.addSeries(BaselineSeries, {
      baseValue: { type: 'price', price: 0 },
      topLineColor: '#26a69a',
      topFillColor1: 'rgba(38, 166, 154, 0.28)',
      topFillColor2: 'rgba(38, 166, 154, 0.02)',
      bottomLineColor: '#ef5350',
      bottomFillColor1: 'rgba(239, 83, 80, 0.02)',
      bottomFillColor2: 'rgba(239, 83, 80, 0.28)',
      lineWidth: 2,
      priceFormat: { type: 'volume' },
    })
    fit.current = () => chart.timeScale().fitContent()
    return () => chart.remove()
  }, [])

  useEffect(() => {
    series.current?.setData(points.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })))
    fit.current()
  }, [points])

  return (
    <div className="equity">
      <div ref={box} className="equity-canvas" />
      {points.length === 0 && <div className="chart-overlay">Close a flip to start your equity curve</div>}
    </div>
  )
}
