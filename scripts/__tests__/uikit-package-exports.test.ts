import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import viteConfig, * as viteConfigModule from '../../packages/uikit-im/vite.config'

const packageUrl = new URL('../../packages/uikit-im/package.json', import.meta.url)

describe('uikit-im theme 类型产物', () => {
  it('主构建注册复制插件且 exports 指向目标声明', () => {
    const packageJson = JSON.parse(readFileSync(packageUrl, 'utf8')) as {
      exports: Record<string, { types?: string }>
    }
    const plugins = (viteConfig.plugins as unknown[]).flat(Infinity)

    expect(packageJson.exports['./theme'].types).toBe('./dist/theme/index.d.ts')
    expect(plugins.some(plugin => typeof plugin === 'object' && plugin !== null && 'name' in plugin && plugin.name === 'copy-theme-types')).toBe(true)
  })

  it('复制插件将源码声明写入 theme 导出目录', () => {
    expect(viteConfigModule.createThemeTypesPlugin).toBeTypeOf('function')
    const tempDir = mkdtempSync(join(tmpdir(), 'uikit-theme-types-'))
    const sourceDir = join(tempDir, 'src/theme')
    const outDir = join(tempDir, 'dist/theme')
    const declaration = 'export declare const theme: string\n'

    try {
      mkdirSync(sourceDir, { recursive: true })
      writeFileSync(join(sourceDir, 'index.d.ts'), declaration)
      const plugin = viteConfigModule.createThemeTypesPlugin({ sourceDir, outDir })

      plugin.closeBundle()

      expect(readFileSync(join(outDir, 'index.d.ts'), 'utf8')).toBe(declaration)
    }
    finally {
      rmSync(tempDir, { recursive: true, force: true })
    }
  })
})
