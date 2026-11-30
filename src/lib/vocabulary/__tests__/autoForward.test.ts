import { beforeEach, describe, expect, it } from 'vitest'
import { readAutoForwardSeconds, writeAutoForwardSeconds } from '../autoForward'

describe('auto forward wait', () => {
  beforeEach(() => localStorage.clear())

  it('starts at 5 seconds and stays between 2 and 30', () => {
    expect(readAutoForwardSeconds()).toBe(5)
    writeAutoForwardSeconds(9)
    expect(readAutoForwardSeconds()).toBe(9)
    writeAutoForwardSeconds(0)
    expect(readAutoForwardSeconds()).toBe(2)
    writeAutoForwardSeconds(80)
    expect(readAutoForwardSeconds()).toBe(30)
    localStorage.setItem('brain-snack.autoForwardSeconds', 'nope')
    expect(readAutoForwardSeconds()).toBe(5)
  })
})
