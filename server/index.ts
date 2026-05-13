import { createServer } from 'http';
import { parse } from 'url';
import next from 'next';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';

const dev = process.env.COZE_PROJECT_ENV !== 'PROD';
const hostname = 'localhost';
const port = parseInt(process.env.PORT || '5000', 10);

const JWT_SECRET = process.env.JWT_SECRET || 'nexus-arena-secret-key-2024';

// In-memory data store
interface User {
  id: string;
  username: string;
  password: string;
  friends: string[];
  createdAt: number;
}

interface Message {
  id: string;
  from: string;
  to: string | null;
  groupId: string | null;
  content: string;
  timestamp: number;
}

interface Group {
  id: string;
  name: string;
  members: string[];
  createdBy: string;
  createdAt: number;
}

interface GameRoom {
  id: string;
  players: string[];
  status: 'waiting' | 'playing' | 'ended';
  maxPlayers: number;
  gameState: GameState | null;
}

interface HitEffect {
  id: string;
  x: number;
  y: number;
  time: number;
}

interface GameState {
  players: Record<string, PlayerState>;
  bullets: Bullet[];
  enemies: Enemy[];
  wave: number;
  hitEffects: HitEffect[];
  currentRound: number;
  roundWinners: string[];
  matchWinner: string | null;
  roundStartTime: number;
  matchesToWin: number;
}

interface PlayerState {
  id: string;
  username: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ammo: number;
  maxAmmo: number;
  score: number;
  kills: number;
  deaths: number;
  direction: number;
  shooting: boolean;
  reloading: boolean;
  reloadEndTime: number;
  wins: number;
}

interface Bullet {
  id: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  ownerId: string;
  damage: number;
}

interface Enemy {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  type: 'basic' | 'fast' | 'tank';
  speed: number;
  direction: number;
}

const users = new Map<string, User>();
const messages: Message[] = [];
const groups = new Map<string, Group>();
const gameRooms = new Map<string, GameRoom>();
const onlineUsers = new Map<string, { id: string; username: string; socketId: string }>();

// Initialize demo users
function initDemoUsers() {
  const demoUsers = [
    { username: 'Player1', password: 'demo123' },
    { username: 'Player2', password: 'demo123' },
    { username: 'Player3', password: 'demo123' },
  ];

  // Create users first
  demoUsers.forEach((u) => {
    const id = `demo_${u.username}`;
    users.set(id, {
      id,
      username: u.username,
      password: u.password,
      friends: [],
      createdAt: Date.now(),
    });
  });

  // Then link them as friends
  const userIds = Array.from(users.keys()).filter(id => id.startsWith('demo_'));
  userIds.forEach(id => {
    const user = users.get(id);
    if (user) {
      user.friends = userIds.filter(otherId => otherId !== id);
    }
  });
}

initDemoUsers();

function generateId(): string {
  return Math.random().toString(36).substr(2, 9);
}

function startGame(roomId: string, gameIO: SocketIOServer) {
  const room = gameRooms.get(roomId);
  if (!room) return;

  room.status = 'playing';
  room.gameState = {
    players: {},
    bullets: [],
    enemies: [],
    wave: 1,
    hitEffects: [],
    currentRound: 1,
    roundWinners: [],
    matchWinner: null,
    roundStartTime: Date.now(),
    matchesToWin: 2,
  };

  room.players.forEach((playerId, index) => {
    const userData = users.get(playerId);
    if (userData) {
      const startX = 100 + (index % 2) * 600;
      const startY = 100 + Math.floor(index / 2) * 400;
      room.gameState!.players[playerId] = {
        id: playerId,
        username: userData.username,
        x: startX,
        y: startY,
        hp: 100,
        maxHp: 100,
        ammo: 30,
        maxAmmo: 30,
        score: 0,
        kills: 0,
        deaths: 0,
        direction: 0,
        shooting: false,
        reloading: false,
        reloadEndTime: 0,
        wins: 0,
      };
    }
  });

  gameIO.to(`game_${roomId}`).emit('game_started', { roomId, currentRound: 1, matchesToWin: 2 });
}

