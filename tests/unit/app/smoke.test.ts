import { describe, expect, it } from 'vitest'
import { APP_NAME } from '../../../src/app/constants.ts'

describe('app smoke', () => {
  it('exports APP_NAME', () => {
    expect(APP_NAME).toBe('Gridiron Autochess')
  })
})