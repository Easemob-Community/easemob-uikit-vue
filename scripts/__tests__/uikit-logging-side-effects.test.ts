import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('uikit 日志注册副作用', () => {
  it('源码直连与发布产物均保留 logger-binding', () => {
    const packageJson = JSON.parse(readFileSync(
      new URL('../../packages/uikit-im/package.json', import.meta.url),
      'utf8',
    )) as { sideEffects?: string[] }

    expect(packageJson.sideEffects).toContain('./src/utils/logger-binding.ts')
    expect(packageJson.sideEffects).toContain('./dist/easemob-uikit-im.js')
  })
})
