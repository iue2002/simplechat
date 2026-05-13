# Nexus Arena - Chat & Gaming Platform

## 项目概述
Nexus Arena 是一个实时聊天+游戏平台，包含好友系统、私聊/群聊、以及类似 CS2 的射击游戏。

## 技术栈
- **前端**: Next.js 16 (App Router), React 19, TypeScript 5
- **UI组件**: shadcn/ui
- **样式**: Tailwind CSS 4
- **实时通信**: Socket.io
- **状态管理**: React Context + useState

## 目录结构
```
/workspace/projects/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── api/auth/           # 认证 API 路由
│   │   ├── login/              # 登录页面
│   │   ├── register/           # 注册页面
│   │   └── app/                # 应用主界面
│   │       ├── chat/           # 私聊
│   │       ├── groups/          # 群聊
│   │       ├── friends/         # 好友管理
│   │       └── game/            # 游戏大厅 & 游戏
│   ├── components/
│   │   └── providers/           # React Context providers
│   ├── lib/
│   │   ├── socket.ts           # Socket.io 客户端
│   │   └── utils.ts            # 工具函数
│   └── server.ts               # 自定义服务器入口
├── server/
│   └── index.ts                # Socket.io 服务器
└── .coze                       # 项目配置
```

## 运行命令
- **开发环境**: `pnpm dev` 或 `npx tsx server/index.ts`
- **构建**: `pnpm build`
- **端口**: 5000

## 核心功能

### 1. 用户系统
- 用户注册/登录 (JWT Token)
- 好友列表管理
- 在线状态显示

### 2. 聊天系统
- 私聊 (Socket.io 实时消息)
- 群聊 (多人群组)
- 消息实时推送

### 3. 游戏系统 - Strike Zone
- 俯视角 2D 射击游戏
- WASD 移动 + 鼠标瞄准
- AI 敌人波次系统
- 血量/弹药/分数
- **3局2胜制**：先赢2回合的玩家获胜
- **换子弹机制**：
  - 按 R 键触发换弹
  - 换弹时间 1.5 秒
  - 换弹期间不能射击

### 4. Socket.io 事件
| 事件 | 说明 |
|------|------|
| `auth` | 连接认证 |
| `send_message` | 发送消息 |
| `game_join` | 加入游戏房间 |
| `game_input` | 游戏输入 |
| `game_shoot` | 射击 |
| `game_reload` | 换子弹 |
| `game_state` | 游戏状态同步 |
| `round_ended` | 回合结束 |
| `match_ended` | 比赛结束 |

## 设计主题
- **风格**: Cyberpunk Tactical (赛博朋克战术风)
- **主色**: 霓虹绿 (#00ff88)
- **警示色**: 战术红 (#ff3366)
- **背景**: 深空黑 (#0a0a0f)

## 演示账号
- Player1 / demo123
- Player2 / demo123
- Player3 / demo123

## 注意事项
1. Socket.io 与 Next.js 共用 5000 端口
2. 数据存储使用内存 (Map)，重启会丢失
3. 游戏 60 FPS 渲染，Canvas 实现

## Coze 配置

### .coze 预览链路
- **build**: `bash scripts/coze-preview-build.sh` (pnpm install)
- **run**: `bash scripts/coze-preview-run.sh` (PORT=5000 pnpm dev)
- **preview_enable**: enabled

### 技术决策
- `src/server.ts` 使用 `PORT` 环境变量，默认 3000
- 预览时强制使用 `PORT=5000`
- `favicon.ico` 需要 RGBA 格式，PNG 必须是 RGBA 模式
- **部署修复**: `package.json` start 脚本使用 `tsx` 而非 `node`，解决 ESM 模块解析问题

### 预览验证
- 服务启动后验证: `curl http://localhost:5000` 返回 200
- 端口监听: `ss -lptn 'sport = :5000'` 显示 `*:5000`
