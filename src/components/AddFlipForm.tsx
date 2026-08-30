import { useState } from 'react'
import { parseCoins } from '../lib/format'
import type { Product } from '../lib/types'

interface Props {
  products: Product[]
  onAdd: (f: { itemId: string; itemName: string; qty: number; buyPrice: number }) => void
}

/** For logging a buy order you placed without going through the calculator. */
export function AddFlipForm({ products, onAdd }: Props) {
  const [name, setName] = useState('')
  const [qty, setQty] = useState('')
  const [buy, setBuy] = useState('')
  const [err, setErr] = useState<string | null>(null)

  const match = products.find((p) => p.name.toLowerCase() === name.trim().toLowerCase())

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = parseCoins(qty)
    const price = Number(buy)
    if (!match) return setErr('Pick an item from the list')
    if (!q || !Number.isInteger(q)) return setErr('Quantity should be a whole number')
    if (!(price > 0)) return setErr('Buy price should be above 0')
    onAdd({ itemId: match.id, itemName: match.name, qty: q, buyPrice: price })
    setName('')
    setQty('')
    setBuy('')
    setErr(null)
  }

  return (
    <form className="add-flip" onSubmit={submit}>
      <input
        className="input"
        list="item-names"
        placeholder="Item"
        value={name}
        onChange={(e) => {
          setName(e.target.value)
          const p = products.find((x) => x.name.toLowerCase() === e.target.value.trim().toLowerCase())
          // prefill with where you'd place the order right now
          if (p && !buy) setBuy((p.bid + 0.1).toFixed(1))
        }}
        aria-label="Item"
      />
      <datalist id="item-names">
        {products.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
      <input
        className="input num"
        placeholder="Qty"
        value={qty}
        onChange={(e) => setQty(e.target.value)}
        aria-label="Quantity"
      />
      <input
        className="input num"
        placeholder="Buy price"
        value={buy}
        onChange={(e) => setBuy(e.target.value)}
        aria-label="Buy price"
      />
      <button className="btn btn-primary" type="submit">
        Log buy order
      </button>
      {err && <span className="form-error">{err}</span>}
    </form>
  )
}
