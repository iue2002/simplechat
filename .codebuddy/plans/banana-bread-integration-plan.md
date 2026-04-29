# BananaBread 集成计划 — 将开源FPS引擎嵌入 Nexus Arena

## 一、项目背景与目标

### 为什么选择 BananaBread
| 对比项 | 自研 Three.js FPS | BananaBread |
|--------|-------------------|-------------|
| 引擎成熟度 | 从零开发，bug不断 | Cube 2 引擎（10+年迭代） |
| 鼠标输入 | 持续卡顿跳帧问题 | 原生指针锁定，零卡顿 |
| 渲染性能 | 150FPS但视角不稳 | WebGL原生，工业级稳定 |
| 武器系统 | 手写AWP模型 | 7种武器（霰弹枪/机枪/RPG等） |
| 地图 | 单一平面地图 | 21张专业3D地图 |
| 物理碰撞 | 简单AABB | 完整物理引擎 |
| 多人游戏 | Socket.IO自实现 | 原生支持（需sour fork） |
| 开源协议 | - | zlib（可商用） |

### 目标
将 BananaBread（Cube 2 Web版）作为游戏引擎集成到现有的 Next.js 项目中，替换掉有问题的自研 Three.js FPS 游戏。

---

## 二、技术架构概览

```
┌─────────────────────────────────────────────────────┐
│                  Nexus Arena (Next.js)               │
│  ┌──────────┐  ┌──────────┐  ┌────────────────────┐ │
│  │ Sidebar   │  │  Chat    │  │   Game Page        │ │
│  │ Nav       │  │ System   │  │  ┌──────────────┐  │ │
│  │ (已有)    │  │ (已有)   │  │  │ BananaBread   │  │ │
│  └──────────┘  └──────────┘  │  │ Canvas (WASM) │  │ │
│                              │  │ + Overlay UI   │  │ │
│                              │  └──────────────┘  │ │
│                              └────────────────────┘ │
│  ┌──────────────────────────────────────────────┐   │
│  │         Socket.IO Server (Node.js)            │   │
│  │  Auth │ Friends │ Chat │ Game Room Management │   │
│  └──────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────┘
                         ↕ (未来可选: sour fork multiplayer)
              ┌─────────────────────────┐
              │  BananaBread Server     │
              │  (Cube 2 native server) │
              └─────────────────────────┘
```

---

## 三、实施步骤（共5个阶段）

### 阶段1：环境准备与构建 [预计1-2天]

#### 1.1 获取编译产物（二选一）

**方案A：从 Release 获取预编译文件（推荐，最快）**
```bash
# 从 GitHub Releases 下载 bb.js 和 bb.wasm
# 或使用 CDN 版本
```

**方案B：自行编译（需要 Emscripten 环境）**
```bash
# 安装 Emscripten
git clone https://github.com/emscripten-core/emsdk.git
cd emsdk && ./emsdk install latest && ./emsdk activate latest && source ./emsdk_env.sh

# 编译 BananaBread
cd projects/BananaBread/cube2/src/web
emmake make client -j8
# 输出: cube2/bb.js, cube2/bb.wasm (或 bb.data)
```

#### 1.2 文件放置到 Next.js public 目录
```
public/
├── game-engine/          # 新建目录
│   ├── bb.js             # Emscripten 编译的主文件 (~5MB)
│   ├── bb.wasm           # WASM 二进制 (~3MB)
│   └── bb.data           # 数据包（如果使用）
│
├── banana-data/          # 游戏资源
│   ├── packages/         # 复制 cube2/packages/
│   │   ├── base/         # 21张地图
│   │   ├── models/       # 角色和武器模型
│   │   ├── sounds/       # 音效
│   │   ├── textures/     # 纹理
│   │   └── ...
│   └── data/             # 配置文件
│       ├── defaults.cfg
│       ├── keymap.cfg
│       └── ...
│
└── ...其他现有文件
```

#### 1.3 关键依赖检查
- [x] WebGL 支持（现代浏览器均支持）
- [x] Pointer Lock API（BananaBread 必须）
- [x] S3TC 纹理压缩扩展（WebGL 扩展）

---

### 阶段2：React 封装组件 [预计1-2天]

#### 2.1 创建 `BananaBreadGame.tsx` 组件

位置：`src/components/game/BananaBreadGame.tsx`

核心职责：
```
┌─────────────────────────────────────┐
│      BananaBreadGame Component      │
│                                     │
│  1. 动态加载 bb.js (useScript)     │
│  2. 创建 Canvas DOM 元素            │
│  3. 初始化 Module 配置              │
│  4. 处理全屏/Pointer Lock           │
│  5. 暴露 API 给父组件               │
│  6. 游戏生命周期管理                 │
│     (pause/resume/dispose)          │
│                                     │
│  Props:                             │
│  - roomId: string                   │
│  - quality: 'low'|'medium'|'high'  │
│  - onReady: () => void             │
│  - onExit: () => void              │
│  - onPlayerAction: callback        │
│                                     │
│  Exposed Methods (useImperativeHandle): │
│  - execute(cmd: string)            │
│  - forceCamera(pos, orient)        │
│  - getPlayerState()                │
│  - spawnParticle(...)              │
└─────────────────────────────────────┘
```

