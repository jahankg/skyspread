import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { Journal } from './Journal'
import { AddFlipForm } from './AddFlipForm'
import { useJournal } from '../hooks/useJournal'
import { closeFlip, markBought, openFlip } from '../lib/journal'
import { product } from '../test/fixtures'

afterEach(() => localStorage.clear())

const apple = product({ id: 'APPLE', name: 'Apple', bid: 100, ask: 120 })

function setup() {
  const hook = renderHook(() => useJournal())
  const onOpenItem = vi.fn()
  const view = render(<Journal journal={hook.result.current} products={[apple]} onOpenItem={onOpenItem} />)
  const rerender = () =>
    view.rerender(<Journal journal={hook.result.current} products={[apple]} onOpenItem={onOpenItem} />)
  return { hook, rerender, onOpenItem }
}

describe('Journal', () => {
  it('starts empty', () => {
    setup()
    expect(screen.getByText(/No open flips/)).toBeInTheDocument()
    expect(screen.getByText(/Close a flip to start/)).toBeInTheDocument()
  })

  it('walks a flip from buy order to closed', () => {
    const { hook, rerender } = setup()
    act(() => hook.result.current.add({ itemId: 'APPLE', itemName: 'Apple', qty: 10, buyPrice: 100.1, tax: 0 }))
    rerender()
    expect(screen.getByText('buying')).toBeInTheDocument()

    // next price defaults to the undercut ask for listing
    expect(screen.getByLabelText('Next price for Apple')).toHaveValue('119.9')
    fireEvent.click(screen.getByText('Filled'))
    rerender()
    expect(screen.getByText('selling')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Sold'))
    rerender()
    expect(screen.getByText(/No open flips/)).toBeInTheDocument()
    // 10 * (119.9 - 100.1) = 198
    expect(screen.getByText('Realized P&L').nextSibling).toHaveTextContent('198')
    // closed within the same second, too short to say anything per hour
    expect(screen.getByText('Coins / hour').nextSibling).toHaveTextContent('—')
  })

  it('resets the next price after a relist', () => {
    const { hook, rerender } = setup()
    const f = markBought(openFlip({ itemId: 'APPLE', itemName: 'Apple', qty: 1, buyPrice: 90 }, 0, 'x'), 125)
    act(() => hook.result.current.importFlips([f]))
    rerender()
    expect(screen.getByLabelText('Next price for Apple')).toHaveValue('125.0')
    fireEvent.click(screen.getByText('Relist'))
    rerender()
    expect(screen.getByLabelText('Next price for Apple')).toHaveValue('119.9')
  })

  it('offers a relist when someone beat your price', () => {
    const { hook, rerender } = setup()
    act(() =>
      hook.result.current.importFlips([openFlip({ itemId: 'APPLE', itemName: 'Apple', qty: 1, buyPrice: 90 }, 0, 'x')]),
    )
    rerender()
    fireEvent.click(screen.getByText('Relist'))
    expect(hook.result.current.flips[0].buyPrice).toBe(100.1)
  })

  it('shows unrealized P&L at the bid for selling flips', () => {
    const { hook, rerender } = setup()
    const f = markBought(openFlip({ itemId: 'APPLE', itemName: 'Apple', qty: 2, buyPrice: 90, tax: 0 }, 0, 'x'), 130)
    act(() => hook.result.current.importFlips([f]))
    rerender()
    // 2 * (100 - 90)
    expect(screen.getByText('Unrealized (at bid)').nextSibling).toHaveTextContent('20')
  })

  it('lists closed flips by item and links back to the terminal', () => {
    const { hook, rerender, onOpenItem } = setup()
    const f = closeFlip(
      openFlip({ itemId: 'APPLE', itemName: 'Apple', qty: 1, buyPrice: 100, tax: 0 }, 0, 'x'),
      150,
      1000,
    )
    act(() => hook.result.current.importFlips([f]))
    rerender()
    fireEvent.click(screen.getAllByText('Apple').at(-1)!)
    expect(onOpenItem).toHaveBeenCalledWith('APPLE')
  })

  it('reports a bad import file', async () => {
    setup()
    const file = new File(['nope'], 'j.json', { type: 'application/json' })
    await act(async () => fireEvent.change(screen.getByLabelText('Import file'), { target: { files: [file] } }))
    expect(screen.getByText(/valid JSON/)).toBeInTheDocument()
  })
})

describe('AddFlipForm', () => {
  it('prefills the buy price and submits', () => {
    const onAdd = vi.fn()
    render(<AddFlipForm products={[apple]} onAdd={onAdd} />)
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: 'apple' } })
    expect(screen.getByLabelText('Buy price')).toHaveValue('100.1')
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '1k' } })
    fireEvent.click(screen.getByText('Log buy order'))
    expect(onAdd).toHaveBeenCalledWith({ itemId: 'APPLE', itemName: 'Apple', qty: 1000, buyPrice: 100.1 })
  })

  it('validates input', () => {
    const onAdd = vi.fn()
    render(<AddFlipForm products={[apple]} onAdd={onAdd} />)
    fireEvent.click(screen.getByText('Log buy order'))
    expect(screen.getByText('Pick an item from the list')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Item'), { target: { value: 'Apple' } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '1.5' } })
    fireEvent.click(screen.getByText('Log buy order'))
    expect(screen.getByText(/whole number/)).toBeInTheDocument()
    expect(onAdd).not.toHaveBeenCalled()
  })
})
