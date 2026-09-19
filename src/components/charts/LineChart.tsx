import { useRef, useState } from 'react'
import { linear, nearestIndex, niceTicks, spreadLabels } from './scale'
import { useWidth } from './useWidth'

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
  /** x positions for the axis labels, when evenly spaced ones would land somewhere meaningless */
  xTicks?: number[]
  /** label for those ticks, defaults to formatX (which the hover tooltip always uses) */
  formatXTick?: (x: number) => string
  /** prints each series' name and final value at the end of its line */
  endLabels?: boolean
  label: string
}

const PAD = { top: 12, right: 12, bottom: 24, left: 64 }
// rough width of one 11px character, enough to reserve room for the end labels
const CHAR_WIDTH = 6.4

/**
 * Small SVG line chart for the quant panels. lightweight-charts wants a time
 * axis, these charts are probability-vs-hours or price-vs-inventory, so it's
 * hand-rolled. Hovering shows a crosshair and every series' value.
 */
export function LineChart({
  series,
  formatX,
  formatY,
  height = 180,
  yInclude = [],
  marker,
  xTicks: fixedXTicks,
  formatXTick = formatX,
  endLabels = false,
  label,
}: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [box, W] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const all = series.flatMap((s) => s.points)
  if (!all.length)
    return (
      <div ref={box} className="empty">
        No data
      </div>
    )

  const xs = series[0].points.map((p) => p.x)
  const ys = [...all.map((p) => p.y), ...yInclude, ...(marker ? [marker.y] : [])]
  const ends = series.filter((s) => s.points.length)
  const endText = ends.map((s) => `${s.name} ${formatY(s.points[s.points.length - 1].y)}`)
  const right = PAD.right + (endLabels ? 24 + CHAR_WIDTH * Math.max(...endText.map((t) => t.length)) : 0)
  const x = linear(Math.min(...xs), Math.max(...xs), PAD.left, W - right)
  const yTicks = niceTicks(Math.min(...ys), Math.max(...ys))
  const y = linear(Math.min(...ys, ...yTicks), Math.max(...ys, ...yTicks), height - PAD.bottom, PAD.top)
  const xTicks = fixedXTicks ?? niceTicks(Math.min(...xs), Math.max(...xs), Math.max(3, Math.round(W / 140)))
  const endYs = spreadLabels(
    ends.map((s) => y(s.points[s.points.length - 1].y)),
    13,
    PAD.top + 4,
    height - PAD.bottom - 4,
  )

  const onMove = (e: React.MouseEvent) => {
    const box = svg.current!.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    const dataX = Math.min(...xs) + ((px - PAD.left) / (W - PAD.left - right)) * (Math.max(...xs) - Math.min(...xs))
    setHover(nearestIndex(xs, dataX))
  }

  return (
    <div className="qchart" ref={box}>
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
            <line x1={PAD.left} x2={W - right} y1={y(t)} y2={y(t)} className="grid" />
            <text x={PAD.left - 6} y={y(t)} className="axis" textAnchor="end" dominantBaseline="middle">
              {formatY(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={height - 6} className="axis" textAnchor="middle">
            {formatXTick(t)}
          </text>
        ))}
        {marker && (
          <g>
            <line x1={PAD.left} x2={W - right} y1={y(marker.y)} y2={y(marker.y)} className="marker" />
            {marker.label && (
              <text x={W - right} y={y(marker.y) - 4} className="axis" textAnchor="end">
                {marker.label}
              </text>
            )}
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
        {endLabels &&
          ends.map((s, i) => (
            <text key={s.name} x={W - right + 8} y={endYs[i]} className="end-label" dominantBaseline="middle">
              <tspan fill={s.color}>●</tspan> {s.name}{' '}
              <tspan className="end-value">{formatY(s.points[s.points.length - 1].y)}</tspan>
            </text>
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
