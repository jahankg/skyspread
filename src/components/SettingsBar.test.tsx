import { fireEvent, render, screen } from '@testing-library/react'
import { SettingsBar } from './SettingsBar'
import { DEFAULT_SETTINGS } from '../lib/score'

function setup() {
  const onChange = vi.fn()
  render(<SettingsBar settings={DEFAULT_SETTINGS} onChange={onChange} />)
  return onChange
}

test('accepts shorthand budgets on blur', () => {
  const onChange = setup()
  const input = screen.getByLabelText('Budget')
  fireEvent.change(input, { target: { value: '250m' } })
  fireEvent.blur(input)
  expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, budget: 250_000_000 })
})

test('reverts a bad budget instead of saving it', () => {
  const onChange = setup()
  const input = screen.getByLabelText('Budget')
  fireEvent.change(input, { target: { value: 'lots' } })
  fireEvent.blur(input)
  expect(onChange).not.toHaveBeenCalled()
  expect(input).toHaveValue('10M')
})

test('changes tax', () => {
  const onChange = setup()
  fireEvent.change(screen.getByLabelText('Tax'), { target: { value: '0.01' } })
  expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, tax: 0.01 })
})

test('clamps volume share to 1-100%', () => {
  const onChange = setup()
  fireEvent.change(screen.getByLabelText('Volume share percent'), { target: { value: '400' } })
  expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, share: 1 })
})

test('changes how strongly volume is favored', () => {
  const onChange = setup()
  fireEvent.change(screen.getByLabelText('Favor volume'), { target: { value: '1500' } })
  expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, liquidity: 1500 })
})

test('changes how often you check your orders', () => {
  const onChange = setup()
  fireEvent.change(screen.getByLabelText('Check orders every'), { target: { value: '15' } })
  expect(onChange).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, relistMinutes: 15 })
})
