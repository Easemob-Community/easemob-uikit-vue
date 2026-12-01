# 群会话被其他成员删除问题：日志分析、根因定位与修复建议

> 日期：2026-12-01
> 问题角色：A=`pfh`，B=`pfh2`
> 环境：`easemob-demo/support-ngi`（`ngi-a1.easemob.com`）
> SDK 源码：`/Users/neohuang/Desktop/WorkCommonUse/SDK/websdk2`
>
> 日志素材：
>
> 1. 第一次复现：`easemob-uikit-im-logs-2026-12-01T02-49-23.log`（A=`pfh` 为受害端，群 `332078701936641`）。
> 2. 第二次复现：`easemob-uikit-im-logs-2026-12-01T03-00-05.log`（A=`pfh` 为删除操作端，群 `332079388753921`）。
> 3. 第二次复现：`easemob-uikit-im-logs-2026-12-01T03-00-20.log`（B=`pfh2` 为受害端，含 SDK 原始报文日志）。

## 1. 结论摘要

**已确认存在两层问题：**

1. **跨用户投递真实发生**：第二次双端复现中，A=`pfh` 删除自己的群会话后，B=`pfh2` 的 SDK 收到了 `from:"pfh"`、`op:"del"` 的 `conv` 原始通知。服务端为什么把 A 的会话私有操作投递给 B，需要服务端继续排查投递范围和协议语义。
2. **SDK 缺少必须有的身份防线**：会话类多设备事件在归一化阶段没有校验操作者是否属于当前登录用户，导致其他用户的会话删除事件被当作当前用户的多设备删除事件处理，并先清理当前用户的 SDK 会话缓存。

UIKit 的会话删除入口本身没有调用“解散群”“退出群”或“删除其他用户会话”的 API。受害端 UIKit 是在 SDK 已删除会话缓存、已派发会话列表更新之后，继续消费 `CONVERSATION_DELETED` 并更新自己的 store，因此不是本次问题的首要根因。

即使服务端修复异常投递，SDK 仍应补齐操作者身份校验，防止任何不属于当前用户的多设备事件修改本地缓存。

### 责任边界

| 层级 | 结论 |
| --- | --- |
| 服务端/事件投递 | 已确认 A 的 `conv/del` 原始通知被投递到 B。为何发生跨用户投递、是否符合协议预期，需服务端结合投递链路继续定位。 |
| SDK | 客户端直接根因。缺少会话多设备事件的操作者身份校验，并在事件对外派发前删除当前用户缓存。 |
| UIKit | 非首要根因。存在事件日志字段不足、完全信任 SDK 事件的防御性改进空间，但单独在 UIKit 过滤无法根治。 |

## 2. 问题现象与预期行为

### 复现场景

1. A 与 B 均为同一群组成员。
2. A 正在查看该群会话。
3. B 在自己的会话列表中删除该群会话。
4. A 没有执行删除、退群或解散群操作。

### 实际行为

A 的会话列表同步删除该群会话；由于该会话正是 A 当前打开的会话，A 的当前会话状态也被清空。

### 预期行为

删除会话是**当前用户自己的会话管理操作**：

- B 删除后，只影响 B 的会话列表，以及按产品契约同步的 B 本人其他设备。
- A 的会话列表、当前打开会话和本地会话缓存均不应受到影响。
- 只有退群、被移出群、解散群等独立群生命周期事件，才应触发其他成员的相应处理。

## 3. 日志证据与双端对账

### 3.1 第一次复现：B 删除，A=`pfh` 受害

以下时间均来自 A 端日志 `easemob-uikit-im-logs-2026-12-01T02-49-23.log`。