#### 2.2 关键代码结构

```typescript
// src/components/game/BananaBreadGame.tsx
'use client';

import { useRef, useEffect, forwardRef, useImperativeHandle } from 'react';

export interface BananaBreadAPI {
  execute: (cmd: string) => number;
  executeString: (cmd: string) => string;
  forceCamera: (pos: number[], orient: number[]) => void;
  splash: (type: number, color: number, ...) => void;
  playSound: (name: string, pos: number[]) => void;
}

interface Props {
  roomId?: string;
  quality?: 'low' | 'medium' | 'high';
  onReady?: (api: BananaBreadAPI) => void;
  onScoreChange?: (kills: number, deaths: number) => void;
}

const BananaBreadGame = forwardRef<BananaBreadAPI | null,Props>(
  ({ roomId, quality = 'medium', onReady }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const moduleRef = useRef<any>(null);

    // 1. 配置 Emscripten Module
    useEffect(() => {
      const Module = {
        canvas: document.createElement('canvas'),
        arguments: [],
        print: console.log,
        printErr: console.log,
        // ... 其他配置见 game-setup.js
      };

      // 2. 设置 postRun 回调初始化 BananaBread API
      Module.postRun.push(() => {
        const api: BananaBreadAPI = {
          execute: Module.cwrap('_Z7executePKc', 'number', ['string']),
          executeString: Module.cwrap('_Z10executestrPKc', 'string', ['string']),
          // ...
        };
        moduleRef.current = { Module, api };
        onReady?.(api);
      });

      // 3. 动态加载脚本
      const script = document.createElement('script');
      script.src = '/game-engine/bb.js';
      script.onload = () => {};
      containerRef.current?.appendChild(script);

      return () => { /* 清理 */ };
    }, []);

    // 4. 暴露 API
    useImperativeHandle(ref, () => moduleRef.current?.api ?? null);

    return <div ref={containerRef} className="w-full h-full" />;
  }
);

export default BananaBreadGame;
```

---

### 阶段3：游戏页面改造 [预计1天]

#### 3.1 替换 `play/page.tsx`

当前页面完全重写为 BananaBread 包装器：

```
新 play/page.tsx 结构：
┌──────────────────────────────────────────┐
│  GamePlayPage                            │
│                                          │
│  ├─ BananaBreadGame (ref)               │
│  │   └─ WASM Canvas (全屏游戏渲染)        │
│  │                                       │
│  ├─ GameOverlay (纯DOM覆盖层)            │
│  │   ├─ HUD (生命值/弹药/KD)             │
│  │   ├─ 小地图                           │
│  │   ├─ 击杀信息                         │
│  │   └─ 计分板                           │
│  │                                       │
│  ├─ PauseMenu (暂停菜单)                 │
│  │   ├─ 继续游戏                          │
│  │   ├─ 设置                             │
│  │   └─ 退出房间                         │
│  │                                       │
│  └─ LoadingScreen                       │
│      └─ 加载进度条                        │
└──────────────────────────────────────────┘
```

#### 3.2 与现有系统集成点

| 系统 | 集成方式 |
|------|----------|
| 用户认证 | 通过 URL params 或 postMessage 传递用户名 |
| 房间管理 | 保持现有 Socket.IO 逻辑，BB引擎只负责渲染 |
| 好友邀请 | 保持不变，进入房间时启动 BB |
| 聊天系统 | BB 上层覆盖聊天UI层 |

---

### 阶段4：自定义配置与优化 [预计1-2天]

#### 4.1 游戏配置修改 (`defaults.cfg`)

```cfg
// 为我们项目定制的默认配置
name "$USERNAME_FROM_APP"    // 从应用传入用户名
sensitivity 10               // 默认灵敏度
fov 100                      // FOV
hudgun 1                     // 显示武器模型
musicvol 0                   // 关闭音乐(可选)
soundvol 255                 // 全音效

// 键位绑定保持 WASD 标准
bind W forward
bind A left
bind S backward
bind D right
bind SPACE jump
bind MOUSE1 attack
```

#### 4.2 地图选择

推荐地图（适合1v1对狙）：

| 地图 | 特点 | 适用场景 |
|------|------|----------|
| `complex` | 复杂多层建筑 | 技巧型对狙 |
| `dirtb` | 开阔野外 | 远距狙击 |
| `metl3` | 工业金属风 | 中近距离 |
| `castle` | 城堡风格 | 经典1v1 |
| `trench` | 战壕战术 | 掩体作战 |

初始建议使用 `complex` 或 `metl3`（平衡性好）

#### 4.3 资源精简（减小加载体积）

