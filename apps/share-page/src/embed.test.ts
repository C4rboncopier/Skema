import { describe, expect, it } from 'vitest'
import { isEmbed, isSite, PROJECT, readProject } from './embed'

describe('viewer inside a marketplace page', () => {
  it('is on only with ?embed=market', () => {
    expect(isEmbed('?embed=market')).toBe(true)
    expect(isEmbed('?s=AbCdEf123456')).toBe(false)
  })

  it('takes projects only from the website it is built for, and from this computer while developing', () => {
    expect(isSite('https://skema.example', false, 'https://skema.example')).toBe(true)
    expect(isSite('https://skema.example.evil.com', true, 'https://skema.example')).toBe(false)
    expect(isSite('http://localhost:3000', true)).toBe(true)
    expect(isSite('http://localhost:3000', false)).toBe(false)
    expect(isSite('https://skema-web.vercel.app', false, '')).toBe(false)
  })

  it('ignores messages that are not a project', () => {
    expect(readProject(null)).toBeNull()
    expect(readProject('hello')).toBeNull()
    expect(readProject({ type: 'other', document: {} })).toBeNull()
    expect(readProject({ type: PROJECT })).toBeNull()
    expect(
      readProject({ type: PROJECT, title: 'Fire alarm', document: { id: 'x' } }),
    ).toMatchObject({
      title: 'Fire alarm',
      document: { id: 'x' },
      signed_paths: {},
    })
  })
})
