import { fireEvent, render, screen } from '@testing-library/react'
import { LineChart } from './LineChart'
import { Histogram } from './Histogram'

const series = [
  { name: 'Buy', color: '#26a69a', points: [0, 1, 2].map((x) => ({ x, y: x / 2 })) },
  { name: 'Sell', color: '#ef5350', points: [0, 1, 2].map((x) => ({ x, y: x / 4 })) },
]

function mockBox(el: Element) {
  el.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 560,
    height: 180,
    right: 560,
    bottom: 180,
    x: 0,
    y: 0,
    toJSON() {},
  })
}

describe('LineChart', () => {
  it('draws one line per series with a legend', () => {
    const { container } = render(<LineChart series={series} formatX={String} formatY={String} label="fills" />)
    expect(container.querySelectorAll('polyline')).toHaveLength(2)
    expect(screen.getByText('Buy')).toBeInTheDocument()
  })

  it('skips the legend for a single series', () => {
    render(<LineChart series={[series[0]]} formatX={String} formatY={String} label="fills" />)
    expect(screen.queryByText('Buy')).not.toBeInTheDocument()
  })

  it('shows every series value on hover', () => {
    render(<LineChart series={series} formatX={(x) => `${x}h`} formatY={(y) => y.toFixed(2)} label="fills" />)
    const svg = screen.getByRole('img', { name: 'fills' })
    mockBox(svg)
    fireEvent.mouseMove(svg, { clientX: 559 })
    expect(screen.getByRole('status')).toHaveTextContent('2h')
    expect(screen.getByRole('status')).toHaveTextContent('Buy 1.00')
    expect(screen.getByRole('status')).toHaveTextContent('Sell 0.50')
    fireEvent.mouseLeave(svg)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('labels each line with its final value when asked', () => {
    const { container } = render(
      <LineChart series={series} formatX={String} formatY={(y) => y.toFixed(2)} label="fills" endLabels />,
    )
    const labels = [...container.querySelectorAll('.end-label')].map((t) => t.textContent)
    expect(labels).toEqual(['● Buy 1.00', '● Sell 0.50'])
  })

  it('uses the given x ticks and tick formatter', () => {
    const { container } = render(
      <LineChart
        series={series}
        formatX={(x) => `hover ${x}`}
        formatXTick={(x) => `tick ${x}`}
        xTicks={[1]}
        formatY={String}
        label="fills"
      />,
    )
    const axis = [...container.querySelectorAll('text.axis')].map((t) => t.textContent)
    expect(axis).toContain('tick 1')
    expect(axis.some((t) => t?.startsWith('hover'))).toBe(false)
  })

  it('handles no data', () => {
    render(<LineChart series={[{ ...series[0], points: [] }]} formatX={String} formatY={String} label="x" />)
    expect(screen.getByText('No data')).toBeInTheDocument()
  })
})

describe('Histogram', () => {
  const bins = [
    { x0: -10, x1: 0, count: 2 },
    { x0: 0, x1: 10, count: 8 },
  ]

  it('colors losses and gains differently', () => {
    const { container } = render(<Histogram bins={bins} format={String} total={10} label="pnl" />)
    expect(container.querySelectorAll('.bar-down')).toHaveLength(1)
    expect(container.querySelectorAll('.bar-up')).toHaveLength(1)
  })

  it('shows count and share on hover', () => {
    const { container } = render(<Histogram bins={bins} format={String} total={10} label="pnl" />)
    fireEvent.mouseEnter(container.querySelectorAll('g')[1])
    expect(screen.getByRole('status')).toHaveTextContent('8 paths (80.0%)')
  })
})