```
原始大小估计: ~50MB (所有资源)
优化后目标: ~15MB (仅必要资源)

保留:
├── packages/base/*.ogz        (地图文件 ~10MB → 选留3-5张)
├── packages/models/           (角色模型 ~5MB)
├── packages/sounds/weapons/   (武器音效 ~2MB)
├── packages/textures/         (必要纹理 ~5MB)
├── data/*.cfg                 (配置 ~50KB)
└── assets/*.ttf              (字体)

移除:
├── packages/music/            (背景音乐 ~8MB)
├── packages/skyboxes/*       (多余天空盒 ~10MB)
├── packages/caustics/         (水面焦散 ~5MB)
└── packages/yo_frankie/       (额外角色皮肤 ~5MB)
```

---

### 阶段5：多人游戏对接（进阶，可选）[预计3-5天]

#### 方案A：使用 Sour Fork（推荐）

Sour 是 BananaBread 的活跃 fork，已支持多人游戏：

```bash
# 克隆 Sour
git clone https://github.com/cfoust/sour.git
cd sour
# 编译 Web 客户端
# 编译服务器
```

优势：原生多人支持，成熟稳定
劣势：需要额外部署专用服务器

#### 方案B：Socket.IO 桥接（轻量级）

在现有架构上通过 Socket.IO 同步玩家状态：

```
客户端A (BB引擎) ←→ Socket.IO Server ←→ 客户端端B (BB引擎)

同步数据:
- position (x, y, z)
- rotation (yaw, pitch)
- action (shoot, jump, die)
- health
- score
```

实现方式：
1. 使用 `BananaBread.execute("getcampos")` 获取本地位置
2. 通过 `setforcecamera()` 或 `teleport` 设置远程玩家位置
3. 定时同步（20Hz）

#### 方案C：Bot AI 单人模式（MVP首选）

先用 BananaBread 内置 Bot AI 实现 PVE 体验：

```javascript
// 在游戏中添加 Bot 对手
BananaBread.execute('addbot 3');  // 添加3个AI敌人
BananaBread.execute('skill 80');  // Bot技能等级 (1-100)
```

---

## 四、文件变更清单

### 新增文件
```
src/
├── components/
│   └── game/
│       ├── BananaBreadGame.tsx      # 核心封装组件
│       ├── GameOverlay.tsx          # HUD覆盖层组件
│       ├── GamePauseMenu.tsx        # 暂停菜单
│       └── GameLoadingScreen.tsx    # 加载界面
├── hooks/
│   └── useBananaBread.ts           # 自定义Hook
└── lib/
    └── banana-bread-api.ts         # TypeScript 类型定义

public/
├── game-engine/
│   ├── bb.js
│   ├── bb.wasm
│   └── bb.data
└── banana-data/
    ├── packages/ (精选资源)
    └── data/ (定制配置)
```

### 修改文件
```
src/app/app/game/play/page.tsx    # 完全重写为BB包装器
src/server/socket-server.ts       # 可选：添加游戏状态同步
package.json                      # 无需新增依赖
```

### 可删除文件（清理旧代码）
```
src/app/app/game/play/page.tsx    # 旧 Three.js 游戏代码（整个文件重写）
```

---

## 五、风险与缓解措施

| 风险 | 影响 | 缓解措施 |
|------|------|----------|
| bb.js/wasm 体积大(~5-8MB) | 首次加载慢 | 使用 gzip/brotli 压缩；懒加载；显示进度条 |
| S3TC 纹理压缩不支持 | 部分浏览器无法运行 | 降级到未压缩纹理；检测并提示 |
| 与 React 冲突 | 渲染异常 | 使用 iframe 或严格隔离 DOM |
| 移动端不支持 Pointer Lock | 手机无法玩 | 仅PC端启用游戏入口；移动端显示提示 |
| 多人延迟 | 不同步 | 客户端预测+插值；降低同步频率 |

---

## 六、时间线

```
Week 1:
  Day 1-2: 阶段1 — 环境准备、获取bb.js产物、放置资源文件
  Day 3-4: 阶段2 — 编写React封装组件、测试基础运行
  Day 5:   阶段3 — 改造游戏页面、集成到现有路由

Week 2:
  Day 1-2: 阶段4 — 定制配置、选地图、资源优化
  Day 3-5: 阶段5(可选) — Bot AI模式 或 Sour fork多人对接
```

---

## 七、验证标准

### MVP（必须完成）
- [ ] 页面加载后显示 BananaBread 游戏画面
- [ ] WASD移动正常，鼠标瞄准流畅无卡顿
- [ ] 可以射击、换武器、跳跃
- [ ] Bot AI 敌人可以战斗
- [ ] 与现有侧边栏导航兼容
- [ ] 可以退出返回游戏大厅

### 进阶（可选）
- [ ] 多人联机对战
- [ ] 自定义地图/武器皮肤
- [ ] 排行榜/积分系统
- [ ] 观战模式
