# Nexus Arena

Nexus Arena 是一个基于 Next.js + Socket.IO 的实时聊天与游戏平台，提供好友系统、私聊、群聊和射击游戏能力。

## 功能

- 注册、登录、JWT 鉴权
- 好友管理与在线状态展示
- 私聊与群聊实时通信
- 游戏大厅与在线对战
- 2D / 3D 射击玩法
- Socket.IO 实时同步

## 技术栈

- Next.js 16
- React 19
- TypeScript 5
- Tailwind CSS 4
- shadcn/ui
- Socket.IO

## 目录结构

```text
src/
  app/          页面与路由
  components/   公共组件
  lib/          工具与客户端封装
server/         Socket.IO 服务端
public/         静态资源与游戏文件
```

## 运行

```bash
pnpm install
pnpm dev
```

## 常用脚本

- `pnpm dev`：启动开发环境
- `pnpm build`：构建项目
- `pnpm start`：启动生产服务
- `pnpm lint`：代码检查
- `pnpm ts-check`：TypeScript 类型检查

## 说明

- 项目使用 `pnpm`，不要切换到 `npm` 生成新的锁文件
- 构建产物和依赖目录不需要提交到仓库