import { act, fireEvent, render, screen } from '@testing-library/react'
import { AlertsMenu, Toasts } from './Alerts'
import { DEFAULT_ALERT_SETTINGS } from '../hooks/useAlerts'
import type { Alert } from '../lib/alerts'

const alert: Alert = {
  key: 'k',
  kind: 'undercut',
  itemId: 'A',
  itemName: 'Apple',
  message: 'Undercut on Apple',
  flipId: 'f',
}

function menu(active: Alert[] = [alert]) {
  const props = {
    active,
    settings: DEFAULT_ALERT_SETTINGS,
    onSettings: vi.fn(),
    onDesktop: vi.fn(),
    onOpenItem: vi.fn(),
  }
  render(<AlertsMenu {...props} />)
  return props
}

describe('AlertsMenu', () => {
  it('shows a count badge and opens on click', () => {
    menu()
    expect(screen.getByLabelText('Alerts')).toHaveTextContent('1')
    fireEvent.click(screen.getByLabelText('Alerts'))
    expect(screen.getByText('Undercut on Apple')).toBeInTheDocument()
  })

  it('jumps to the item and closes', () => {
    const props = menu()
    fireEvent.click(screen.getByLabelText('Alerts'))
    fireEvent.click(screen.getByText('Undercut on Apple'))
    expect(props.onOpenItem).toHaveBeenCalledWith('A')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('edits the margin threshold as a percent', () => {
    const props = menu([])
    fireEvent.click(screen.getByLabelText('Alerts'))
    fireEvent.change(screen.getByLabelText('Watchlist margin threshold'), { target: { value: '8' } })
    expect(props.onSettings).toHaveBeenCalledWith({ ...DEFAULT_ALERT_SETTINGS, minMargin: 0.08 })
  })

  it('closes on outside click', () => {
    menu()
    fireEvent.click(screen.getByLabelText('Alerts'))
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('Toasts', () => {
  it('auto-dismisses after a few seconds', () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(<Toasts toasts={[alert]} onDismiss={onDismiss} onOpenItem={vi.fn()} />)
    expect(screen.getByRole('status')).toHaveTextContent('Undercut on Apple')
    act(() => vi.advanceTimersByTime(8000))
    expect(onDismiss).toHaveBeenCalledWith('k')
    vi.useRealTimers()
  })
})
