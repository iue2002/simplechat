"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { getSocket } from "@/lib/socket";

// 2D map walls — must match server DUEL2D_WALLS exactly
const WALLS = [
  { x: 870, y: 400, w: 60, h: 200 }, // center pillar
  { x: 560, y: 260, w: 200, h: 45 }, // left-top cover
  { x: 560, y: 695, w: 200, h: 45 }, // left-bottom cover
  { x: 1040, y: 260, w: 200, h: 45 }, // right-top cover
  { x: 1040, y: 695, w: 200, h: 45 }, // right-bottom cover
  { x: 200, y: 380, w: 45, h: 240 }, // left side pillar
  { x: 1555, y: 380, w: 45, h: 240 }, // right side pillar
];

interface Game2DProps {
  roomId: string;
  username: string;
  userId: string;
  onReady?: () => void;
  onError?: (err: string) => void;
}

export default function Game2D({
  roomId,
  username,
  userId,
  onReady,
  onError,
}: Game2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const router = useRouter();
  const [gameState, setGameState] = useState<any>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [direction, setDirection] = useState(0);
  const [shooting, setShooting] = useState(false);
  const mousePositionRef = useRef({ x: 0, y: 0 });
  // 保存缩放比例以便坐标转换
  const scaleRef = useRef(1);
  // 画面居中偏移（用于把 canvas 坐标换算回游戏世界坐标）
  const offsetRef = useRef({ x: 0, y: 0 });
  // 稳定记录“自己”的玩家 id，避免浏览器重连导致识别来回切换
  const selfIdRef = useRef<string | null>(null);
  // 使用ref存储最新的状态值，避免闭包问题
  const isPlayingRef = useRef(isPlaying);
  const directionRef = useRef(direction);
  const shootingRef = useRef(shooting);
  const isMouseDownRef = useRef(false);

  // 用于平滑渲染：displayPlayers 存储当前画面上显示的位置，逐帧插值到服务器位置
  const displayPlayersRef = useRef<Record<string, { x: number; y: number }>>({});

  // 更新ref值
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    directionRef.current = direction;
  }, [direction]);

  useEffect(() => {
    shootingRef.current = shooting;
  }, [shooting]);

  // 连接到Socket.IO并准备游戏
  useEffect(() => {
    if (!roomId) {
      onError?.("缺少房间号，无法进入对局");
      return;
    }

    const socket = getSocket();

    // 监听错误
    const handleError = (error: unknown) => {
      const msg =
        typeof error === "string"
          ? error
          : typeof (error as any)?.message === "string"
            ? (error as any).message
            : "游戏发生错误";
      console.error("[Game2D] Game error:", error);
      onError?.(msg);
    };

    // 监听游戏状态
    const handleGameState = (state: any) => {
      // live / round_end / match_end 都算"已在游戏中"
      if (state.phase !== "waiting" && !isPlayingRef.current) {
        setIsPlaying(true);
      }
      setGameState(state);
    };

    // 监听游戏开始
    const handleGameStarted = (data: any) => {
      setIsPlaying(true);
    };

    // ★ 关键修复：每次 socket 连接（含刷新后重连）都重新加入房间
    // 这样无论是首次连接还是断线重连，都能正确拿到 game_state 而不黑屏
    const handleConnect = () => {
      socket.emit("join_game_room", { roomId });
    };

    socket.on("connect", handleConnect);
    socket.on("game_error", handleError);
    socket.on("game_state", handleGameState);
    socket.on("game_started", handleGameStarted);

    // 加入游戏房间（首次或已连接时直接发送；若未连接则 socket.io 会缓冲至连接后发送）
    socket.emit("join_game_room", {
      roomId: roomId,
    });
    onReady?.();

    // 清理函数
    return () => {
      socket.off("connect", handleConnect);
      socket.off("game_error", handleError);
      socket.off("game_started", handleGameStarted);
      socket.off("game_state", handleGameState);
    };
  }, [roomId, username, userId, onReady, onError]);

  // 输入处理和游戏循环
  useEffect(() => {
    const socket = getSocket();
    const canvas = canvasRef.current;
    if (!canvas) return;

    // 游戏世界大小
    const gameWidth = 1800;
    const gameHeight = 1000;

    // 调整canvas大小
    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      // 更新缩放比例 & 居中偏移（渲染和输入必须使用同一套变换）
      const scale = Math.min(
        canvas.width / gameWidth,
        canvas.height / gameHeight,
      );
      scaleRef.current = scale;
      offsetRef.current = {
        x: (canvas.width - gameWidth * scale) / 2,
        y: (canvas.height - gameHeight * scale) / 2,
      };
    };

    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    // 鼠标坐标从canvas坐标转换回游戏世界坐标
    const toGameX = (x: number) => (x - offsetRef.current.x) / scaleRef.current;
    const toGameY = (y: number) => (y - offsetRef.current.y) / scaleRef.current;

    // 处理键盘输入 - 直接更新ref避免异步延迟
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "w" || e.key === "W") directionRef.current |= 1;
      if (e.key === "s" || e.key === "S") directionRef.current |= 2;
      if (e.key === "a" || e.key === "A") directionRef.current |= 4;
      if (e.key === "d" || e.key === "D") directionRef.current |= 8;
      // 空格键触发单次射击
      if (e.key === " ") {
        e.preventDefault();
        socket.emit("game_shoot", {
          roomId,
          targetX: mousePositionRef.current.x,
          targetY: mousePositionRef.current.y,
        });
      }
      // R 键触发换弹
      if (e.key === "r" || e.key === "R") {
        socket.emit("game_reload", { roomId });
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "w" || e.key === "W") directionRef.current &= ~1;
      if (e.key === "s" || e.key === "S") directionRef.current &= ~2;
      if (e.key === "a" || e.key === "A") directionRef.current &= ~4;
      if (e.key === "d" || e.key === "D") directionRef.current &= ~8;
    };

    // 处理鼠标移动
    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const canvasX = e.clientX - rect.left;
      const canvasY = e.clientY - rect.top;
      mousePositionRef.current = {
        x: Math.max(0, Math.min(gameWidth, toGameX(canvasX))),
        y: Math.max(0, Math.min(gameHeight, toGameY(canvasY))),
      };
    };

    // 处理鼠标点击 - 单次射击触发
    const handleMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      isMouseDownRef.current = true;
    };

    const handleMouseUp = () => {
      isMouseDownRef.current = false;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    canvas.addEventListener("mousemove", handleMouseMove);
    canvas.addEventListener("mousedown", handleMouseDown);
    canvas.addEventListener("mouseup", handleMouseUp);

    // 发送游戏输入
    const inputInterval = setInterval(() => {
      if (isPlayingRef.current) {
        socket.emit("game_input", {
          roomId,
          direction: directionRef.current,
          shooting: false,
        });

        socket.emit("game_mouse", {
          roomId,
          targetX: mousePositionRef.current.x,
          targetY: mousePositionRef.current.y,
        });

        // 按住鼠标持续射击（服务端限速 DUEL_RIFLE_FIRERATE）
        if (isMouseDownRef.current) {
          socket.emit("game_shoot", {
            roomId,
            targetX: mousePositionRef.current.x,
            targetY: mousePositionRef.current.y,
          });
        }
      }
    }, 1000 / 30); // 30 FPS 匹配服务器

    // 清理函数
    return () => {
      window.removeEventListener("resize", resizeCanvas);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      canvas.removeEventListener("mousemove", handleMouseMove);
      canvas.removeEventListener("mousedown", handleMouseDown);
      canvas.removeEventListener("mouseup", handleMouseUp);
      clearInterval(inputInterval);
    };
  }, [roomId]);

  useEffect(() => {
    if (!gameState) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 游戏世界大小
    const gameWidth = 1800;
    const gameHeight = 1000;

    // 第一次有 gameState 时，锁定“自己”的 playerId，之后都用它来判断颜色
    if (!selfIdRef.current && gameState.players) {
      const playersArray = Object.values(gameState.players) as any[];
      const byId = playersArray.find((p) => p.id === userId);
      const byName = playersArray.find((p) => p.username === username);
      selfIdRef.current = (byId || byName)?.id ?? null;
    }

    // 计算缩放比例和偏移量使游戏居中显示
    const scale = Math.min(
      canvas.width / gameWidth,
      canvas.height / gameHeight,
    );
    const scaledWidth = gameWidth * scale;
    const scaledHeight = gameHeight * scale;
    const offsetX = (canvas.width - scaledWidth) / 2;
    const offsetY = (canvas.height - scaledHeight) / 2;

    // 坐标转换函数
    const toCanvasX = (x: number) => x * scale + offsetX;
    const toCanvasY = (y: number) => y * scale + offsetY;
    const toCanvasSize = (size: number) => size * scale;

    // 清除画布
    // 奶白底色（整体底）
    ctx.fillStyle = "#f7f3ea";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 绘制游戏背景区域
    // 竞技区域（略深一点的奶白，形成层次）
    ctx.fillStyle = "#f0eadf";
    ctx.fillRect(offsetX, offsetY, scaledWidth, scaledHeight);

    // 绘制墙壁
    WALLS.forEach((wall) => {
      const wx = toCanvasX(wall.x);
      const wy = toCanvasY(wall.y);
      const ww = toCanvasSize(wall.w);
      const wh = toCanvasSize(wall.h);

      // 墙体填充（深灰色）
      ctx.fillStyle = "#4a4a5a";
      ctx.fillRect(wx, wy, ww, wh);

      // 高光边缘（顶边 + 左边）
      ctx.fillStyle = "#6a6a7e";
      ctx.fillRect(wx, wy, ww, toCanvasSize(4)); // 顶边高光
      ctx.fillRect(wx, wy, toCanvasSize(4), wh); // 左边高光

      // 阴影边缘（底边 + 右边）
      ctx.fillStyle = "#2d2d3a";
      ctx.fillRect(wx, wy + wh - toCanvasSize(4), ww, toCanvasSize(4)); // 底边阴影
      ctx.fillRect(wx + ww - toCanvasSize(4), wy, toCanvasSize(4), wh); // 右边阴影
    });

    // 绘制玩家（使用 displayPlayersRef 做插值平滑）
    if (gameState.players) {
      // 初始化 displayPlayersRef 中的条目
      Object.values(gameState.players).forEach((p: any) => {
        if (!displayPlayersRef.current[p.id]) {
          displayPlayersRef.current[p.id] = { x: p.x, y: p.y };
        }
      });

      // 每次渲染时，将 display 位置向服务器位置微量插值，降低跳动
      const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
      const playersArray = Object.values(gameState.players);
      playersArray.forEach((player: any) => {
        const disp = displayPlayersRef.current[player.id];
        if (!disp) return;
        // 插值系数：0.25 在 60fps 下给出较平滑的感受与低延迟
        const t = 0.25;
        disp.x = lerp(disp.x, player.x, t);
        disp.y = lerp(disp.y, player.y, t);

        const myId = selfIdRef.current ?? userId;
        const isMe = player?.id === myId;

        ctx.fillStyle = player.hp > 0 ? (isMe ? "#4ecca3" : "#e94560") : "#666";
        // 外圈轮廓（让玩家边界与碰撞半径 18 对齐，消除"穿墙"视觉误差）
        ctx.beginPath();
        ctx.arc(
          toCanvasX(disp.x),
          toCanvasY(disp.y),
          toCanvasSize(18),
          0,
          Math.PI * 2,
        );
        ctx.fillStyle =
          player.hp > 0
            ? isMe
              ? "rgba(78,204,163,0.25)"
              : "rgba(233,69,96,0.25)"
            : "rgba(100,100,100,0.15)";
        ctx.fill();

        // 内圈实体
        ctx.beginPath();
        ctx.arc(
          toCanvasX(disp.x),
          toCanvasY(disp.y),
          toCanvasSize(13),
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = player.hp > 0 ? (isMe ? "#4ecca3" : "#e94560") : "#666";
        ctx.fill();

        // 描边（与背景对比）
        ctx.strokeStyle =
          player.hp > 0 ? (isMe ? "#1a9e73" : "#b02040") : "#444";
        ctx.lineWidth = toCanvasSize(2);
        ctx.stroke();

        // 绘制玩家名字
        ctx.fillStyle = "#111";
        ctx.font = `bold ${toCanvasSize(12)}px Arial`;
        ctx.textAlign = "center";
        ctx.fillText(
          player.username,
          toCanvasX(disp.x),
          toCanvasY(disp.y) - toCanvasSize(28),
        );

        // 绘制生命值条（宽度对齐碰撞直径 36）
        const barW = toCanvasSize(36);
        const barH = toCanvasSize(5);
        const barX = toCanvasX(disp.x) - barW / 2;
        const barY = toCanvasY(disp.y) - toCanvasSize(23);
        // 背景
        ctx.fillStyle = "#e94560";
        ctx.fillRect(barX, barY, barW, barH);
        // 血量
        ctx.fillStyle = "#4ecca3";
        ctx.fillRect(barX, barY, barW * (player.hp / player.maxHp), barH);
        // 边框
        ctx.strokeStyle = "rgba(0,0,0,0.3)";
        ctx.lineWidth = toCanvasSize(1);
        ctx.strokeRect(barX, barY, barW, barH);
      });
    }

    // 绘制子弹
    const shots = gameState.shots || gameState.bullets;
    if (shots) {
      shots.forEach((shot: any) => {
        const angle = Math.atan2(shot.dy || 0, shot.dx || 0);
        const speed = Math.sqrt((shot.dx || 0) ** 2 + (shot.dy || 0) ** 2);
        const length = Math.max(toCanvasSize(6), toCanvasSize(speed * 0.5));
        const tailX = toCanvasX(shot.x) - Math.cos(angle) * length;
        const tailY = toCanvasY(shot.y) - Math.sin(angle) * length;

        const myId = selfIdRef.current ?? userId;
        const isOwnShot = shot.ownerId === myId;
        const bulletColor = isOwnShot ? "#ff6600" : "#1a7bff";
        const glowColor = isOwnShot ? "#ffbb66" : "#66aaff";

        // 发光拖尾
        ctx.save();
        ctx.shadowBlur = toCanvasSize(10);
        ctx.shadowColor = glowColor;
        ctx.strokeStyle = bulletColor;
        ctx.lineWidth = toCanvasSize(5);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(toCanvasX(shot.x), toCanvasY(shot.y));
        ctx.stroke();

        // 子弹头（白色高光 + 颜色填充）
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(
          toCanvasX(shot.x),
          toCanvasY(shot.y),
          toCanvasSize(5),
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.fillStyle = bulletColor;
        ctx.beginPath();
        ctx.arc(
          toCanvasX(shot.x),
          toCanvasY(shot.y),
          toCanvasSize(3.5),
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
      });
    }

    // 绘制击中特效
    if (gameState.hitEffects) {
      const currentTime = Date.now();
      gameState.hitEffects.forEach((effect: any) => {
        const age =
          currentTime - (effect.time || effect.createdAt || currentTime);
        if (age < 500) {
          const alpha = 1 - age / 500;
          const size = 5 + age / 20;
          ctx.fillStyle = `rgba(255, 0, 0, ${alpha})`;
          ctx.beginPath();
          ctx.arc(
            toCanvasX(effect.x),
            toCanvasY(effect.y),
            toCanvasSize(size),
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      });
    }

    // 绘制游戏信息
    const myId = selfIdRef.current ?? userId;
    const currentPlayer = gameState.players
      ? (Object.values(gameState.players).find(
          (p: any) => p.id === myId,
        ) as any)
      : null;
    const otherPlayer = gameState.players
      ? (Object.values(gameState.players).find(
          (p: any) => p.id !== myId,
        ) as any)
      : null;
    // ── HUD ──────────────────────────────────────────────────────────
    const round = gameState.round ?? 1;
    // HUD背景条
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(offsetX, offsetY, scaledWidth, toCanvasSize(40));

    ctx.font = `bold ${toCanvasSize(16)}px Arial`;
    ctx.textAlign = "left";

    if (currentPlayer) {
      // 自己：左侧
      const ammo = currentPlayer.ammo ?? 0;
      const maxAmmo = currentPlayer.maxAmmo ?? 30;
      const reloading = ammo === 0;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(
        `${currentPlayer.username}   ❤ ${currentPlayer.hp}   🔫 ${reloading ? "换弹中..." : `${ammo}/${maxAmmo}`}   击杀 ${currentPlayer.kills}`,
        offsetX + toCanvasSize(10),
        offsetY + toCanvasSize(26),
      );
    }

    // 中间：回合数
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd700";
    ctx.fillText(
      `第 ${round} 回合`,
      offsetX + scaledWidth / 2,
      offsetY + toCanvasSize(26),
    );

    if (otherPlayer) {
      // 对手：右侧
      ctx.textAlign = "right";
      ctx.fillStyle = "#ff9090";
      ctx.fillText(
        `击杀 ${otherPlayer.kills}   ❤ ${otherPlayer.hp}   ${otherPlayer.username}`,
        offsetX + scaledWidth - toCanvasSize(10),
        offsetY + toCanvasSize(26),
      );
    }

    // 游戏结束提示
    if (gameState.phase === "match_end" && gameState.winnerId) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffd700";
      ctx.font = `bold ${toCanvasSize(48)}px Arial`;
      const winner = gameState.players[gameState.winnerId];
      ctx.fillText(
        `${winner?.username || "玩家"} 获胜!`,
        canvas.width / 2,
        canvas.height / 2,
      );

      // 为失败方提供明确提示
      const myId = selfIdRef.current ?? userId;
      if (myId && gameState.winnerId !== myId) {
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.font = `bold ${toCanvasSize(28)}px Arial`;
        ctx.fillText(`你已落败`, canvas.width / 2, canvas.height / 2 + toCanvasSize(56));
      } else if (myId && gameState.winnerId === myId) {
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.font = `bold ${toCanvasSize(28)}px Arial`;
        ctx.fillText(`你获得胜利!`, canvas.width / 2, canvas.height / 2 + toCanvasSize(56));
      }
    } else if (gameState.phase === "round_end") {
      ctx.textAlign = "center";
      ctx.fillStyle = "#111827";
      ctx.font = `bold ${toCanvasSize(36)}px Arial`;
      ctx.fillText(`回合结束`, canvas.width / 2, canvas.height / 2);
    }
  }, [gameState, userId]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <canvas
        ref={canvasRef}
        style={{ display: "block", cursor: "crosshair" }}
      />
      {gameState?.phase === "match_end" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              pointerEvents: "auto",
              background: "rgba(0,0,0,0.6)",
              padding: "28px",
              borderRadius: "12px",
              textAlign: "center",
              color: "#fff",
              minWidth: "320px",
            }}
          >
            <div style={{ fontSize: "56px", fontWeight: 800, color: "#ffd700", marginBottom: "8px" }}>
              {selfIdRef.current === gameState.winnerId ? "您已获胜" : "您已落败"}
            </div>
            <div style={{ fontSize: "20px", color: "#e6e6e6", marginBottom: "18px" }}>
              胜利者：{gameState.players?.[gameState.winnerId]?.username ?? "玩家"}
            </div>
            <div style={{ display: "flex", gap: "12px", justifyContent: "center" }}>
              <button
                onClick={() => router.push("/app/game")}
                style={{
                  background: "#00ff88",
                  color: "#071018",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontWeight: 700,
                }}
              >
                返回大厅
              </button>
              <button
                onClick={() => window.location.reload()}
                style={{
                  background: "#ffffff",
                  color: "#071018",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontWeight: 700,
                }}
              >
                再来一局
              </button>
            </div>
          </div>
        </div>
      )}
      {!gameState && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "#0a0a0f",
            color: "#00ff88",
            fontFamily: "monospace",
            gap: "16px",
          }}
        >
          <div
            style={{
              width: 48,
              height: 48,
              border: "3px solid #00ff88",
              borderTopColor: "transparent",
              borderRadius: "50%",
              animation: "spin 0.8s linear infinite",
            }}
          />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ fontSize: 16, letterSpacing: 2, opacity: 0.85 }}>
            正在连接战场...
          </p>
          <p style={{ fontSize: 12, opacity: 0.45 }}>CONNECTING TO ROOM</p>
        </div>
      )}
    </div>
  );
}
