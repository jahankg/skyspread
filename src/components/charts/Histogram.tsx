import { useState } from 'react'
import type { Bin } from '../../lib/quant/montecarlo'
import { linear, niceTicks } from './scale'
import { useWidth } from './useWidth'

interface Props {
  bins: Bin[]
  format: (x: number) => string
  /** total count, for the % in the tooltip */
  total: number
  markers?: { x: number; label: string }[]
  label: string
  height?: number
}

const PAD = { top: 12, right: 12, bottom: 24, left: 12 }

/** P&L distribution. Bins below zero are red, above are green. */
export function Histogram({ bins, format, total, markers = [], label, height = 180 }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const [box, W] = useWidth<HTMLDivElement>()
  if (!bins.length)
    return (
      <div ref={box} className="empty">
        No data
      </div>
    )

  const lo = bins[0].x0
  const hi = bins[bins.length - 1].x1
  const x = linear(lo, hi, PAD.left, W - PAD.right)
  const y = linear(0, Math.max(...bins.map((b) => b.count)), height - PAD.bottom, PAD.top)
  const barW = Math.max(1, (W - PAD.left - PAD.right) / bins.length - 2) // 2px gap between bars

  return (
    <div className="qchart" ref={box}>
      <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="grid" />
        {bins.map((b, i) => {
          const mid = (b.x0 + b.x1) / 2
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              {/* full-height hit target so thin bars are easy to hover */}
              <rect
                x={x(b.x0)}
                y={PAD.top}
                width={barW + 2}
                height={height - PAD.top - PAD.bottom}
                fill="transparent"
              />
              <rect
                x={x(b.x0) + 1}
                y={y(b.count)}
                width={barW}
                height={Math.max(0, y(0) - y(b.count))}
                rx={2}
                className={mid < 0 ? 'bar-down' : 'bar-up'}
                opacity={hover === null || hover === i ? 1 : 0.5}
              />
            </g>
          )
        })}
        {lo < 0 && hi > 0 && <line x1={x(0)} x2={x(0)} y1={PAD.top} y2={height - PAD.bottom} className="marker" />}
        {markers.map((m) => (
          <g key={m.label}>
            <line x1={x(m.x)} x2={x(m.x)} y1={PAD.top} y2={height - PAD.bottom} className="crosshair" />
            <text x={x(m.x) + 4} y={PAD.top + 10} className="axis">
              {m.label}
            </text>
          </g>
        ))}
        {niceTicks(lo, hi, 5).map((t) => (
          <text key={t} x={x(t)} y={height - 6} className="axis" textAnchor="middle">
            {format(t)}
          </text>
        ))}
      </svg>
      {hover !== null && (
        <div className="qtip num" role="status">
          <b>
            {format(bins[hover].x0)} to {format(bins[hover].x1)}
          </b>
          <span>
            {bins[hover].count} paths ({((bins[hover].count / total) * 100).toFixed(1)}%)
          </span>
        </div>
      )}
    </div>
  )
}