| 时间 | 关键日志 | 说明 |
| --- | --- | --- |
| 10:49:10.599 | `onConversationListUpdate`，`count:513`，`removed:0` | B 删除前，A 的会话总数为 513，目标群仍存在。 |
| 10:49:10.676 | `onMessage`，`from:pfh2`，`conversationId:332078701936641` | A 正常收到 B 发送的群消息，说明双方确实处于同一群会话。 |
| 10:49:18.496 | `onConversationListUpdate`，`count:512`，`removed:1` | A 的 SDK 会话快照已删除一个会话。此时 UIKit 尚未记录到多设备删除事件。 |
| 10:49:18.496 | 会话列表示例中目标群消失 | 原先示例中的 `332078701936641` 已被其他群会话替代。 |
| 10:49:18.525 | `ConversationReconciler`：`id:null`，补调 `domain.leave` | 被删除的是 A 当前打开的群会话，当前会话状态开始被清理。 |
| 10:49:18.525 | `SDK resetCurrentConversation 完成` | SDK 当前会话被重置为 `null`。 |
| 10:49:18.657 | `onMultiDeviceConversation`，`operation:CONVERSATION_DELETED` | UIKit 随后才收到多设备删除事件。 |

### 最关键的时序结论

```text
SDK 会话缓存发生变化、onConversationListUpdate(removed=1)
    ↓ 约 161 ms
UIKit 收到 onMultiDeviceConversation(CONVERSATION_DELETED)
```

这与 SDK 源码行为一致：SDK 内部先消费多设备删除事件、清理缓存并派发会话列表更新，然后业务层才消费公开的多设备事件。

因此，**只在 UIKit 的 `onMultiDeviceConversation` 中增加身份过滤，无法撤销此前已经发生的 SDK 缓存删除和列表更新。**

### 3.2 第二次复现：A=`pfh` 删除，B=`pfh2` 受害

第二次复现交换了操作端和受害端，并同时导出双端日志：

- 操作端 A：`easemob-uikit-im-logs-2026-12-01T03-00-05.log`
- 受害端 B：`easemob-uikit-im-logs-2026-12-01T03-00-20.log`
- 群会话 ID：`332079388753921`

| 时间 | 端 | 关键日志 | 对账结论 |
| --- | --- | --- | --- |
| 10:59:49.033 | A | `onConversationListUpdate`，`count:513`，目标群存在 | 删除前 A 端状态正常。 |
| 10:59:49.374 | B | `onConversationListUpdate`，`count:314`，目标群存在 | 删除前 B 端状态正常。 |
| 10:59:57.378 | A | `count:513→512`，`removed:1` | A 删除自己的会话，本地列表正常减少。 |
| 10:59:57.759 | B | SDK 解出原始 `conv` 通知：`op:"del"`、`from:"pfh"`、`id:"332079388753921"` | **B 明确收到了 A 的会话删除通知。** |
| 10:59:57.777 | B | `count:314→313`，`removed:1` | B 的 SDK 会话缓存随后误删目标群。 |
| 10:59:57.831 | B | `onMultiDeviceConversation / CONVERSATION_DELETED` | UIKit 继续消费该事件。 |

B 端原始报文日志为：

```json
{
  "type": "conv",
  "data": {
    "op": "del",
    "res": "webim_web_1795165234933",
    "isDeleteRoam": false,
    "from": "pfh",
    "id": "332079388753921",
    "type": "groupchat",
    "ts": 1796093997359
  }
}
```

第二次复现同时证明：

1. `from` 在 `conv/del` 中确实标识删除操作者；本例为 A=`pfh`，不是接收端 B=`pfh2`。
2. A 的会话删除通知实际投递到了 B，跨用户投递不是推测。
3. B 的 SDK 没有因为 `from !== 当前用户` 而拒绝事件，反而删除缓存并继续向 UIKit 派发。
4. A 端没有记录到 `onMultiDeviceConversation`，符合操作端本设备回显被过滤的既有逻辑；B 端则完整出现“原始通知 → 缓存删除 → UIKit 事件”的异常链路。

## 4. 源码调用链与定位

### 4.1 B 端正常删除会话的 UIKit 调用链

B 在会话列表点击删除后，UIKit 走以下链路：