async function startServer() {
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();

  const server = createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url!, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error('Error occurred handling', req.url, err);
      res.statusCode = 500;
      res.end('Internal server error');
    }
  });

  const io = new SocketIOServer(server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
    maxHttpBufferSize: 1e8, // 100MB to support large base64 images/files
  });

  // Authentication middleware
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET) as { userId: string; username: string };
        (socket as any).userId = decoded.userId;
        (socket as any).username = decoded.username;
        next();
      } catch {
        next(new Error('Invalid token'));
      }
    } else {
      next(new Error('No token provided'));
    }
  });

  io.on('connection', (socket) => {
    const userId = (socket as any).userId;
    const username = (socket as any).username;
    
    // Find user from our store
    let user = users.get(userId);
    if (!user) {
      user = {
        id: userId,
        username: username || 'Unknown',
        password: '',
        friends: [],
        createdAt: Date.now(),
      };
      users.set(userId, user);
    }

    console.log(`User ${user.username} connected`);

    // Track online user
    onlineUsers.set(userId, { id: userId, username: user.username, socketId: socket.id });

    // Notify others of online status
    io.emit('online_users', Array.from(onlineUsers.values()));

    // Send auth success
    socket.emit('auth_success', { user: { id: user.id, username: user.username } });

    // Send friend list
    const friendList = user.friends.map((friendId) => {
      const friend = users.get(friendId);
      const online = onlineUsers.get(friendId);
      return {
        id: friend?.id,
        username: friend?.username,
        online: !!online,
      };
    });
    socket.emit('friends_list', friendList);

    // Handle get messages
    socket.on('get_messages', ({ targetId, type }: { targetId: string; type: 'private' | 'group' }) => {
      let filteredMessages: Message[];
      if (type === 'private') {
        filteredMessages = messages.filter(m => 
          (m.from === userId && m.to === targetId) || 
          (m.from === targetId && m.to === userId)
        );
      } else {
        filteredMessages = messages.filter(m => m.groupId === targetId);
      }
      socket.emit('messages_history', filteredMessages);
    });

    // Handle private message
    socket.on('send_message', ({ to, content, type }: { to: string; content: string; type: 'private' | 'group' }) => {
      const message: Message = {
        id: generateId(),
        from: userId,
        to: type === 'private' ? to : null,
        groupId: type === 'group' ? to : null,
        content,
        timestamp: Date.now(),
      };
      messages.push(message);

      if (type === 'private') {
        const targetSocket = Array.from(onlineUsers.values()).find(u => u.id === to);
        if (targetSocket) {
          io.to(targetSocket.socketId).emit('message', {
            ...message,
            from: user.username,
          });
        }
        socket.emit('message', { ...message, from: user.username });
      } else {
        const group = groups.get(to);
        if (group) {
          group.members.forEach((memberId) => {
            const memberSocket = onlineUsers.get(memberId);
            if (memberSocket) {
              io.to(memberSocket.socketId).emit('message', {
                ...message,
                from: user.username,
              });
            }
          });
        }
      }
    });

    // Handle add friend
    socket.on('add_friend', ({ username: targetName }: { username: string }) => {
      const targetUser = Array.from(users.values()).find(u => u.username === targetName);
      if (!targetUser) {
        socket.emit('friend_error', { message: 'User not found' });
        return;
      }
      if (targetUser.id === userId) {
        socket.emit('friend_error', { message: 'Cannot add yourself' });
        return;
      }
      if (user.friends.includes(targetUser.id)) {
        socket.emit('friend_error', { message: 'Already friends' });
        return;
      }

      user.friends.push(targetUser.id);
      const targetUserData = users.get(targetUser.id);
      if (targetUserData) {
        targetUserData.friends.push(userId);
      }
      
      const friendList = user.friends.map(friendId => {
        const friend = users.get(friendId);
        const online = onlineUsers.get(friendId);
        return { id: friend?.id, username: friend?.username, online: !!online };
      });
      socket.emit('friends_list', friendList);

      const targetSocket = Array.from(onlineUsers.values()).find(u => u.id === targetUser.id);
      if (targetSocket) {
        const targetUserData = users.get(targetUser.id);
        if (targetUserData) {
          const targetFriendList = targetUserData.friends.map(fId => {
            const f = users.get(fId);
            const on = onlineUsers.get(fId);
            return { id: f?.id, username: f?.username, online: !!on };
          });
          io.to(targetSocket.socketId).emit('friends_list', targetFriendList);
        }
      }

      socket.emit('friend_added', { username: targetUser.username });
    });

    // Handle remove friend
    socket.on('remove_friend', ({ friendId }: { friendId: string }) => {
      user.friends = user.friends.filter(id => id !== friendId);
      const friendUser = users.get(friendId);
      if (friendUser) {
        friendUser.friends = friendUser.friends.filter(id => id !== userId);
      }
      
      const friendList = user.friends.map(fId => {
        const friend = users.get(fId);
        const online = onlineUsers.get(fId);
        return { id: friend?.id, username: friend?.username, online: !!online };
      });
      socket.emit('friends_list', friendList);
    });

    // Handle create group
    socket.on('create_group', ({ name, members }: { name: string; members: string[] }) => {
      const groupId = generateId();
      const group: Group = {
        id: groupId,
        name,
        members: [...members, userId],
        createdBy: userId,
        createdAt: Date.now(),
      };
      groups.set(groupId, group);
      socket.emit('group_created', { id: groupId, name, members: group.members });
    });

    // Handle get groups
    socket.on('get_groups', () => {
      const userGroups = Array.from(groups.values()).filter(g => g.members.includes(userId));
      socket.emit('groups_list', userGroups);
    });

    // Handle get group members
    socket.on('get_group_members', ({ groupId }: { groupId: string }) => {
      const group = groups.get(groupId);
      if (group) {
        const members = group.members.map(mId => {
          const m = users.get(mId);
          const online = onlineUsers.get(mId);
          return { id: m?.id, username: m?.username, online: !!online };
        });
        socket.emit('group_members', { groupId, members });
      }
    });

    // ========== GAME SYSTEM ==========

    socket.on('get_game_rooms', () => {
      const rooms = Array.from(gameRooms.values()).map(r => ({
        id: r.id,
        players: r.players.map(pId => {
          const u = users.get(pId);
          return { id: u?.id, username: u?.username };
        }),
        status: r.status,
        maxPlayers: r.maxPlayers,
      }));
      socket.emit('game_rooms_list', rooms);
    });

    socket.on('join_game_room', ({ roomId: targetRoomId }: { roomId: string }) => {
      let room = gameRooms.get(targetRoomId);
      if (!room) {
        room = {
          id: targetRoomId,
          players: [],
          status: 'waiting',
          maxPlayers: 4,
          gameState: null,
        };
        gameRooms.set(targetRoomId, room);
      }

      if (room.players.length >= room.maxPlayers) {
        socket.emit('game_error', { message: 'Room is full' });
        return;
      }

      if (!room.players.includes(userId)) {
        room.players.push(userId);
      }

      socket.join(`game_${targetRoomId}`);
      const playerList = room.players.map(pId => users.get(pId)?.username || 'Unknown');
      socket.emit('game_joined', { roomId: targetRoomId, players: playerList });

      socket.to(`game_${targetRoomId}`).emit('player_joined_game', { username: user.username });

      // Auto start if room is full
      if (room.players.length >= 1 && room.status === 'waiting') {
        startGame(targetRoomId, io);
      }
    });

    socket.on('leave_game_room', ({ roomId: targetRoomId }: { roomId: string }) => {
      const room = gameRooms.get(targetRoomId);
      if (room) {
        room.players = room.players.filter(p => p !== userId);
        socket.leave(`game_${targetRoomId}`);
        socket.to(`game_${targetRoomId}`).emit('player_left_game', { username: user.username });

        if (room.players.length < 1) {
          room.status = 'waiting';
          room.gameState = null;
        }
      }
    });

    socket.on('game_input', ({ roomId: targetRoomId, direction, shooting }: { roomId: string; direction: number; shooting: boolean }) => {
      console.log('Received game input:', { roomId: targetRoomId, direction, shooting, userId });
      const room = gameRooms.get(targetRoomId);
      if (!room || !room.gameState || !room.players.includes(userId)) return;
      const player = room.gameState.players[userId];
      if (player) {
        const speed = 5;
        if (direction & 1) player.y -= speed;
        if (direction & 2) player.y += speed;
        if (direction & 4) player.x -= speed;
        if (direction & 8) player.x += speed;

        // 扩大移动区域限制
        player.x = Math.max(20, Math.min(1800, player.x));
        player.y = Math.max(20, Math.min(1000, player.y));
        player.shooting = shooting;
      }
    });

    socket.on('game_mouse', ({ roomId: targetRoomId, targetX, targetY }: { roomId: string; targetX: number; targetY: number }) => {
      console.log('Received game_mouse:', { roomId: targetRoomId, targetX, targetY, userId });
      const room = gameRooms.get(targetRoomId);
      if (!room || !room.gameState) return;

      const player = room.gameState.players[userId];
      if (player) {
        const angle = Math.atan2(targetY - player.y, targetX - player.x);
        player.direction = angle;
      }
    });

    socket.on('game_shoot', ({ roomId: targetRoomId, targetX, targetY }: { roomId: string; targetX: number; targetY: number }) => {
      console.log('Received game_shoot:', { roomId: targetRoomId, targetX, targetY, userId });
      const room = gameRooms.get(targetRoomId);
      if (!room || !room.gameState || !room.players.includes(userId)) return;

      const player = room.gameState.players[userId];
      if (!player || player.ammo <= 0 || player.reloading) return;

      player.ammo--;
      // 计算子弹方向
      const angle = Math.atan2(targetY - player.y, targetX - player.x);
      const bullet: Bullet = {
        id: generateId(),
        x: player.x,
        y: player.y,
        dx: Math.cos(angle) * 12,
        dy: Math.sin(angle) * 12,
        ownerId: userId,
        damage: 25,
      };
      room.gameState.bullets.push(bullet);
    });

    // Handle game reload (换子弹)
    const RELOAD_TIME = 1500; // 1.5秒换弹时间
    socket.on('game_reload', ({ roomId: targetRoomId }: { roomId: string }) => {
      console.log('Received game_reload:', { roomId: targetRoomId, userId });
      const room = gameRooms.get(targetRoomId);
      if (!room || !room.gameState || !room.players.includes(userId)) return;

      const player = room.gameState.players[userId];
      if (!player || player.reloading || player.ammo === player.maxAmmo) return;

      player.reloading = true;
      player.reloadEndTime = Date.now() + RELOAD_TIME;
    });

    // ========== CALL SYSTEM ==========

    socket.on('call_user', ({ to, type }: { to: string; type: 'voice' | 'video' }) => {
      const targetUser = onlineUsers.get(to);
      if (targetUser) {
        io.to(targetUser.socketId).emit('incoming_call', {
          from: { id: userId, username: user.username },
          type,
        });
      }
    });

    socket.on('accept_call', ({ to }: { to: string }) => {
      const targetUser = onlineUsers.get(to);
      if (targetUser) {
        io.to(targetUser.socketId).emit('call_accepted', {
          from: { id: userId, username: user.username },
        });
      }
    });

    socket.on('reject_call', ({ to }: { to: string }) => {
      const targetUser = onlineUsers.get(to);
      if (targetUser) {
        io.to(targetUser.socketId).emit('call_rejected', {
          from: { id: userId, username: user.username },
        });
      }
    });

    socket.on('end_call', ({ to }: { to: string }) => {
      const targetUser = onlineUsers.get(to);
      if (targetUser) {
        io.to(targetUser.socketId).emit('call_ended');
      }
    });

    socket.on('webrtc_signal', ({ to, signal }: { to: string; signal: any }) => {
      const targetUser = onlineUsers.get(to);
      if (targetUser) {
        io.to(targetUser.socketId).emit('webrtc_signal', {
          from: userId,
          signal,
        });
      }
    });

    socket.on('disconnect', () => {
      console.log(`User ${user?.username} disconnected`);
      onlineUsers.delete(userId);
      io.emit('online_users', Array.from(onlineUsers.values()));
    });
  });

  // Game loop
  setInterval(() => {
    gameRooms.forEach((room, roomId) => {
      if (room.status !== 'playing' || !room.gameState) return;

      const state = room.gameState;
      
      // Update bullets
      state.bullets = state.bullets.filter(bullet => {
        bullet.x += bullet.dx;
        bullet.y += bullet.dy;

        // 扩大子弹边界检查范围
        if (bullet.x < 0 || bullet.x > 2000 || bullet.y < 0 || bullet.y > 1200) {
          return false;
        }

        // Check enemy collision
        for (let i = state.enemies.length - 1; i >= 0; i--) {
          const enemy = state.enemies[i];
          const dist = Math.sqrt((bullet.x - enemy.x) ** 2 + (bullet.y - enemy.y) ** 2);
          if (dist < 20) {
            enemy.hp -= bullet.damage;
            // Add hit effect
            state.hitEffects.push({
              id: generateId(),
              x: bullet.x,
              y: bullet.y,
              time: Date.now()
            });
            if (enemy.hp <= 0) {
              state.enemies.splice(i, 1);
              const shooter = state.players[bullet.ownerId];
              if (shooter) shooter.score += 100;
            }
            return false;
          }
        }

        // Check player collision
        Object.values(state.players).forEach(player => {
          if (player.id === bullet.ownerId) return;
          const dist = Math.sqrt((bullet.x - player.x) ** 2 + (bullet.y - player.y) ** 2);
          if (dist < 15) {
            player.hp -= bullet.damage;
            // Add hit effect
            state.hitEffects.push({
              id: generateId(),
              x: bullet.x,
              y: bullet.y,
              time: Date.now()
            });
            if (player.hp <= 0) {
              player.deaths++;
              player.hp = player.maxHp;
              player.ammo = 30;
              player.x = Math.random() * 1600 + 100;
              player.y = Math.random() * 800 + 100;
              player.reloading = false;
              player.reloadEndTime = 0;
              
              const shooter = state.players[bullet.ownerId];
              if (shooter) shooter.kills++;
            }
            return false;
          }
        });

        return true;
      });

      // Spawn enemies (限制最大数量)
      const maxEnemies = Math.min(10, 5 + state.wave * 2); // 最多10个敌人
      if (state.enemies.length < maxEnemies) {
        const types: Array<'basic' | 'fast' | 'tank'> = ['basic', 'basic', 'fast', 'tank'];
        const type = types[Math.floor(Math.random() * types.length)];
        const enemy: Enemy = {
          id: generateId(),
          x: Math.random() > 0.5 ? Math.random() * 100 : Math.random() * 100 + 1700,
          y: Math.random() * 800 + 50,
          hp: type === 'tank' ? 150 : type === 'fast' ? 50 : 75,
          maxHp: type === 'tank' ? 150 : type === 'fast' ? 50 : 75,
          type,
          speed: type === 'fast' ? 3 : type === 'tank' ? 1 : 2,
          direction: 0,
        };
        state.enemies.push(enemy);
      }

      // Update enemies
      state.enemies.forEach(enemy => {
        let nearestDist = Infinity;
        let nearestPlayer: PlayerState | undefined;
        Object.values(state.players).forEach(player => {
          const dist = Math.sqrt((enemy.x - player.x) ** 2 + (enemy.y - player.y) ** 2);
          if (dist < nearestDist) {
            nearestDist = dist;
            nearestPlayer = player;
          }
        });

        if (nearestPlayer) {
          const tp = nearestPlayer;
          if (nearestDist > 30) {
            const angle = Math.atan2(tp.y - enemy.y, tp.x - enemy.x);
            enemy.direction = angle;
            enemy.x += Math.cos(angle) * enemy.speed;
            enemy.y += Math.sin(angle) * enemy.speed;
          } else {
            tp.hp -= 0.5;
            if (tp.hp <= 0) {
              tp.deaths++;
              tp.hp = tp.maxHp;
              tp.ammo = 30;
              tp.x = Math.random() * 1600 + 100;
              tp.y = Math.random() * 800 + 100;
              tp.reloading = false;
              tp.reloadEndTime = 0;
            }
          }
        }
      });

      // Update wave
      if (state.enemies.length === 0) {
        state.wave++;
      }

      // Update reload states
      const now = Date.now();
      Object.values(state.players).forEach(player => {
        if (player.reloading && now >= player.reloadEndTime) {
          player.reloading = false;
          player.ammo = player.maxAmmo;
          player.reloadEndTime = 0;
        }
      });

      // Check round end (3局2胜 - 波次制)
      // 回合结束条件：敌人数量达到一定波次后，检查玩家存活情况
      const players = Object.values(state.players);
      const playersAlive = players.filter(p => p.hp > 0);
      
      // 回合结束判定：如果只有一个玩家存活（其他人都死亡达到一定次数）或波次达到一定数量
      // 这里简化为：每10波敌人清空后判定一回合
      if (state.wave > 0 && state.wave % 10 === 0) {
        // 检查是否有玩家已经赢得比赛
        const matchWinner = players.find(p => p.wins >= state.matchesToWin);
        if (matchWinner) {
          state.matchWinner = matchWinner.id;
          room.status = 'ended';
          io.to(`game_${roomId}`).emit('match_ended', {
            winner: matchWinner.username,
            winnerId: matchWinner.id,
            wins: matchWinner.wins
          });
          return;
        }
        
        // 判定本回合胜者（波次结束时存活的玩家获得本回合胜利）
        if (playersAlive.length > 0) {
          const roundWinner = playersAlive[0];
          roundWinner.wins++;
          state.roundWinners.push(roundWinner.id);
          state.currentRound++;
          state.wave = 1; // 重置波次
          state.enemies = [];
          
          // 重置所有玩家位置
          players.forEach((p, idx) => {
            p.hp = p.maxHp;
            p.ammo = p.maxAmmo;
            p.x = 100 + (idx % 2) * 600;
            p.y = 100 + Math.floor(idx / 2) * 400;
            p.reloading = false;
            p.reloadEndTime = 0;
          });
          
          io.to(`game_${roomId}`).emit('round_ended', {
            roundWinner: roundWinner.username,
            roundWinnerId: roundWinner.id,
            currentRound: state.currentRound,
            wins: roundWinner.wins,
            matchesToWin: state.matchesToWin
          });
        }
      }

      // Update hit effects (remove expired ones)
      state.hitEffects = state.hitEffects.filter(effect => Date.now() - effect.time < 500);

      // Broadcast game state
      io.to(`game_${roomId}`).emit('game_state', state);
    });
  }, 1000 / 30); // 30 FPS 降低服务器负载



  server.listen(port, () => {
    console.log(`> Server running at http://${hostname}:${port}`);
  });
}

startServer().catch(console.error);
