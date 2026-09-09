import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { useChatLog } from './useChatLog'
import { useJournal } from './useJournal'
import { ChatLogPanel } from '../components/ChatLogPanel'
import { product } from '../test/fixtures'

afterEach(() => localStorage.clear())

const coal = product({ id: 'COAL', name: 'Coal' })
const LOG = [
  '[20:14:03] [Render thread/INFO]: [CHAT] §6[Bazaar] §r§7Buy Order Setup! §r§a64§r§7x Coal for 256 coins.',
  '[20:15:00] [Render thread/INFO]: [CHAT] [Bazaar] Your Buy Order for 64x Coal was filled!',
  '[20:16:00] [Render thread/INFO]: [CHAT] [Bazaar] Bought 1x Coal for 4.2 coins!',
].join('\n')
const MODIFIED = new Date(2026, 7, 17, 20, 30).getTime()

function setup() {
  return renderHook(() => {
    const journal = useJournal()
    const chat = useChatLog({ flips: journal.flips, replaceAll: journal.replaceAll, products: [coal], tax: 0.0125 })
    return { journal, chat }
  })
}

test('applies log lines to the journal and reports what it skipped', () => {
  const { result } = setup()
  act(() => void result.current.chat.ingest(LOG, MODIFIED))
  expect(result.current.journal.flips).toHaveLength(1)
  expect(result.current.journal.flips[0]).toMatchObject({ itemId: 'COAL', phase: 'selling', buyPrice: 4 })
  expect(result.current.chat.activity.map((a) => a.ok)).toEqual([false, true, true])
})

test('re-importing the same log changes nothing', () => {
  const { result } = setup()
  act(() => void result.current.chat.ingest(LOG, MODIFIED))
  act(() => void result.current.chat.ingest(LOG, MODIFIED))
  expect(result.current.journal.flips).toHaveLength(1)
})

test('unknown items are retried on the next import', () => {
  const { result, rerender } = renderHook(
    ({ products }) => {
      const journal = useJournal()
      const chat = useChatLog({ flips: journal.flips, replaceAll: journal.replaceAll, products, tax: 0 })
      return { journal, chat }
    },
    { initialProps: { products: [] as (typeof coal)[] } },
  )
  act(() => void result.current.chat.ingest(LOG, MODIFIED))
  expect(result.current.journal.flips).toHaveLength(0)
  rerender({ products: [coal] })
  act(() => void result.current.chat.ingest(LOG, MODIFIED))
  expect(result.current.journal.flips).toHaveLength(1)
})

test('the panel imports a picked file', async () => {
  const onImport = vi.fn()
  render(<ChatLogPanel watching={null} activity={[]} onWatch={vi.fn()} onStop={vi.fn()} onImport={onImport} />)
  const file = new File([LOG], 'latest.log', { type: 'text/plain' })
  fireEvent.change(screen.getByLabelText('Log file'), { target: { files: [file] } })
  await waitFor(() => expect(onImport).toHaveBeenCalledWith(file))
  expect(screen.getAllByText(/latest\.log/, { selector: 'code' })).toHaveLength(2)
})

test('the panel shows recent activity', () => {
  render(
    <ChatLogPanel
      watching="latest.log"
      activity={[{ at: MODIFIED, text: 'buy setup · 64x Coal', ok: true }]}
      onWatch={vi.fn()}
      onStop={vi.fn()}
      onImport={vi.fn()}
    />,
  )
  expect(screen.getByText(/buy setup · 64x Coal/)).toBeInTheDocument()
  expect(screen.getByText('● watching latest.log')).toBeInTheDocument()
})
