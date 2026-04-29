# Nexus Arena - 聊天游戏平台

## 1. 项目概述

**项目名称**: Nexus Arena (Nexus 竞技场)
**项目类型**: 实时聊天 + 游戏平台
**核心功能**: 好友系统、私聊/群聊、实时射击游戏
**目标用户**: 游戏玩家社区，需要社交+游戏一体化体验

---

## 2. 技术架构

### 前端
- **框架**: Next.js 16 (App Router)
- **UI组件**: shadcn/ui
- **样式**: Tailwind CSS 4
- **实时通信**: Socket.io Client
- **状态管理**: React Context + useReducer

### 后端
- **运行环境**: Node.js
- **Web框架**: Next.js API Routes
- **实时通信**: Socket.io
- **数据存储**: 内存存储 (Map 结构，用于演示)

### 端口配置
- **前端**: 5000 端口
- **Socket.io**: 复用 5000 端口

---

## 3. 设计语言

### 美学方向
**Cyberpunk Tactical** - 赛博朋克战术风格，融合科技感与硬核游戏氛围

### 色彩系统
```css
--background: #0a0a0f        /* 深空黑 */
--foreground: #e4e4e7        /* 冷白 */
--primary: #00ff88           /* 霓虹绿 (主要操作) */
--secondary: #1a1a2e        /* 深紫蓝 (卡片背景) */
--accent: #ff3366           /* 战术红 (警示/伤害) */
--muted: #3a3a4a            /* 暗灰 */
--border: #2a2a3a           /* 边框 */
```

### 字体
- **标题**: Orbitron (科技感)
- **正文**: Rajdhani (硬朗)
- **代码/数据**: JetBrains Mono

### 动效
- 打字机效果: 新消息滑入 (translateY + opacity, 200ms ease-out)
- 按钮交互: scale(0.98) + 边框发光
- 页面切换: fade + slide (150ms)
- 游戏内: 60fps 流畅渲染

---

## 4. 功能模块

### 4.1 用户系统
- [x] 用户注册 (用户名 + 密码)
- [x] 用户登录 (JWT Token)
- [x] 好友列表展示
- [x] 添加好友 (搜索用户名)
- [x] 删除好友
- [x] 在线状态显示 (绿点/灰点)

### 4.2 聊天系统
- [x] 私聊 (一对一实时消息)
- [x] 群聊 (多人群组)
- [x] 创建群聊
- [x] 群聊成员管理
- [x] 消息时间戳
- [x] 未读消息提示
- [x] Socket 实时推送

### 4.3 游戏系统 - Strike Zone (射击游戏)
- [x] 俯视角 2D 射击
- [x] WASD 移动 + 鼠标瞄准射击
- [x] 多个 AI 敌人
- [x] 血量/弹药系统
- [x] 分数系统
- [x] 游戏房间匹配
- [x] 好友组队进入游戏
- [x] 实时同步玩家位置
- [x] 击杀/死亡结算

### 4.4 导航结构
```
/ (Landing) → /login → /app
/app
├── /app/friends (好友列表)
├── /app/chat (聊天选择)
│   └── /app/chat/[id] (具体聊天)
├── /app/groups (群聊列表)
│   └── /app/groups/[id] (群聊房间)
└── /app/game (游戏大厅)
    └── /app/game/play (游戏进行中)
```

---

## 5. Socket.io 事件定义

### 客户端 → 服务端
| 事件 | 数据 | 说明 |
|------|------|------|
| `auth` | `{ token }` | 认证连接 |
| `send_message` | `{ to, content, type }` | 发送消息 |
| `join_room` | `{ roomId }` | 加入房间 |
| `leave_room` | `{ roomId }` | 离开房间 |
| `game_join` | `{ roomId }` | 加入游戏 |
| `game_input` | `{ direction, shooting }` | 游戏输入 |

### 服务端 → 客户端
| 事件 | 数据 | 说明 |
|------|------|------|
| `message` | `{ from, content, type, timestamp }` | 新消息 |
| `online_users` | `[{ id, username }]` | 在线用户列表 |
| `game_state` | `{ players, bullets, enemies }` | 游戏状态同步 |
| `game_over` | `{ score, kills, deaths }` | 游戏结束 |

---

## 6. 数据模型

### User
```typescript
{
  id: string
  username: string
  password: string (hashed)
  friends: string[]
  createdAt: number
}
```

### Message
```typescript
{
  id: string
  from: string
  to: string | null
  groupId: string | null
  content: string
  timestamp: number
}
```

### GameRoom
```typescript
{
  id: string
  players: string[]
  status: 'waiting' | 'playing' | 'ended'
  maxPlayers: number
}
```

### GameState
```typescript
{
  players: Map<string, { x, y, hp, ammo, score, direction }>
  bullets: Array<{ x, y, direction, ownerId }>
  enemies: Array<{ x, y, hp, type }>
}
```

---

## 7. 验收标准

### 核心功能
- [ ] 用户可以注册并登录
- [ ] 可以添加/删除好友
- [ ] 可以发起私聊并实时接收消息
- [ ] 可以创建群聊并邀请好友
- [ ] 可以进入游戏大厅
- [ ] 可以与好友组队开始游戏
- [ ] 游戏内可以移动、射击、击杀敌人
- [ ] 游戏结束后显示战绩统计

### 视觉要求
- [ ] 整体风格为赛博朋克战术风格
- [ ] 按钮和卡片有微光边框效果
- [ ] 消息列表有滑入动画
- [ ] 游戏画面流畅 60fps
- [ ] 响应式布局支持移动端

### 技术要求
- [ ] Socket.io 实时通信正常
- [ ] 页面刷新保持登录状态
- [ ] 无控制台错误
- [ ] 构建成功

---

## 8. 项目结构

```
/workspace/projects/
├── src/
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx (Landing)
│   │   ├── login/page.tsx
│   │   ├── register/page.tsx
│   │   └── app/
│   │       ├── layout.tsx
│   │       ├── page.tsx (Dashboard)
│   │       ├── friends/page.tsx
│   │       ├── chat/page.tsx
│   │       ├── chat/[id]/page.tsx
│   │       ├── groups/page.tsx
│   │       ├── groups/[id]/page.tsx
│   │       └── game/
│   │           ├── page.tsx
│   │           └── play/page.tsx
│   ├── components/
│   │   ├── ui/ (shadcn components)
│   │   ├── chat/
│   │   ├── game/
│   │   └── layout/
│   ├── lib/
│   │   ├── socket.ts
│   │   ├── auth.ts
│   │   └── utils.ts
│   └── hooks/
│       ├── useSocket.ts
│       └── useGame.ts
├── server/
│   └── socket-server.ts
├── .coze
└── package.json
```
