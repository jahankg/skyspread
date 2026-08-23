/**
 * Lightweight Charts' license asks for its notice plus a visible link to
 * tradingview.com. The default is a logo stamped on every chart; this small
 * text link does the same job without covering candles.
 */
export function ChartCredit() {
  return (
    <a className="chart-credit" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
      Charts by TradingView Lightweight Charts™
    </a>
  )
}
