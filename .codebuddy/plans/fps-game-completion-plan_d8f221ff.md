---
name: fps-game-completion-plan
overview: 对比任务列表与代码后，需补全4个缺失项：(1)射击音效 (2) R键换弹+进度条UI (3)游戏大厅明亮风格改造 (4)代码清理/状态同步
design:
  architecture:
    framework: react
    component: shadcn
  styleKeywords:
    - Bright Arena
    - Clean Minimalism
    - Glassmorphism
    - Sky Blue Gradient
    - Sand Tone Accent
    - Tactical Orange CTA
    - Soft Shadow
  fontSystem:
    fontFamily: PingFang SC
    heading:
      size: 28px
      weight: 700
    subheading:
      size: 18px
      weight: 600
    body:
      size: 14px
      weight: 400
  colorSystem:
    primary:
      - "#e67e22"
      - "#d35400"
      - "#3498db"
    background:
      - "#f0f8ff"
      - "#ffffff"
      - "#87ceeb"
    text:
      - "#1a1a2e"
      - "#4a5568"
      - "#718096"
    functional:
      - "#27ae60"
      - "#e74c3c"
      - "#f39c12"
todos:
  - id: audio-system
    content: 在 play/page.tsx 中实现 Web Audio API 音效系统（射击/击中/换弹三种音效）
    status: completed
  - id: reload-system-client
    content: 在 play/page.tsx 实现 R键手动换弹 + 换弹进度条 HUD 组件
    status: completed
  - id: reload-system-server
    content: 在 socket-server.ts 添加 game_3d_reload 事件支持服务端手动换弹
    status: completed
    dependencies:
      - reload-system-client
  - id: lobby-redesign
    content: 将 game/page.tsx 大厅页面从暗色 Cyberpunk 风格重设计为明亮竞技场风格并同步 FPS 操作说明
    status: completed
---

## 产品概述

基于图片中的 10 项游戏开发任务列表（当前 5/10 完成），对比代码实际实现情况，补全剩余 5 项未完成/部分完成的功能，使 Strike Zone 3D FPS 对狙游戏达到完整可用状态。

## 任务完成状态对比

| # | 任务 | 图片状态 | 实际代码状态 | 差距 |
| --- | --- | --- | --- | --- |
| 1 | play/page.tsx 相机系统 Pointer Lock + 第一人称 | ✅ | ✅ 完整 | 无 |
| 2 | 明亮场景+边界墙 沙漠/竞技场主题 | ✅ | ✅ 完整 | 无 |
| 3 | 移动逻辑 WASD相对朝向+Shift跑步+客户端预测 | ○ | ✅ 已含(任务8重复) | 标注有误，已实现 |
| 4 | 服务端3D逻辑 增量移动+碰撞检测 | ○ | ✅ 已含(任务9重复) | 标注有误，已实现 |
| 5 | 射击反馈 枪口闪光+后坐力+击中特效+**音效** | ⊘ | **音效缺失** | 缺射击/击中/换弹声音 |
| 6 | 弹药换弹 5发弹匣+**R键换弹**+**进度条** | ○ | **R键和进度条缺失** | 仅自动换弹，无手动触发 |
| 7 | 游戏大厅明亮风格+FPS操作说明 | ○ | ❌ 仍为暗色Cyberpunk风 | 需全面重新设计 |
| 8 | FPS移动逻辑重写(同3) | ✅ | ✅ | 无 |
| 9 | 服务端升级(同4) | ✅ | ✅ | 无 |
| 10 | 游戏大厅明亮风格(同7) | ○ | ❌ 同上 | 需全面重新设计 |


## 核心待完善功能

1. **射击音效系统**: 使用 Web Audio API 程序化生成射击声、击中声、换弹声（无需外部音频文件）
2. **手动换弹系统**: R 键触发换弹 + HUD 换弹进度条可视化 + 与服务端 reloadAt 同步
3. **游戏大厅 UI 重设计**: 从暗色 Cyberpunk 风格改为明亮天蓝/沙色竞技场风格，与游戏内画面协调统一

## 技术栈

- **前端框架**: Next.js 16 App Router + React 19 + TypeScript 5
- **3D渲染**: Three.js (已在项目依赖中)
- **UI组件**: shadcn/ui (含 Progress 组件 `@radix-ui/react-progress`)
- **样式**: Tailwind CSS 4
- **音频**: Web Audio API (浏览器原生, 无需额外依赖)
- **实时通信**: Socket.io (已有事件: game_3d_input, game_3d_shoot, game_3d_state)

## 实现方案

### 1. 射击音效系统 (Web Audio API)

采用 Web Audio API 的 `AudioContext` + `OscillatorNode` + `GainNode` 程序化合成三种音效：

- **射击声**: 短促低频噪声脉冲 + 快速衰减，模拟枪声爆响
- **击中声**: 中频短脉冲 + 失真效果，模拟命中反馈
- **换弹声**: 双频段序列音（金属碰撞感），模拟换弹机械声

封装为 `useGameAudio()` hook，在组件内初始化 AudioContext，通过 ref 暴露 `playShoot()` / `playHit()` / `playReload()` 方法。在现有射击回调 `handleShoot`、击中检测 `hitT`、换弹触发处分别调用。

