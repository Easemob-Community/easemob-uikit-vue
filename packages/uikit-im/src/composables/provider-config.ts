import type { CoreUIKitInitConfig } from '@easemob-community/uikit-core'

export function resolveSdkConfig(config: CoreUIKitInitConfig): CoreUIKitInitConfig {
  return {
    ...config,
    adapterConfig: {
      enableSyncData: ['conversation', 'contact', 'group'],
      deleteConversationOnGroupDestroyed: false,
      ...config.adapterConfig,
    },
  }
}
