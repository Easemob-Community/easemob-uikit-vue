<script setup lang="ts">
import { ref } from 'vue'
import { EmIcon, useClient } from '@easemob-community/uikit-im'
import { demoPresetUsers, demoSdkVersion, sdkIsHttpDNS, setDemoSdkVersion, setSdkIsHttpDNS } from './composables/use-demo-settings'
import type { DemoPresetUser, DemoSdkVersion } from './composables/use-demo-settings'
import { buildDemoSdkInitConfig, demoLogin, isWebim4Mode } from './composables/use-demo-sdk-adapter'

const emit = defineEmits<{
  (e: 'login-success'): void
}>()

/** SDK 版本选项（切换后 setDemoSdkVersion 内自动整页刷新） */
const sdkVersionOptions: { value: DemoSdkVersion, label: string }[] = [
  { value: 'websdk5', label: '5.x websdk5' },
  { value: 'webim4', label: '4.x webim4' },
]

const { init, login } = useClient()

// 从 localStorage 恢复历史配置
const savedConfig = (() => {
  try {
    const raw = localStorage.getItem('uikit_demo_login_config')
    return raw ? JSON.parse(raw) : null
  }
  catch {
    return null
  }
})()

const sdkAppKey = ref(savedConfig?.appKey || 'easemob-demo#support-ngi')
const sdkApiUrl = ref(savedConfig?.apiUrl || '')
const sdkDebug = ref(savedConfig?.debug || false)
const loginUser = ref(savedConfig?.user || '')
const loginPassword = ref(savedConfig?.password || '')
const loginToken = ref(savedConfig?.token || '')
const loginMode = ref<'password' | 'token'>(savedConfig?.mode || 'password')

/** 密码可见性（默认隐藏） */
const showPassword = ref(false)

const loading = ref(false)
const errorMsg = ref('')

/** 「保存配置」瞬时反馈：点击后 2 秒内显示「已保存」 */
const savedTip = ref(false)
let savedTipTimer: ReturnType<typeof setTimeout> | undefined

/** 保存 AppKey 配置（appKey / apiUrl / debug）到 localStorage，并用新配置重新初始化 SDK，确保 appKey 传入正确 */
async function handleSaveConfig() {
  errorMsg.value = ''
  const existing = (() => {
    try {
      const raw = localStorage.getItem('uikit_demo_login_config')
      return raw ? JSON.parse(raw) : {}
    }
    catch {
      return {}
    }
  })()
  localStorage.setItem('uikit_demo_login_config', JSON.stringify({
    ...existing,
    appKey: sdkAppKey.value,
    apiUrl: sdkApiUrl.value,
    debug: sdkDebug.value,
  }))
  try {
    // 重新初始化：setupAdapter 支持 reinit，保证后续 login 用的是新 appKey
    await init(buildDemoSdkInitConfig({
      appKey: sdkAppKey.value,
      apiUrl: sdkApiUrl.value,
      debug: sdkDebug.value,
    }))
    savedTip.value = true
    clearTimeout(savedTipTimer)
    savedTipTimer = setTimeout(() => {
      savedTip.value = false
    }, 2000)
  }
  catch (err) {
    errorMsg.value = `初始化失败: ${(err as Error).message}`
  }
}

/** 应用预设账号：切到 Token 模式并填入用户 / Token */
function applyPreset(preset: DemoPresetUser) {
  loginUser.value = preset.user
  loginToken.value = preset.token
  loginMode.value = 'token'
  errorMsg.value = ''
}