```text
conversation-list.vue 删除确认
  → useConversation().deleteConversation(id, deleteRoamingMessages)
  → domains.conversation.remove(id, type, deleteRoamingMessages)
  → chatManager.deleteConversation(...)
  → DELETE /{org}/{app}/user/{B}/user_channel?resource={B的设备资源}
```

相关代码：

- `packages/uikit-im/src/modules/conversation/conversation-list.vue:563`
- `packages/uikit-im/src/composables/use-conversation.ts:279`
- `packages/uikit-sdk-websdk5/src/domain/conversation-domain.ts:202`
- `/Users/neohuang/Desktop/WorkCommonUse/SDK/websdk2/src/rest/conversation-management.ts:425`

REST 请求路径中的用户身份来自当前 SDK 登录上下文，请求体为：

```ts
{
  channel: conversationId,
  type: conversationType,
  delete_roam: deleteRoamingMessages,
}
```

该链路表达的是“删除 B 自己的会话”，没有传入 A 的用户 ID，也不是群解散或退群 API。

### 4.2 SDK 归一化阶段未校验操作者身份

SDK 会话事件入口：

`/Users/neohuang/Desktop/WorkCommonUse/SDK/websdk2/src/protocol/msync/multi-device-normalizer.ts:415`

当前 `normalizeMultiDeviceConversationEvent` 的主要处理为：

1. 排除消息置顶/取消置顶操作。
2. 根据 `res` 等字段解析设备 ID。
3. 仅过滤同设备回显。
4. 解析会话 ID、会话类型和操作类型。
5. 将 `from` 映射为公开事件的 `operatorId`。
6. 返回事件，没有比较 `from` 与 `context.userId`。

关键位置：

- 同设备过滤：`multi-device-normalizer.ts:431`
- 操作者映射：`multi-device-normalizer.ts:462`
- 返回事件：`multi-device-normalizer.ts:453`

也就是说，当前逻辑可以表达“这是谁的操作”，却没有利用该字段判断“这是否是当前用户自己的多设备操作”。

作为对照，联系人多设备事件在 `multi-device-normalizer.ts:290` 附近会检查目标用户是否等于 `context.userId`，不满足时直接返回 `null`。会话事件缺少同等级别的身份边界。

### 4.3 SDK 在业务层收到事件前先删除缓存

`/Users/neohuang/Desktop/WorkCommonUse/SDK/websdk2/src/chat-client.ts:1451`

`handleMultiDeviceConversationEvent` 对 `CONVERSATION_DELETED` 的处理为：

```text
cacheManager.deleteConversation(...)
  → flushPending()
  → emitConversationListUpdate('local')
```

对应代码位于 `chat-client.ts:1457-1466`。

因此，一个不属于 A 的删除事件一旦被 SDK 接受，影响的不只是 UIKit 当前界面，还包括：

- SDK 内存会话缓存；
- SDK 持久化缓存；
- 会话列表事件；
- 当前会话状态；
- 后续依赖 SDK 快照的刷新和恢复逻辑。

### 4.4 UIKit 只是继续消费已接受的 SDK 事件

`packages/uikit-sdk-websdk5/src/event/chat-events.ts:768`

UIKit 当前对删除事件的处理为：

```ts
case 'CONVERSATION_DELETED':
  stores.conversation.deleteConversation(conversationId)
  break
```

位于 `chat-events.ts:781-783`。

该逻辑符合“同一用户其他设备删除会话后，本设备同步删除”的公开契约，但前提是 SDK 只派发属于当前用户的多设备事件。本次问题正是这个前提被 SDK 破坏。

## 5. 为什么不能只在 UIKit 修复

仅在 UIKit 增加以下判断：

```ts
if (event.operatorId && event.operatorId !== currentUserId)
  return
```

可以阻止 UIKit 第二次删除自己的 store，但不能解决：

