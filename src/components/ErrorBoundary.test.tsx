import { fireEvent, render, screen } from '@testing-library/react'
import { ErrorBoundary } from './ErrorBoundary'

function Boom({ explode }: { explode: boolean }) {
  if (explode) throw new Error('kaboom')
  return <p>fine</p>
}

const fallback = (e: Error, reset: () => void) => <button onClick={reset}>{e.message}</button>

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}))
afterEach(() => vi.restoreAllMocks())

test('renders the fallback instead of crashing', () => {
  render(
    <ErrorBoundary fallback={fallback}>
      <Boom explode />
    </ErrorBoundary>,
  )
  expect(screen.getByText('kaboom')).toBeInTheDocument()
})

test('recovers when the reset key changes', () => {
  const { rerender } = render(
    <ErrorBoundary fallback={fallback} resetKey="a">
      <Boom explode />
    </ErrorBoundary>,
  )
  rerender(
    <ErrorBoundary fallback={fallback} resetKey="b">
      <Boom explode={false} />
    </ErrorBoundary>,
  )
  expect(screen.getByText('fine')).toBeInTheDocument()
})

test('reset button retries', () => {
  let explode = true
  const Flaky = () => <Boom explode={explode} />
  render(
    <ErrorBoundary fallback={fallback}>
      <Flaky />
    </ErrorBoundary>,
  )
  explode = false
  fireEvent.click(screen.getByText('kaboom'))
  expect(screen.getByText('fine')).toBeInTheDocument()
})