async function handleLogin() {
  errorMsg.value = ''
  if (!sdkAppKey.value) {
    errorMsg.value = '请输入 AppKey'
    return
  }
  if (!loginUser.value) {
    errorMsg.value = '请输入用户名'
    return
  }
  if (loginMode.value === 'password' && !loginPassword.value) {
    errorMsg.value = '请输入密码'
    return
  }
  if (loginMode.value === 'token' && !loginToken.value) {
    errorMsg.value = '请输入 AccessToken'
    return
  }

  loading.value = true
  try {
    // 初始化 SDK（webim4 模式附带 isHttpDNS 透传给 4.x connection）
    init(buildDemoSdkInitConfig({
      appKey: sdkAppKey.value,
      apiUrl: sdkApiUrl.value,
      debug: sdkDebug.value,
    }))

    const params: { user: string, accessToken?: string, password?: string } = {
      user: loginUser.value,
    }
    if (loginMode.value === 'token' && loginToken.value) {
      params.accessToken = loginToken.value
    }
    else if (loginMode.value === 'password' && loginPassword.value) {
      params.password = loginPassword.value
    }

    // webim4 注入模式下 core 不转发 login，demoLogin 内部直连 webim4Adapter
    await demoLogin(login, params)

    // 登录成功：保存配置到 localStorage
    const configToSave = {
      appKey: sdkAppKey.value,
      apiUrl: sdkApiUrl.value,
      debug: sdkDebug.value,
      user: loginUser.value,
      mode: loginMode.value,
      // 密码和 token 按需保存（token 模式保存 token，密码模式保存密码方便调试）
      ...(loginMode.value === 'token'
        ? { token: loginToken.value }
        : { password: loginPassword.value }),
    }
    localStorage.setItem('uikit_demo_login_config', JSON.stringify(configToSave))

    emit('login-success')
  }
  catch (err) {
    errorMsg.value = `登录失败: ${(err as Error).message}`
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-card">
      <h1 class="login-title">
        UIKit Demo 登录
      </h1>

      <div class="login-form">
        <!-- SDK 版本（切换后自动刷新页面，adapter 实例随 Provider 重建） -->
        <div class="login-field">
          <label class="login-label">SDK 版本</label>
          <div class="login-preset-list">
            <button
              v-for="opt in sdkVersionOptions"
              :key="opt.value"
              type="button"
              class="demo-btn"
              :class="{ 'demo-btn--active': demoSdkVersion === opt.value }"
              :title="demoSdkVersion === opt.value ? '' : '切换后自动刷新页面'"
              @click="setDemoSdkVersion(opt.value)"
            >
              {{ opt.label }}
            </button>
            <label v-if="isWebim4Mode()" class="demo-check" title="自建服务验证时关闭，配合 ApiUrl 透传给 4.x connection">
              <input
                :checked="sdkIsHttpDNS"
                type="checkbox"
                @change="setSdkIsHttpDNS(($event.target as HTMLInputElement).checked)"
              >
              <span>isHttpDNS</span>
            </label>
          </div>
        </div>

        <!-- AppKey -->
        <div class="login-field">
          <label class="login-label">AppKey</label>
          <div class="login-appkey-row">
            <input
              v-model="sdkAppKey"
              placeholder="例如: easemob-demo#support-ngi"
              class="demo-input"
            >
            <button
              type="button"
              class="demo-btn"
              :disabled="!sdkAppKey"
              title="保存 AppKey / ApiUrl / Debug 到本地，刷新后自动恢复"
              @click="handleSaveConfig"
            >
              {{ savedTip ? '已保存' : '保存' }}
            </button>
          </div>
        </div>

        <!-- ApiUrl -->
        <div class="login-field">
          <label class="login-label">ApiUrl (可选)</label>
          <input
            v-model="sdkApiUrl"
            placeholder="默认不填"
            class="demo-input"
          >
        </div>

        <!-- Debug -->
        <div class="login-field login-field--inline">
          <label class="demo-check">
            <input v-model="sdkDebug" type="checkbox">
            <span>开启 Debug</span>
          </label>
        </div>

        <!-- 预设账号 -->
        <div class="login-field">
          <label class="login-label">快捷账号</label>
          <div class="login-preset-list">
            <button
              v-for="preset in demoPresetUsers"
              :key="preset.user"
              type="button"
              class="demo-btn"
              :class="{ 'demo-btn--active': loginUser === preset.user }"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>

        <!-- 用户名 -->
        <div class="login-field">
          <label class="login-label">用户名</label>
          <input
            v-model="loginUser"
            placeholder="请输入用户名"
            class="demo-input"
            @keydown.enter="handleLogin"
          >
        </div>

        <!-- 密码 / Token -->
        <div class="login-field">
          <label class="login-label">
            <span>凭证</span>
            <div class="login-mode-switch">
              <button
                class="demo-btn demo-btn--small"
                :class="{ 'demo-btn--active': loginMode === 'password' }"
                @click="loginMode = 'password'"
              >
                密码
              </button>
              <button
                class="demo-btn demo-btn--small"
                :class="{ 'demo-btn--active': loginMode === 'token' }"
                @click="loginMode = 'token'"
              >
                Token
              </button>
            </div>
          </label>
          <div class="demo-input-wrap" v-if="loginMode === 'password'">
            <input
              v-model="loginPassword"
              :type="showPassword ? 'text' : 'password'"
              placeholder="请输入密码"
              class="demo-input"
              @keydown.enter="handleLogin"
            >
            <button
              type="button"
              class="demo-input__eye"
              :title="showPassword ? '隐藏密码' : '显示密码'"
              @click="showPassword = !showPassword"
            >
              <EmIcon :name="showPassword ? 'eye/slash' : 'eye'" :size="18" />
            </button>
          </div>
          <input
            v-else
            v-model="loginToken"
            placeholder="请输入 AccessToken"
            class="demo-input"
            @keydown.enter="handleLogin"
          >
        </div>

        <!-- 错误提示 -->
        <div v-if="errorMsg" class="login-error">
          {{ errorMsg }}
        </div>

        <!-- 登录按钮 -->
        <button
          class="demo-btn demo-btn--primary login-submit"
          :disabled="loading"
          @click="handleLogin"
        >
          {{ loading ? '登录中...' : '登录' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  width: 100vw;
  background-color: var(--uikit-bg-base, #ffffff);
}

.login-card {
  width: 380px;
  max-width: calc(100vw - 32px);
  padding: 32px;
  border-radius: 12px;
  background-color: var(--uikit-bg-base, #ffffff);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.08);
  border: 1px solid var(--uikit-bg-secondary, #e5e7eb);
}

.login-title {
  margin: 0 0 24px;
  font-size: 20px;
  font-weight: 600;
  text-align: center;
  color: var(--uikit-text-primary, #111827);
}

.login-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.login-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.login-field--inline {
  flex-direction: row;
  align-items: center;
}

.login-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  font-weight: 500;
  color: var(--uikit-text-secondary, #6b7280);
}

.login-mode-switch {
  display: flex;
  gap: 4px;
}

.login-preset-list {
  display: flex;
  gap: 8px;
}

.login-appkey-row {
  display: flex;
  gap: 8px;
}

.login-appkey-row .demo-input {
  flex: 1;
  min-width: 0;
}

.login-appkey-row .demo-btn {
  flex-shrink: 0;
  height: 36px;
}

.login-error {
  padding: 8px 12px;
  border-radius: 6px;
  background-color: #fef2f2;
  color: #ef4444;
  font-size: 13px;
}

.login-submit {
  height: 40px;
  margin-top: 8px;
  font-size: 15px;
  font-weight: 500;
}

.demo-input {
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--uikit-bg-secondary, #e5e7eb);
  border-radius: 6px;
  background-color: var(--uikit-bg-base, #ffffff);
  color: var(--uikit-text-primary, #111827);
  font-size: 14px;
  outline: none;
  transition: border-color 0.2s;
}

.demo-input:focus {
  border-color: var(--uikit-primary-color, hsl(203, 100%, 60%));
}

.demo-input-wrap {
  position: relative;
}

.demo-input-wrap .demo-input {
  padding-right: 40px;
}

.demo-input__eye {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--uikit-text-secondary, #6b7280);
  cursor: pointer;
}

.demo-input__eye:hover {
  color: var(--uikit-primary-color, hsl(203, 100%, 60%));
}

.demo-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 32px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 6px;
  background-color: var(--uikit-bg-secondary, #f3f4f6);
  color: var(--uikit-text-primary, #111827);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.demo-btn:hover {
  opacity: 0.85;
}

.demo-btn--active {
  border-color: var(--uikit-primary-color, hsl(203, 100%, 60%));
  color: var(--uikit-primary-color, hsl(203, 100%, 60%));
}

.demo-btn--small {
  height: 24px;
  padding: 0 8px;
  font-size: 12px;
}

.demo-btn--primary {
  background-color: var(--uikit-primary-color, hsl(203, 100%, 60%));
  color: #ffffff;
  border: none;
}

.demo-btn--primary:hover {
  opacity: 0.9;
}

.demo-btn--primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.demo-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--uikit-text-primary, #111827);
  cursor: pointer;
}
</style>
