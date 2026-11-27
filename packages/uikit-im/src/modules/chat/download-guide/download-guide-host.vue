<script setup lang="ts">
import { EmDownloadGuideDialog } from '@easemob-community/uikit-core'
import { closeDownloadGuide, downloadGuideState } from './download-guide-state'

/**
 * 下载引导弹层的全局宿主：随 UIKitProvider 挂载一次，
 * 消费 download-guide-state 单例状态，业务调用点无需关心组件树深度。
 */
</script>

<template>
  <EmDownloadGuideDialog
    :show="downloadGuideState.visible"
    :url="downloadGuideState.url"
    :filename="downloadGuideState.filename"
    @update:show="(v: boolean) => { if (!v) closeDownloadGuide() }"
  />
</template>