1. SDK 已提前删除 A 的会话缓存。
2. SDK 已提前触发 `onConversationListUpdate(removed=1)`。
3. UIKit 的会话列表事件处理器可能已经根据 SDK 快照移除了会话。
4. 当前会话可能已经被重置。
5. 后续刷新仍可能从 SDK 缓存得到缺失状态。

所以 UIKit 过滤只能作为辅助防御和诊断手段，**根治必须落在 SDK 接受事件、修改缓存之前。**

## 6. SDK 修复建议

### 6.1 推荐修复点

在 `normalizeMultiDeviceConversationEvent` 中，完成 `from` 的解析后、返回事件前增加操作者身份校验：

```ts
const operatorId = toNonEmptyString(input.from)

if (operatorId && operatorId !== context.userId) {
  logger.warn('Discarded MultiDevice conversation event from another user', {
    operation: input.operation,
    conversationId: input.id,
    operatorId,
    currentUserId: context.userId,
  })
  return null
}
```

随后复用已解析的 `operatorId` 构造公开事件，避免重复解析。

### 6.2 修复后的硬性结果

当 A 收到由 B 发起的会话私有操作时：

- 不归一化为 A 的 `onMultiDeviceConversation`；
- 不进入 `handleMultiDeviceConversationEvent`；
- 不修改 A 的 `conversationMap`、`sessionListMap` 和持久化缓存；
- 不触发 A 的会话删除补丁；
- 不清空 A 当前打开的会话；
- 保留 warn 日志，便于继续追查服务端投递原因。

### 6.3 兼容性注意事项

建议采用“**字段存在且明确不同时拒绝**”而不是“字段缺失也拒绝”：

- `from` 存在且等于当前用户：保留现有同用户多设备同步。
- `from` 存在且等于其他用户：拒绝。
- `from` 缺失：暂时保留现有行为，避免未知旧协议或多端事件被一刀切阻断；同时通过真实报文确认是否允许缺失。

第二次复现的真实 `conv/del` 报文已经确认：`from` 表示删除操作者，且可能与接收端当前用户不同，因此删除事件应按上述规则过滤。扩展到 `top/not_top/mark` 时，仍应使用对应真实报文核对 `from` 的语义，避免把单聊对端等其他角色误认为操作者。消息 `pin/pin_delete` 已在会话归一化之前分流，不应把“其他成员置顶群消息”的合法事件误伤为会话私有操作。

## 7. 测试建议

### 7.1 SDK 单元测试

建议在 `tests/unit/multi-device/multi-device-conversation.test.ts` 增加或调整以下用例：

| 用例 | 输入 | 预期 |
| --- | --- | --- |
| 跨用户删除 | 当前用户 `alice`，事件 `from=bob`、`op=del` | 返回 `null`。 |
| 同用户异端删除 | 当前用户 `alice`，事件 `from=alice`，设备与当前不同 | 正常返回 `CONVERSATION_DELETED`。 |
| 同设备回显 | `from=alice` 且设备相同 | 仍返回 `null`，保持原有过滤。 |
| 操作者缺失 | `from` 缺失 | 按既定兼容策略处理，并固定测试契约。 |
| 其他会话私有操作 | `top/not_top/mark` 的 `from` 为其他用户 | 不按当前用户多设备操作接受。 |
| 群消息置顶 | 其他成员执行消息 `pin` | 仍走 `onPinnedMessageChanged`，不受会话身份过滤影响。 |

现有部分测试使用“当前用户 `alice`、会话事件 `from=bob`”并期待事件成功映射。实施时应先核对该 fixture 是否误把跨用户事件当成合法多设备事件，避免测试继续固化本次缺陷。

### 7.2 SDK 集成测试

在 codec → MessageReceiver → ChatClient → CacheManager 真实链路中验证：

1. 预置 A 的目标群会话及持久化缓存。
2. 注入 `from=B` 的 `conv/del` 报文。
3. 断言不派发 A 的 `onMultiDeviceConversation(CONVERSATION_DELETED)`。
4. 断言不触发目标会话的 `removed` 补丁。
5. 断言内存双缓存及重载后的持久化缓存仍包含目标会话。
6. 再注入 `from=A`、其他设备的同类报文，断言正常删除，防止修复过度。

