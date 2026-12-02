const NUMERIC_SOURCE = String.raw`(?:0|[1-9]\d*)`
const CORE_SOURCE = String.raw`${NUMERIC_SOURCE}\.${NUMERIC_SOURCE}\.${NUMERIC_SOURCE}`
const PRERELEASE_SOURCE = String.raw`[0-9A-Z-]+(?:\.[0-9A-Z-]+)*`

export const SEMVER_SOURCE = String.raw`${CORE_SOURCE}(?:-${PRERELEASE_SOURCE})?`

const SEMVER_RE = new RegExp(`^(${CORE_SOURCE})(?:-(${PRERELEASE_SOURCE}))?$`, 'i')
const STABLE_RE = new RegExp(`^${CORE_SOURCE}$`)
const BETA_RE = new RegExp(`^${CORE_SOURCE}-beta\\.${NUMERIC_SOURCE}$`)

function parseSemver(version) {
  const match = SEMVER_RE.exec(version)
  if (!match)
    throw new Error(`非法 SemVer 版本号：${version}`)
  const prerelease = match[2]?.split('.') ?? []
  if (prerelease.some(id => /^\d+$/.test(id) && id.length > 1 && id.startsWith('0')))
    throw new Error(`SemVer prerelease 数字标识符不得包含前导零：${version}`)
  return { core: match[1].split('.'), prerelease }
}

function compareNumericStrings(a, b) {
  if (a.length !== b.length)
    return a.length < b.length ? -1 : 1
  if (a === b)
    return 0
  return a < b ? -1 : 1
}

export function compareSemver(a, b) {
  const left = parseSemver(a)
  const right = parseSemver(b)
  for (let i = 0; i < 3; i++) {
    const result = compareNumericStrings(left.core[i], right.core[i])
    if (result !== 0)
      return result
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    if (left.prerelease.length === right.prerelease.length)
      return 0
    return left.prerelease.length === 0 ? 1 : -1
  }
  const length = Math.max(left.prerelease.length, right.prerelease.length)
  for (let i = 0; i < length; i++) {
    if (left.prerelease[i] === undefined || right.prerelease[i] === undefined)
      return left.prerelease[i] === undefined ? -1 : 1
    const leftId = left.prerelease[i]
    const rightId = right.prerelease[i]
    if (leftId === rightId)
      continue
    const leftNumeric = /^\d+$/.test(leftId)
    const rightNumeric = /^\d+$/.test(rightId)
    if (leftNumeric && rightNumeric)
      return compareNumericStrings(leftId, rightId)
    if (leftNumeric !== rightNumeric)
      return leftNumeric ? -1 : 1
    return leftId < rightId ? -1 : 1
  }
  return 0
}

export function parseReleaseChannel(args) {
  const index = args.indexOf('--channel')
  if (index < 0)
    return 'latest'
  const channel = args[index + 1]
  if (!channel || channel.startsWith('--'))
    throw new Error('--channel 缺少值；可选值为 latest 或 beta')
  if (channel !== 'latest' && channel !== 'beta')
    throw new Error(`非法发布通道：${channel}；可选值为 latest 或 beta`)
  return channel
}

export function waitForDistTag({ expectedVersion, readVersion, sleep, maxAttempts = 12, onRetry }) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (readVersion() === expectedVersion)
      return true
    if (attempt < maxAttempts) {
      onRetry?.(attempt)
      sleep()
    }
  }
  return false
}

export function assertReleaseVersion({ packageName, version, channel }) {
  const valid = channel === 'latest' ? STABLE_RE.test(version) : BETA_RE.test(version)
  if (valid)
    return
  const expected = channel === 'latest' ? '3.14.1' : '3.14.1-beta.1'
  throw new Error(`${packageName}@${version} 不能发布到 ${channel} 通道；该通道要求形如 ${expected} 的版本`)
}
