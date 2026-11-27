# Mention 工具

## filterActiveMentions

```ts
import { filterActiveMentions } from '@easemob-community/uikit-im'

const active = filterActiveMentions(text, mentionList)
```

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `text` | `string` | 待发送输入文本 |
| `mentionList` | `MentionContact[]` | 输入过程中记录的提及联系人 |

返回仍真实出现在文本中的 `MentionContact[]`。发送前使用它清理已经删除的 @ 文本，避免失效联系人进入 `ext.em_at_list`。

匹配会排除 `@张三丰` 中的 `@张三` 前缀误判，也会排除 `@@张三`。全员项同样按其实际 label 匹配，删除 `@所有人` 文本后不会保留全员标记。

## createMentionAllContact

```ts
import { createMentionAllContact } from '@easemob-community/uikit-im'

const all = createMentionAllContact('所有人')
// { userId: 'All', name: '所有人', isAll: true }
```

创建可传给 `appendMention` 或放入 `config.input.mention.contacts` 的全员项。`MentionContact.isAll` 是显式特殊标记，普通联系人无需传入。

## resolveMentionAtList

```ts
const atList = resolveMentionAtList(activeMentions)
```

将过滤后的 mention 项转换为 `ext.em_at_list`：

- 空列表返回 `undefined`。
- 普通成员返回用户 ID 数组。
- 存在 `isAll` 项时返回 `'All'`，并优先于普通成员。

## MENTION_ALL / isMentionAllValue

`MENTION_ALL` 是默认上行全员标记 `'All'`。`isMentionAllValue(value)` 用于识别接收消息中的全员标记，兼容 `All`、`ALL`、`all`；数组、普通字符串和其他类型返回 `false`。

```ts
import { MENTION_ALL, isMentionAllValue } from '@easemob-community/uikit-im'

isMentionAllValue(message.ext?.em_at_list)
// message.ext?.em_at_list === MENTION_ALL 时为 true
```
