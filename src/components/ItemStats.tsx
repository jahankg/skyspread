import { compact, pct } from '../lib/format'
import type { Scored } from '../lib/score'

const HOURS_PER_WEEK = 168

/** Market health numbers under the chart. Mostly the inputs that went into the score. */
export function ItemStats({ row }: { row: Scored }) {
  const p = row.product
  const items: [string, string, string?][] = [
    ['Insta-buys/h', compact(p.instaBuysWeek / HOURS_PER_WEEK, 1), 'Fills your sell offers'],
    ['Insta-sells/h', compact(p.instaSellsWeek / HOURS_PER_WEEK, 1), 'Fills your buy orders'],
    ['Balance', pct(row.balance, 0), '100% means both sides trade the same amount'],
    ['Near top', String(row.crowding), 'Orders within 0.5% of the best price, both sides'],
    [
      'Outbid/h',
      (row.beats.measured ? '' : '~') + row.beats.bid.toFixed(1),
      'How often someone places a buy order above the best one. ~ = estimated until watched for 10 minutes',
    ],
    [
      'Undercut/h',
      (row.beats.measured ? '' : '~') + row.beats.ask.toFixed(1),
      'How often someone lists a sell offer below the best one. ~ = estimated until watched for 10 minutes',
    ],
    ...(row.netFill
      ? ([
          [
            'Reaches you/h',
            `${compact(row.netFill.bid, 1)} / ${compact(row.netFill.ask, 1)}`,
            'Insta-sells / insta-buys per hour left for an order you never relist, after competitors jump ahead of it. 0 means it would get buried.',
          ],
          [
            'Jump ahead/h',
            `${compact(row.beats.bidJump, 1)} / ${compact(row.beats.askJump, 1)}`,
            'Units per hour competitors place in front of the best buy order / best sell offer',
          ],
        ] as [string, string, string][])
      : ([
          [
            'On top',
            pct(row.onTop, 0),
            'Share of the time your orders stay the best price, if you check them as often as the Check every setting says',
          ],
        ] as [string, string, string][])),
    ['Buy orders', compact(p.bidOrderCount, 1)],
    ['Sell offers', compact(p.askOrderCount, 1)],
    ['Bid depth', compact(p.bidDepth, 1), 'Units sitting in buy orders'],
    ['Ask depth', compact(p.askDepth, 1), 'Units sitting in sell offers'],
    ['Score', compact(row.score, 1)],
  ]
  return (
    <div className="item-stats">
      {items.map(([label, value, hint]) => (
        <div key={label} className="item-stat" title={hint}>
          <span className="muted">{label}</span>
          <span className="num">{value}</span>
        </div>
      ))}
    </div>
  )
}
