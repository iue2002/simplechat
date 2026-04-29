---
name: qq_style_ui_redesign
overview: 将应用布局全面重构为 QQ 桌面端风格：超窄图标侧边栏、带搜索框的消息列表，以及包含工具栏和右下角发送按钮的独立聊天输入区。
design:
  architecture:
    framework: react
    component: shadcn
  styleKeywords:
    - QQ Style Layout
    - Three-column Desktop
    - Minimalist Navigation
    - Cyberpunk Colors
    - Rich Chat Input
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 18px
      weight: 600
    subheading:
      size: 15px
      weight: 500
    body:
      size: 14px
      weight: 400
  colorSystem:
    primary:
      - "#00ff88"
      - "#00e676"
      - "#3b82f6"
    background:
      - "#0a0a0f"
      - "#121218"
      - "#1a1a24"
    text:
      - "#ffffff"
      - "#a1a1aa"
    functional:
      - "#00ff88"
      - "#ff3366"
todos:
  - id: update-global-sidebar
    content: 重构 app/layout.tsx 为极窄图标侧边栏
    status: completed
  - id: update-message-list
    content: 修改 chat/layout.tsx 在顶部增加搜索框和工具栏，优化列表项
    status: completed
  - id: update-private-chat
    content: 重构 chat/[id]/page.tsx 私聊头部图标及多行工具栏输入框
    status: completed
    dependencies:
      - update-message-list
  - id: update-group-chat
    content: 同步重构 group/[id]/page.tsx 的头部与输入框布局
    status: completed
    dependencies:
      - update-private-chat
---

## Product Overview

Nexus Arena 的聊天系统界面布局重构，使其更贴近 QQ 的经典桌面端 IM 布局，同时保留原本的暗黑赛博朋克配色。

## Core Features

- 全局侧边栏（最左侧）：极简的窄竖条（无文字），顶部为个人头像，中间排列导航图标，底部为退出/设置，图标居中高亮。
- 消息列表栏（次左侧）：顶部包含搜索栏和“+”号按钮；列表项显示头像、名称、最后消息时间、最后消息预览；选中项高亮。
- 聊天主界面（右侧）：
- 头部：左侧显示名称和绿色的在线状态点，右侧增加功能性占位图标（语音、视频、投屏、更多）。
- 输入区域：底部输入区与消息区分开，包含顶部工具栏（表情、截图、文件、图片、历史消息记录等），中间是多行文本输入框（无边框），右下角放置醒目的蓝色/主色调“发送”按钮。

## Tech Stack

- Frontend framework: React + Next.js 16
- Styling: Tailwind CSS
- Icons: lucide-react

## Implementation Strategy

- **全局布局 (`app/layout.tsx`)**：将左侧 `aside` 的宽度从 `w-64` 减小到 `w-[68px]` 或 `w-16`，移除所有的文本 label，调整为 flex-col 居中对齐，使其呈现经典的工具栏样式。
- **消息列表 (`chat/layout.tsx`)**：在头部加入一个带有放大镜的搜索框和一个“+”号；完善消息列表项的布局，右侧加上日期/时间占位，下方加入消息预览占位文本。
- **聊天详情 (`chat/[id]/page.tsx` & `group/[id]/page.tsx`)**：
- Header：在右侧排列一组 action buttons（`Phone`, `Video`, `Monitor`, `MoreHorizontal`）。把原来下方或者单独显示的 online 状态点集成到标题旁边。
- Input：修改原本的 flex-row 单行输入框。将整个底部区域包裹在独立的背景中，上方排列一排幽灵按钮作为富文本工具栏，下方使用 `textarea`（通过 Tailwind 移除边框、resize 限制），并在右下角浮动放置“发送”按钮。

采用经典 QQ 桌面端双栏+全局侧栏的三栏式布局，保留深空黑与霓虹绿的赛博朋克配色。最左侧为纯图标的超窄工具栏，中间为带有搜索的联系人列表，右侧聊天区拥有多行文本输入框、富文本工具栏和右下角发送按钮。