### 2. 手动换弹系统

- **R 键监听**: 在现有键盘 useEffect 中增加 `'r'` 键判断，调用换弹逻辑
- **换弹流程**:

1. 客户端检查：ammo < maxAmmo 且不在换弹中 → 发送 socket 事件或直接客户端预判
2. 设置本地 reloadAt 时间戳，与服务端同步（服务端已有 reloadAt 字段和 auto-reload 逻辑）
3. 新增 `game_3d_reload` socket 事件到服务端，允许手动触发提前换弹

- **HUD 进度条**: 使用已有的 `@radix-ui/react-progress` 组件，根据 `(now - reloadStart) / reloadDuration` 计算百分比，在弹药区域下方显示环形或条形进度指示器

### 3. 游戏大厅明亮风格重设计

将 `src/app/app/game/page.tsx` 全面的色板从暗色系切换为与游戏内 Three.js 场景一致的明亮竞技场风格：

- 背景: `#0a0a0f` → 渐变天蓝 `#87ceeb` 到浅白
- 卡片背景: `#0d1a12` / `#111118` → 白色半透明毛玻璃 `rgba(255,255,255,0.85)`
- 主色调: 霓虹绿 `#00ff88` → 战术橙 `#e67e22` / 竞技蓝 `#2980b9`
- 文字: 白色 → 深灰 `#1a1a2e`
- Hero 区域: 暗色发光 → 明亮阴影卡片风格
- 操作说明: 更新为完整 FPS 操作表（含 Shift 跑步、R 换弹、Pointer Lock 说明）

## 关键文件修改清单

```
src/
├── app/app/game/
│   ├── page.tsx              # [MODIFY] 大厅页面明亮风格重设计
│   └── play/page.tsx         # [MODIFY] 音效系统 + R键换弹 + 进度条UI
├── server/
│   └── socket-server.ts      # [MODIFY] 添加 game_3d_reload 事件处理
```

## 架构设计

```mermaid
graph TD
    A[用户按下 R 键] --> B{弹药是否满?}
    B -- 否 --> C[发送 game_3d_reload 事件]
    C --> D[服务端设置 reloadAt = now + 2000]
    D --> E[game_3d_state 广播更新后 reloadAt]
    E --> F[客户端 HUD 显示换弹进度条]
    F --> G{reloadAt 到达?}
    G -- 是 --> H[ammo 重置为 maxAmmo]
    B -- 是 --> I[忽略]

    J[用户点击鼠标射击] --> K[handleShoot 触发]
    K --> L[playShoot 音效]
    K --> M[枪口闪光 + 后坐力动画]
    M --> N[发送 game_3d_shoot 事件]
    
    O[收到 game_3d_state 更新] --> P{hp 是否下降?}
    P -- 是 --> Q[playHit 音效 + 击中红边闪]
```

## 设计方案 - Strike Zone 游戏大厅明亮竞技场风格

### 整体风格转变

从当前的 Cyberpunk Tactical 暗色风格（深空黑#0a0a0f + 霓虹绿#00ff88）完全切换为 **Bright Arena** 明亮竞技场风格，与游戏内的 Three.js 场景（天蓝#87ceeb + 沙色地板#d4a76a）形成视觉一致性。

### 页面规划（1页 - 游戏大厅）

#### Block 1: Hero 顶部标题区

- 大面积渐变背景：从天空蓝(#87ceeb)渐变到白色，模拟游戏内天空氛围
- 中央图标区域：圆角方形卡片带柔和阴影(非霓虹发光)，内嵌 Swords 图标
- 标题文字：深灰色粗体 "Strike Zone"，副标题用中灰色
- 装饰元素：淡蓝色圆形模糊光斑作为背景装饰

#### Block 2: 快速操作卡片区

- 白色半透明毛玻璃卡片(`bg-white/90 backdrop-blur`)，带细边框和柔和阴影
- 主按钮：渐变橙色(`from-[#e67e22] to-[#d35400]`)，替代原来的霓虹绿
- 次要按钮：线框风格，橙色边框 + 橙色文字
- 卡片间距增大，整体更通透

#### Block 3: 邀请好友面板

- 与快速操作卡片相同的毛玻璃风格
- 好友列表项：白底卡片悬浮效果，hover 时边框变橙色
- 在线状态指示：绿色小圆点保持不变
- 邀战按钮：橙色填充，hover 加深

#### Block 4: 在线好友列表

- 同样的毛玻璃容器
- 好友头像区：浅灰圆底
- 聊天按钮：蓝色系 (`#3498db`)，与邀战按钮区分

#### Block 5: FPS 操作说明区

- 2x2 网格卡片布局，每个卡片白底圆角
- 图标 + 标题 + 描述的三层结构
- 包含完整 6 项操作：WASD移动、鼠标瞄准、左键射击、Shift跑步、R换弹、ESC解锁
- 文字颜色深灰，保证可读性

### 底部装饰

- 页面底部保留 Gamepad2 图标但改为浅灰色调

### SubAgent

- **code-explorer**
- Purpose: 在实施过程中深入探索各模块的具体实现细节，确保音效系统集成、换弹逻辑对接、大厅样式重构的精确性
- Expected outcome: 准确定位所有需要修改的代码行和依赖关系，避免遗漏