### 7.3 真实双账号验收

| 场景 | 预期 |
| --- | --- |
| B 删除群会话，A 停留在会话列表 | A 列表不变。 |
| B 删除群会话，A 正在查看该群 | A 聊天页和当前会话不变。 |
| B 删除单聊会话，A 为单聊对端 | A 会话不受影响。 |
| A 在自己的另一台设备删除会话 | A 当前设备按原契约同步删除。 |
| B 删除会话后发送新群消息 | A 正常收消息，不发生异常会话重建或当前页跳变。 |
| 群解散、退群、被移出群 | 各自既有群生命周期清理逻辑不受影响。 |

验收时同时检查 UI、SDK 内存缓存和刷新后的持久化状态，不能只看列表是否暂时恢复。

## 8. UIKit 辅助改进建议

以下事项可与 SDK 修复并行，但不替代 SDK 根因修复。

### 8.1 补全事件日志

当前 UIKit 只记录：

```ts
{ operation: event.operation }
```

建议至少补充：

- `conversationId`
- `conversationType`
- `operatorId`
- `deviceId`
- `timestamp`
- `currentUserId`

这样才能直接从导出日志确认“谁在哪台设备上，对哪个会话执行了什么操作”，无需依赖下一轮抓包。

### 8.2 增加防御性判断与告警

UIKit 可在消费会话多设备事件前，对“`operatorId` 明确存在且不等于当前用户”的事件记录 warn 并忽略，避免 UI store 被二次修改。

但必须保留以下认知：该防御无法改变 SDK 已先行清理缓存的事实，不能作为正式根因修复或验收通过的依据。

## 9. 后续联调所需证据

双端日志和 B 端原始 `conv/del` 报文已经取得，跨用户投递与 SDK 误消费均已有直接证据。后续主要由服务端结合以下信息排查投递原因：

1. 第二次复现时间窗口：`2026-12-01 10:59:57`。
2. 操作者：`pfh`；异常接收者：`pfh2`。
3. 群会话：`332079388753921`。
4. 原始通知：`type=conv`、`op=del`、`from=pfh`、`res=webim_web_1795165234933`、`ts=1796093997359`。
5. B 端同步游标：`nextKey=1625770523285783017`，队列：`flink@1577278019507063529`。
6. 双端日志文件及本报告中的双端时间线。

服务端重点核对：

- 为什么 A 的会话私有删除通知会进入 B 的同步队列。
- 结合 A 端设备信息核对 `res` 的来源，并确认服务端是否未按“操作者本人其他设备”限定接收范围。
- 是否把会话删除通知与群消息或群生命周期通知混用了分发范围。
- 这是服务端路由缺陷、协议设计如此，还是特定环境配置导致；无论结论如何，SDK 的身份过滤都应保留。

## 10. 推荐处理顺序

1. **服务端根据双端原始证据排查跨用户投递链路**，明确并收敛 `conv/del` 的接收范围。
2. **SDK 先补跨用户回归测试**，复现“B 收到 A 的 `conv/del` 后缓存被删”。
3. **SDK 在归一化阶段增加操作者身份校验**，在缓存修改前拒绝不属于当前用户的事件；该防线不依赖服务端修复才实施。
4. 运行 SDK 单元、集成和真实双账号测试，确认同用户多设备同步没有回归。
5. UIKit 补充事件诊断日志和可选防御性判断。
6. 发布包含 SDK 根因修复的版本后，UIKit 升级依赖并完成最终双端验收。

---

**最终定性：双端日志已证明“跨用户投递”和“SDK 未校验操作者并误删缓存”两个事实。服务端应排查投递范围，SDK 必须补齐事件身份边界；UIKit 只能加强防御与可观测性，不能用 UIKit 单点过滤替代上述修复。**
