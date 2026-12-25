import { describe, expect, it } from 'vitest'
import { dareQuery, readDare } from '../src/dare'

describe('a dare link', () => {
  const link = dareQuery('clip4', 12850)
  it('gives back the city and the score', () => expect(readDare(link)).toEqual({ seed: 'clip4', beat: 12850 }))
  it('drops the score, not the city, when the score is edited', () => {
    expect(readDare(link.replace('12850', '2485000000'))).toEqual({ seed: 'clip4', beat: 0 })
    expect(readDare(link.replace('12850', '12851'))).toEqual({ seed: 'clip4', beat: 0 })
  })
  it('drops the score when the city is edited or the check is missing', () => {
    expect(readDare(link.replace('clip4', 'clip5'))).toEqual({ seed: 'clip5', beat: 0 })
    expect(readDare('?city=clip4&beat=12850')).toEqual({ seed: 'clip4', beat: 0 })
  })
  it('never shows a score that no run can reach', () => expect(readDare(dareQuery('clip4', 2_485_000_000))?.beat).toBe(0))
  it('opens a plain city link, and ignores a broken one', () => {
    expect(readDare('?city=clip4')).toEqual({ seed: 'clip4', beat: 0 })
    expect(readDare('?city=%3Cb%3E&beat=5')).toBeNull()
    expect(readDare('')).toBeNull()
  })
})
