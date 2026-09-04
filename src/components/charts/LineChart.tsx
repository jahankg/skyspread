import { useRef, useState } from 'react'
import { linear, nearestIndex, niceTicks } from './scale'

export interface Series {
  name: string
  color: string
  points: { x: number; y: number }[]
  dashed?: boolean
}

interface Props {
  series: Series[]
  formatX: (x: number) => string
  formatY: (y: number) => string
  height?: number
  /** forces the y axis to include these values, e.g. [0, 1] for probabilities */
  yInclude?: number[]
  /** draws a reference line, e.g. the current market price */
  marker?: { y: number; label: string }
  label: string
}

const W = 560
const PAD = { top: 12, right: 12, bottom: 24, left: 64 }

/**
 * Small SVG line chart for the quant panels. lightweight-charts wants a time
 * axis, these charts are probability-vs-hours or price-vs-inventory, so it's
 * hand-rolled. Hovering shows a crosshair and every series' value.
 */
export function LineChart({ series, formatX, formatY, height = 180, yInclude = [], marker, label }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const all = series.flatMap((s) => s.points)
  if (!all.length) return <div className="empty">No data</div>

  const xs = series[0].points.map((p) => p.x)
  const ys = [...all.map((p) => p.y), ...yInclude, ...(marker ? [marker.y] : [])]
  const x = linear(Math.min(...xs), Math.max(...xs), PAD.left, W - PAD.right)
  const yTicks = niceTicks(Math.min(...ys), Math.max(...ys))
  const y = linear(Math.min(...ys, ...yTicks), Math.max(...ys, ...yTicks), height - PAD.bottom, PAD.top)
  const xTicks = niceTicks(Math.min(...xs), Math.max(...xs), 5)

  const onMove = (e: React.MouseEvent) => {
    const box = svg.current!.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    const dataX = Math.min(...xs) + ((px - PAD.left) / (W - PAD.left - PAD.right)) * (Math.max(...xs) - Math.min(...xs))
    setHover(nearestIndex(xs, dataX))
  }

  return (
    <div className="qchart">
      {series.length > 1 && (
        <div className="qlegend">
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${height}`}
        role="img"
        aria-label={label}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
      >
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
            <text x={PAD.left - 6} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
              {formatY(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={height - 6} className="axis" textAnchor="middle">
            {formatX(t)}
          </text>
        ))}
        {marker && (
          <g>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(marker.y)} y2={y(marker.y)} className="marker" />
            <text x={W - PAD.right} y={y(marker.y) - 4} className="axis" textAnchor="end">
              {marker.label}
            </text>
          </g>
        )}
        {series.map((s) => (
          <polyline
            key={s.name}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeDasharray={s.dashed ? '5 4' : undefined}
            strokeLinejoin="round"
            points={s.points.map((p) => `${x(p.x)},${y(p.y)}`).join(' ')}
          />
        ))}
        {hover !== null && (
          <g>
            <line x1={x(xs[hover])} x2={x(xs[hover])} y1={PAD.top} y2={height - PAD.bottom} className="crosshair" />
            {series.map((s) =>
              s.points[hover] ? (
                <circle
                  key={s.name}
                  cx={x(s.points[hover].x)}
                  cy={y(s.points[hover].y)}
                  r={4}
                  fill={s.color}
                  stroke="#1e222d"
                  strokeWidth={2}
                />
              ) : null,
            )}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="qtip num" role="status">
          <b>{formatX(xs[hover])}</b>
          {series.map((s) =>
            s.points[hover] ? (
              <span key={s.name}>
                {series.length > 1 && `${s.name} `}
                {formatY(s.points[hover].y)}
              </span>
            ) : null,
          )}
        </div>
      )}
    </div>
  )
}
