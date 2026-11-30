<script setup lang="ts">
import { ref } from 'vue'
import MessageVirtualList from './message-virtual-list.vue'

interface Row {
  id: string
  label: string
}

const rows = ref<Row[]>(
  Array.from({ length: 200 }, (_, i) => ({
    id: `row_${i}`,
    label: `第 ${i + 1} 行：虚拟列表演示数据`,
  })),
)

let sequence = 1000
function makeRow(index: number): Row {
  const extra = ' 这是一段用于验证真实换行和动态高度的文本。'.repeat(index % 4)
  return { id: `interactive_${index}`, label: `消息 ${index}${extra}` }
}

const interactiveRows = ref<Row[]>(Array.from({ length: 80 }, (_, index) => makeRow(index)))
const interactiveRef = ref<InstanceType<typeof MessageVirtualList>>()

function appendRow() {
  interactiveRows.value = [...interactiveRows.value, makeRow(sequence++)]
  interactiveRef.value?.scrollToBottom()
}

function prependRows() {
  const list = interactiveRef.value?.listRef
  const previous = list ? { top: list.scrollTop, height: list.scrollHeight } : null
  const history = Array.from({ length: 5 }, () => makeRow(sequence++))
  interactiveRows.value = [...history, ...interactiveRows.value]
  if (previous)
    interactiveRef.value?.preserveScrollPosition(previous.top, previous.height)
}

function growFirstRow() {
  interactiveRows.value = interactiveRows.value.map((row, index) => index === 0
    ? { ...row, label: `${row.label} 动态增高内容。`.repeat(4) }
    : row)
}

function trimAt300() {
  const rows = Array.from({ length: Math.max(300, interactiveRows.value.length) }, (_, index) => makeRow(index))
  interactiveRows.value = [...rows, makeRow(sequence++)].slice(-300)
  interactiveRef.value?.scrollToBottom()
}

function scrollToMiddle() {
  const list = interactiveRef.value?.listRef
  if (list)
    list.scrollTop = Math.min(500, Math.max(0, list.scrollHeight - list.clientHeight))
}
</script>

<template>
  <Story title="Modules/MessageVirtualList">
    <Variant title="200 行数据（estimate 60px）">
      <div style="padding: 24px; height: 420px; display: flex;">
        <MessageVirtualList :items="rows" key-field="id" :estimate-height="60" />
      </div>
    </Variant>

    <Variant title="小缓冲区（buffer 2）">
      <div style="padding: 24px; height: 420px; display: flex;">
        <MessageVirtualList :items="rows" key-field="id" :estimate-height="60" :buffer="2" />
      </div>
    </Variant>

    <Variant title="真实文本 / 变高 / 追加 / prepend / 300 条 trim">
      <div style="display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 24px;">
        <button type="button" @click="appendRow">
          追加并置底
        </button>
        <button type="button" @click="prependRows">
          前置 5 条并恢复锚点
        </button>
        <button type="button" @click="growFirstRow">
          首行动态增高
        </button>
        <button type="button" @click="interactiveRef?.scrollToBottom()">
          程序置底
        </button>
        <button type="button" @click="scrollToMiddle">
          外部滚动到 500px
        </button>
        <button type="button" @click="interactiveRef?.scrollToIndex(2)">
          定位到第 3 行
        </button>
        <button type="button" @click="trimAt300">
          300 条封顶后追加
        </button>
      </div>
      <div style="padding: 0 24px 24px; height: 420px; display: flex;">
        <MessageVirtualList
          ref="interactiveRef"
          :items="interactiveRows"
          key-field="id"
          :estimate-height="60"
          :buffer="5"
          :gap="12"
          :padding="16"
        >
          <template #default="{ item }">
            <div style="padding: 10px 12px; border-radius: 8px; background: var(--uikit-bg-secondary); white-space: pre-wrap; overflow-wrap: anywhere;">
              {{ item.label }}
            </div>
          </template>
        </MessageVirtualList>
      </div>
    </Variant>
  </Story>
</template>
