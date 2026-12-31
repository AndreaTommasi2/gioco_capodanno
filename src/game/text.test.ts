import { describe, expect, it } from 'vitest'
import { clean, same, similar } from './text'

describe('text', () => {
  it('clean uniforma la forma', () => expect(clean('  una  capra. ')).toBe('Una capra'))
  it('same ignora maiuscole, spazi e accenti', () => {
    expect(same(' Un Caffè!', 'un caffe')).toBe(true)
    expect(same('un caffè', 'due caffè')).toBe(false)
  })
  it.each([
    ['le mutande', 'Mutande'], ['muttande', 'mutande'], ['un cane lupo', 'il lupo cane'],
    ['mutande di cotone', 'delle mutande cotone'], ['mutande cotone bianche', 'mutande di cotone'],
  ])('simili: %s / %s', (a, b) => expect(similar(a, b)).toBe(true))
  it.each([
    ['37 anni', '38 anni'], ['un gatto', 'un cane'], ['calzini di lana', 'mutande di cotone'],
    ['ho perso il treno', 'ho perso il cane'], ['il', 'la'], ['un cane', 'un cane robot che balla il tango'],
  ])('diverse: %s / %s', (a, b) => expect(similar(a, b)).toBe(false))
})
