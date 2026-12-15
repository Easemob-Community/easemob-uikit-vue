# 单聊与群聊功能指南

接入 Vue UIKit 后，可以在同一套界面里显示单聊和群聊。下面按实际要做的事提供入口。

## 搭建聊天页

1. 按[快速开始](./quickstart)安装 UIKit、注册 SDK 适配器并登录。
2. 将[会话列表](../components/conversation-container)和[聊天页](../components/chat-container#使用方式)放在同一个 `EmUIKitProvider` 内。
3. 选中列表中的单聊或群聊。聊天页会加载所选会话的聊天记录，并显示输入区。

## 改变消息和会话的显示方式

| 想做什么 | 去哪里设置 |
| --- | --- |
| 只显示对方的头像，或显示在线状态点 | [消息头像与在线状态](../components/message-list#头像与在线状态) |
| 将所有消息靠左排列，或调整气泡和间距 | [布局与气泡](../components/message-list#布局与气泡) |
| 让发送时间始终显示或在悬停时显示 | [发送时间与时间分隔线](../components/message-list#时间戳策略建议) |
| 把会话列表的未读数字改成红点 | [会话列表提示](../components/conversation-container#会话列表提示) |
| 隐藏消息旁的已读提示 | [隐藏已读提示](../components/message-list#已读状态可见性) |

## 配置群聊功能

| 想做什么 | 去哪里设置 |
| --- | --- |
| 浏览和搜索我加入的群 | [我的群组列表](../components/group-container) |
| 确认谁能禁言、管理白名单或处理入群申请 | [群管理权限](../components/group-management#群管理权限) |
| 配置群内 @所有人 | [群组 @提及与 @所有人](../components/chat-container#群组-提及与-所有人) |
| 查看群消息的已读和未读成员 | [查看群成员的已读情况](../components/chat-container#群已读回执) |

## 配置通讯录和消息提醒

| 想做什么 | 去哪里设置 |
| --- | --- |
| 让好友列表按拼音分组，或显示在线状态点 | [通讯录](../components/contact-container#按需求配置通讯录) |
| 用手机号或邮箱搜索并添加好友 | [添加联系人弹窗](../components/add-contact-modal#按手机号-邮箱搜索) |
| 设置谁可以邀请成员、是否公开新群 | [为新群预设规则](../components/create-group-modal#静态组合配置) |
| 修改「成员加入群聊」等提示文字 | [聊天记录里的系统提示](./notice-customization) |
| 新消息到达时弹出提醒 | [新消息提醒](../components/notification) |
| 避免手机软键盘遮挡输入区 | [H5 键盘适配](./h5-adaptation#键盘适配) |

## 处理无法发送的情况

- [单聊先加好友才能发消息](../components/provider#单聊发送校验好友关系-enablecontactrelationshipcheck)说明如何在输入区提示加好友。
- [退群、被移出或群解散后的行为](../components/chat-container#群终态与历史查看)说明聊天记录是否保留、何时切换到只读，以及如何修改提示文字。
