import { describe, expect, it, vi } from 'vitest'
import * as releaseChannel from '../release-channel.mjs'
import {
  SEMVER_SOURCE,
  assertReleaseVersion,
  compareSemver,
  parseReleaseChannel,
} from '../release-channel.mjs'

describe('parseReleaseChannel', () => {
  it('默认使用 latest，并接受显式 latest 与 beta', () => {
    expect(parseReleaseChannel([])).toBe('latest')
    expect(parseReleaseChannel(['--channel', 'latest'])).toBe('latest')
    expect(parseReleaseChannel(['--publish', '--channel', 'beta'])).toBe('beta')
  })

  it('拒绝非法通道与缺失通道值', () => {
    expect(() => parseReleaseChannel(['--channel', 'next'])).toThrow(/latest.*beta|beta.*latest/)
    expect(() => parseReleaseChannel(['--channel'])).toThrow(/--channel/)
    expect(() => parseReleaseChannel(['--channel', '--publish'])).toThrow(/--channel/)
  })
})

describe('waitForDistTag', () => {
  it('npm 元数据延迟时重试到目标版本可见', () => {
    expect(releaseChannel.waitForDistTag).toBeTypeOf('function')
    const versions = ['1.0.0', '1.0.0', '1.1.0-beta.1']
    const readVersion = vi.fn(() => versions.shift() ?? '')
    const sleep = vi.fn()

    expect(releaseChannel.waitForDistTag({
      expectedVersion: '1.1.0-beta.1',
      readVersion,
      sleep,
      maxAttempts: 4,
    })).toBe(true)
    expect(readVersion).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
  })

  it('超过重试次数后返回失败且不额外等待', () => {
    const readVersion = vi.fn(() => '1.0.0')
    const sleep = vi.fn()

    expect(releaseChannel.waitForDistTag({
      expectedVersion: '1.1.0-beta.1',
      readVersion,
      sleep,
      maxAttempts: 3,
    })).toBe(false)
    expect(readVersion).toHaveBeenCalledTimes(3)
    expect(sleep).toHaveBeenCalledTimes(2)
  })
})

describe('assertReleaseVersion', () => {
  it('latest 只接受正式版', () => {
    expect(() => assertReleaseVersion({
      packageName: '@easemob-community/uikit-im',
      version: '3.14.1',
      channel: 'latest',
    })).not.toThrow()
    expect(() => assertReleaseVersion({
      packageName: '@easemob-community/uikit-im',
      version: '3.14.1-beta.1',
      channel: 'latest',
    })).toThrow(/uikit-im.*3\.14\.1-beta\.1.*latest.*3\.14\.1/s)
  })

  it('beta 只接受 beta.N prerelease', () => {
    expect(() => assertReleaseVersion({
      packageName: '@easemob-community/uikit-im',
      version: '3.14.1-beta.1',
      channel: 'beta',
    })).not.toThrow()
    for (const version of ['3.14.1', '3.14.1-rc.1']) {
      expect(() => assertReleaseVersion({
        packageName: '@easemob-community/uikit-im',
        version,
        channel: 'beta',
      })).toThrow(/uikit-im.*beta.*3\.14\.1-beta\.1/s)
    }
  })
})

describe('semver', () => {
  it('按 SemVer 规则比较核心版本与 prerelease', () => {
    expect(compareSemver('3.14.1-beta.10', '3.14.1-beta.2')).toBeGreaterThan(0)
    expect(compareSemver('3.14.1', '3.14.1-beta.1')).toBeGreaterThan(0)
    expect(compareSemver('3.14.1-beta.1', '3.14.0')).toBeGreaterThan(0)
    expect(compareSemver('3.14.1-beta.1', '3.14.1-beta.1')).toBe(0)
  })

  it('支持 CHANGELOG 的正式版与 prerelease 标题', () => {
    const headingRe = new RegExp(`^## (@easemob-community/uikit-im )?(${SEMVER_SOURCE}) \\(2026-12-02\\)$`, 'i')
    expect(headingRe.test('## @easemob-community/uikit-im 3.14.1 (2026-12-02)')).toBe(true)
    expect(headingRe.test('## @easemob-community/uikit-im 3.14.1-beta.1 (2026-12-02)')).toBe(true)
    expect(headingRe.test('## @easemob-community/uikit-im 3.14.1-beta.1+build.1 (2026-12-02)')).toBe(false)
  })
})
