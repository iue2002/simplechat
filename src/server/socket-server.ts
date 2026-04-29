import { Server as HTTPServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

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

interface GameState {
  players: Record<string, PlayerState>;
  shots: Shot[];
  round: number;
  phase: 'waiting' | 'live' | 'round_end' | 'match_end';
  winnerId: string | null;
  roundEndsAt: number | null;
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
  reloadAt: number;
}

interface Shot {
  id: string;
  x: number;
  y: number;
  dx: number;
  dy: number;
  ownerId: string;
  createdAt: number;
  ttl: number;
}

interface Shot3D {
  id: string;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  ownerId: string;
  createdAt: number;
  ttl: number;
}

interface PlayerState3D {
  id: string;
  username: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  score: number;
  ammo: number;
  reloadAt: number;
}

interface GameState3D {
  players: Record<string, PlayerState3D>;
  shots: Shot3D[];
  phase: 'waiting' | 'live' | 'round_end' | 'match_end';
  winnerId: string | null;
  round: number;
  roundEndsAt: number | null;
}

const gameRooms3D = new Map<string, GameRoom3D>();

interface GameRoom3D {
  id: string;
  players: string[];
  status: 'waiting' | 'playing' | 'ended';
  maxPlayers: number;
  gameState: GameState3D | null;
}

const users = new Map<string, User>();
const messages: Message[] = [];
const groups = new Map<string, Group>();
const gameRooms = new Map<string, GameRoom>();
const onlineUsers = new Map<string, { id: string; username: string; socketId: string }>();
let io: SocketIOServer | null = null;

const DUEL_SCORE_TO_WIN = 5;
const DUEL_SHOT_SPEED = 28;
const DUEL_SHOT_TTL = 1500;
const DUEL_PLAYER_RADIUS = 18;
const DUEL_RIFLE_DAMAGE = 25;
const DUEL_RIFLE_FIRE_RATE = 120; // ms between bullets
const DUEL_RIFLE_RELOAD_TIME = 1500; // ms to reload whole magazine
const DUEL_RIFLE_MAX_AMMO = 30;

const DUEL_WORLD_WIDTH = 1800;
const DUEL_WORLD_HEIGHT = 1000;

const DUEL2D_WALLS = [
  { x: 870, y: 400, w: 60, h: 200 }, // center pillar
  { x: 560, y: 260, w: 200, h: 45 }, // left-top cover
  { x: 560, y: 695, w: 200, h: 45 }, // left-bottom cover
  { x: 1040, y: 260, w: 200, h: 45 }, // right-top cover
  { x: 1040, y: 695, w: 200, h: 45 }, // right-bottom cover
  { x: 200, y: 380, w: 45, h: 240 }, // left side pillar
  { x: 1555, y: 380, w: 45, h: 240 }, // right side pillar
];

function checkWallCollision(x: number, y: number, radius: number) {
  for (const wall of DUEL2D_WALLS) {
    if (
      x + radius > wall.x &&
      x - radius < wall.x + wall.w &&
      y + radius > wall.y &&
      y - radius < wall.y + wall.h
    ) {
      return true;
    }
  }
  return false;
}

function checkShotWallCollision(x: number, y: number) {
  for (const wall of DUEL2D_WALLS) {
    if (x > wall.x && x < wall.x + wall.w && y > wall.y && y < wall.y + wall.h) {
      return true;
    }
  }
  return false;
}
const DUEL3D_SCORE_TO_WIN = 5;
const DUEL3D_SHOT_SPEED = 1.8;
const DUEL3D_SHOT_TTL = 2200;
const DUEL3D_PLAYER_RADIUS = 1.0;

function destroyGameRoom(roomId: string) {
  gameRooms.delete(roomId);
  io?.socketsLeave(`game_${roomId}`);
}

function destroyGameRoom3D(roomId: string) {
  gameRooms3D.delete(roomId);
  io?.socketsLeave(`game_3d_${roomId}`);
}

// Initialize with demo users
const initDemoUsers = () => {
  const demoUsers = [
    { username: 'Player1', password: 'demo123' },
    { username: 'Player2', password: 'demo123' },
    { username: 'Player3', password: 'demo123' },
  ];
  
  const createdIds: string[] = [];

  demoUsers.forEach(u => {
    // Keep demo ids aligned with login token payload: demo_<username>
    const id = `demo_${u.username}`;
    createdIds.push(id);
    users.set(id, {
      id,
      username: u.username,
      password: bcrypt.hashSync(u.password, 10),
      friends: [],
      createdAt: Date.now(),
    });
  });

  // Make all demo users friends with each other by default
  createdIds.forEach(id1 => {
    createdIds.forEach(id2 => {
      if (id1 !== id2) {
        const u = users.get(id1);
        if (u && !u.friends.includes(id2)) {
          u.friends.push(id2);
        }
      }
    });
  });
};

initDemoUsers();

function generateId(): string {
  return Math.random().toString(36).substring(2, 15);
}

function createDuelPlayerState(user: User, index: number): PlayerState {
  const isLeftSpawn = index === 0;
  return {
    id: user.id,
    username: user.username,
    x: isLeftSpawn ? 300 : 1500,
    y: 500,
    hp: 100,
    maxHp: 100,
    ammo: DUEL_RIFLE_MAX_AMMO,
    maxAmmo: DUEL_RIFLE_MAX_AMMO,
    score: 0,
    kills: 0,
    deaths: 0,
    direction: isLeftSpawn ? 0 : Math.PI,
    shooting: false,
    reloadAt: 0,
  };
}

function resetDuelRound(room: GameRoom, keepScore = true) {
  if (!room.gameState) return;

  const nextPlayers: Record<string, PlayerState> = {};
  room.players.forEach((playerId, index) => {
    const user = users.get(playerId);
    if (!user) return;

    const current = room.gameState?.players[playerId];
    const base = createDuelPlayerState(user, index);
    nextPlayers[playerId] = {
      ...base,
      score: keepScore && current ? current.score : base.score,
      kills: keepScore && current ? current.kills : base.kills,
      deaths: keepScore && current ? current.deaths : base.deaths,
    };
  });

  room.gameState.players = nextPlayers;
  room.gameState.shots = [];
  room.gameState.phase = 'live';
  room.gameState.winnerId = null;
  room.gameState.roundEndsAt = null;
}

function finishDuelRound(room: GameRoom, winnerId: string) {
  if (!room.gameState) return;

  const winner = room.gameState.players[winnerId];
  if (winner) {
    winner.score += 1;
  }

  room.gameState.phase = 'round_end';
  room.gameState.winnerId = winnerId;
  room.gameState.roundEndsAt = Date.now() + 1800;

  const winnerScore = winner?.score ?? 0;
  if (winnerScore >= DUEL_SCORE_TO_WIN) {
    room.status = 'ended';
    room.gameState.phase = 'match_end';
  }
}

export function initSocketServer(httpServer: HTTPServer) {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });
  io.use((socket: any, next) => {
    const token = socket.handshake.auth.token;
    if (!token) {
      next(new Error('No token provided'));
      return;
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
      socket.userId = decoded.userId;
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket: any) => {
    const userId = socket.userId as string;
    const user = users.get(userId);

    if (!user) {
      socket.disconnect();
      return;
    }

    console.log(`User ${user.username} connected`);
    onlineUsers.set(userId, { id: userId, username: user.username, socketId: socket.id });
    io?.emit('online_users', Array.from(onlineUsers.values()));
    socket.emit('auth_success', { user: { id: user.id, username: user.username } });

    const buildFriendList = (targetUserId: string) => {
      const targetUser = users.get(targetUserId);
      if (!targetUser) return [];
      return targetUser.friends.map((friendId) => {
        const friend = users.get(friendId);
        const online = onlineUsers.get(friendId);
        return { id: friend?.id, username: friend?.username, online: !!online };
      });
    };

    const emitFriendsListTo = (targetUserId: string) => {
      const list = buildFriendList(targetUserId);
      if (targetUserId === userId) {
        socket.emit('friends_list', list);
        return;
      }
      const target = onlineUsers.get(targetUserId);
      if (target && io) {
        io.to(target.socketId).emit('friends_list', list);
      }
    };

    socket.emit('friends_list', buildFriendList(userId));

    socket.on('get_friends', () => {
      socket.emit('friends_list', buildFriendList(userId));
    });

    socket.on('rename_user', ({ username }: { username: string }) => {
      const nextUsername = String(username || '').trim();
      if (!nextUsername) {
        socket.emit('rename_error', { message: '昵称不能为空' });
        return;
      }

      const isTaken = Array.from(users.values()).some((entry) => entry.username === nextUsername && entry.id !== userId);
      if (isTaken) {
        socket.emit('rename_error', { message: '昵称已被占用' });
        return;
      }

      user.username = nextUsername;
      const online = onlineUsers.get(userId);
      if (online) online.username = nextUsername;

      emitFriendsListTo(userId);
      user.friends.forEach((friendId) => emitFriendsListTo(friendId));
      io?.emit('online_users', Array.from(onlineUsers.values()));
      socket.emit('user_updated', { user: { id: user.id, username: user.username } });
    });

    socket.on('get_messages', ({ targetId, type }: { targetId: string; type: 'private' | 'group' }) => {
      const filteredMessages =
        type === 'private'
          ? messages.filter((message) =>
              (message.from === userId && message.to === targetId) ||
              (message.from === targetId && message.to === userId)
            )
          : messages.filter((message) => message.groupId === targetId);
      socket.emit('messages_history', filteredMessages);
    });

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
      const socketServer = io;

      if (type === 'private') {
        const targetSocket = Array.from(onlineUsers.values()).find((entry) => entry.id === to);
        if (targetSocket && socketServer) {
          socketServer.to(targetSocket.socketId).emit('message', { ...message, from: user.username });
        }
        socket.emit('message', { ...message, from: user.username });
        return;
      }

      const group = groups.get(to);
      if (group && socketServer) {
        group.members.forEach((memberId) => {
          const memberSocket = onlineUsers.get(memberId);
          if (memberSocket) {
            socketServer.to(memberSocket.socketId).emit('message', { ...message, from: user.username });
          }
        });
      }
    });

    socket.on('call_user', ({ to, type }: { to: string; type: 'voice' | 'video' }) => {
      const socketServer = io;
      if (!socketServer) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) {
        socket.emit('call_rejected');
        return;
      }

      socketServer.to(targetSocket.socketId).emit('incoming_call', {
        from: { id: userId, username: user.username },
        type,
      });
    });

    socket.on('accept_call', ({ to }: { to: string }) => {
      const socketServer = io;
      if (!socketServer) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) return;

      socketServer.to(targetSocket.socketId).emit('call_accepted', {
        from: { id: userId, username: user.username },
      });
    });

    socket.on('reject_call', ({ to }: { to: string }) => {
      const socketServer = io;
      if (!socketServer) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) return;

      socketServer.to(targetSocket.socketId).emit('call_rejected');
    });

    socket.on('end_call', ({ to }: { to: string }) => {
      const socketServer = io;
      if (!socketServer) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) return;

      socketServer.to(targetSocket.socketId).emit('call_ended');
    });

    socket.on('webrtc_signal', ({ to, signal }: { to: string; signal: any }) => {
      const socketServer = io;
      if (!socketServer) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) return;

      socketServer.to(targetSocket.socketId).emit('webrtc_signal', {
        from: userId,
        signal,
      });
    });

    socket.on('group_screen_share_start', ({ groupId }: { groupId: string }) => {
      const socketServer = io;
      if (!socketServer) return;

      const group = groups.get(groupId);
      if (!group || !group.members.includes(userId)) return;

      const targetIds = group.members.filter(
        (memberId) => memberId !== userId && onlineUsers.has(memberId)
      );

      targetIds.forEach((memberId) => {
        const memberSocket = onlineUsers.get(memberId);
        if (!memberSocket) return;

        socketServer.to(memberSocket.socketId).emit('group_screen_share_started', {
          groupId,
          fromId: userId,
          fromUsername: user.username,
        });
      });

      socket.emit('group_screen_share_targets', {
        groupId,
        targetIds,
      });
    });

    socket.on('group_screen_share_offer', ({ groupId, to, offer }: { groupId: string; to: string; offer: any }) => {
      const socketServer = io;
      if (!socketServer) return;

      const group = groups.get(groupId);
      if (!group || !group.members.includes(userId) || !group.members.includes(to)) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) return;

      socketServer.to(targetSocket.socketId).emit('group_screen_share_offer', {
        groupId,
        fromId: userId,
        fromUsername: user.username,
        offer,
      });
    });

    socket.on('group_screen_share_answer', ({ groupId, to, answer }: { groupId: string; to: string; answer: any }) => {
      const socketServer = io;
      if (!socketServer) return;

      const group = groups.get(groupId);
      if (!group || !group.members.includes(userId) || !group.members.includes(to)) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) return;

      socketServer.to(targetSocket.socketId).emit('group_screen_share_answer', {
        groupId,
        fromId: userId,
        fromUsername: user.username,
        answer,
      });
    });

    socket.on('group_screen_share_ice', ({ groupId, to, candidate }: { groupId: string; to: string; candidate: any }) => {
      const socketServer = io;
      if (!socketServer) return;

      const group = groups.get(groupId);
      if (!group || !group.members.includes(userId) || !group.members.includes(to)) return;

      const targetSocket = onlineUsers.get(to);
      if (!targetSocket) return;

      socketServer.to(targetSocket.socketId).emit('group_screen_share_ice', {
        groupId,
        fromId: userId,
        fromUsername: user.username,
        candidate,
      });
    });

    socket.on('group_screen_share_stop', ({ groupId }: { groupId: string }) => {
      const socketServer = io;
      if (!socketServer) return;

      const group = groups.get(groupId);
      if (!group || !group.members.includes(userId)) return;

      group.members.forEach((memberId) => {
        if (memberId === userId) return;
        const memberSocket = onlineUsers.get(memberId);
        if (!memberSocket) return;

        socketServer.to(memberSocket.socketId).emit('group_screen_share_stopped', {
          groupId,
          fromId: userId,
          fromUsername: user.username,
        });
      });
    });

    socket.on('add_friend', ({ username }: { username: string }) => {
      const targetUser = Array.from(users.values()).find((entry) => entry.username === username);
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
      users.get(targetUser.id)?.friends.push(userId);
      socket.emit('friends_list', buildFriendList(userId));

      const targetSocket = Array.from(onlineUsers.values()).find((entry) => entry.id === targetUser.id);
      if (targetSocket && io) {
        io.to(targetSocket.socketId).emit('friends_list', buildFriendList(targetUser.id));
      }

      socket.emit('friend_added', { username: targetUser.username });
    });

    socket.on('remove_friend', ({ friendId }: { friendId: string }) => {
      user.friends = user.friends.filter((entry) => entry !== friendId);
      const friendUser = users.get(friendId);
      if (friendUser) {
        friendUser.friends = friendUser.friends.filter((entry) => entry !== userId);
      }
      socket.emit('friends_list', buildFriendList(userId));
      const targetSocket = onlineUsers.get(friendId);
      if (targetSocket && io) {
        io.to(targetSocket.socketId).emit('friends_list', buildFriendList(friendId));
      }
    });

    socket.on('create_group', ({ name, members }: { name: string; members: string[] }) => {
      const groupId = generateId();
      const group: Group = { id: groupId, name, members: [...members, userId], createdBy: userId, createdAt: Date.now() };
      groups.set(groupId, group);
      socket.emit('group_created', { id: groupId, name, members: group.members });

      if (io) {
        const socketServer = io;
        const payload = { id: groupId, name, members: group.members, createdBy: userId };
        group.members.forEach((memberId) => {
          const memberSocket = onlineUsers.get(memberId);
          if (memberSocket) {
            socketServer.to(memberSocket.socketId).emit('group_created', payload);
            socketServer.to(memberSocket.socketId).emit('groups_list',
              Array.from(groups.values()).filter((entry) => entry.members.includes(memberId))
            );
          }
        });
      }
    });

    socket.on('get_groups', () => {
      const userGroups = Array.from(groups.values()).filter((entry) => entry.members.includes(userId));
      socket.emit('groups_list', userGroups);
    });

    socket.on('get_group_members', ({ groupId }: { groupId: string }) => {
      const group = groups.get(groupId);
      if (!group) return;

      const members = group.members.map((memberId) => {
        const member = users.get(memberId);
        const online = onlineUsers.get(memberId);
        return { id: member?.id, username: member?.username, online: !!online };
      });
      socket.emit('group_members', { groupId, members });
    });

    socket.on('get_game_rooms', () => {
      const rooms = Array.from(gameRooms.values()).map((room) => ({
        id: room.id,
        players: room.players.map((playerId) => {
          const player = users.get(playerId);
          return { id: player?.id, username: player?.username };
        }),
        status: room.status,
        maxPlayers: room.maxPlayers,
      }));
      socket.emit('game_rooms_list', rooms);
    });

    socket.on('join_game_room', ({ roomId }: { roomId: string }) => {
      let room = gameRooms.get(roomId);
      if (!room) {
        room = { id: roomId, players: [], status: 'waiting', maxPlayers: 2, gameState: null };
        gameRooms.set(roomId, room);
      }

      if (room.status === 'ended') {
        socket.emit('game_error', { message: '该对局已结束' });
        return;
      }

      if (room.players.length >= room.maxPlayers && !room.players.includes(userId)) {
        socket.emit('game_error', { message: '房间已满' });
        return;
      }

      if (!room.players.includes(userId)) {
        room.players.push(userId);
      }

      socket.join(`game_${roomId}`);
      socket.emit('game_joined', { roomId, players: room.players.map((playerId) => users.get(playerId)?.username) });
      socket.to(`game_${roomId}`).emit('player_joined_game', { roomId, username: user.username });

      if (room.players.length === 2 && room.status === 'waiting') {
        startGame(roomId);
      }
    });

    socket.on('invite_game', ({ roomId, friendIds }: { roomId: string; friendIds: string[] }) => {
      if (!Array.isArray(friendIds) || friendIds.length === 0) return;

      friendIds.forEach((friendId) => {
        if (!user.friends.includes(friendId)) return;

        const target = onlineUsers.get(friendId);
        if (!target || !io) return;

        io.to(target.socketId).emit('game_invite', {
          id: generateId(),
          fromId: userId,
          fromUsername: user.username,
          roomId,
          createdAt: Date.now(),
        });
      });
    });

    socket.on('leave_game_room', ({ roomId }: { roomId: string }) => {
      const room = gameRooms.get(roomId);
      if (!room) return;

      room.players = room.players.filter((playerId) => playerId !== userId);
      socket.leave(`game_${roomId}`);
      socket.to(`game_${roomId}`).emit('player_left_game', { roomId, username: user.username });

      if (room.players.length < 2) {
        room.status = 'waiting';
        room.gameState = null;
      }

      if (room.players.length === 0) {
        destroyGameRoom(roomId);
      }
    });

    socket.on('game_input', ({ roomId, direction, shooting }: { roomId: string; direction: number; shooting: boolean }) => {
      const room = gameRooms.get(roomId);
      if (!room?.gameState || !room.players.includes(userId)) return;

      const player = room.gameState.players[userId];
      if (!player || room.gameState.phase !== 'live' || player.hp <= 0) return;

      player.direction = direction;
      player.shooting = shooting;

      const speed = 5;
      let nextX = player.x;
      let nextY = player.y;

      if (direction & 1) nextY -= speed; // W
      if (direction & 2) nextY += speed; // S
      if (direction & 4) nextX -= speed; // A
      if (direction & 8) nextX += speed; // D

      // Boundary check with radius
      nextX = Math.max(DUEL_PLAYER_RADIUS, Math.min(DUEL_WORLD_WIDTH - DUEL_PLAYER_RADIUS, nextX));
      nextY = Math.max(DUEL_PLAYER_RADIUS + 40, Math.min(DUEL_WORLD_HEIGHT - DUEL_PLAYER_RADIUS, nextY));

      // Wall collision check
      if (!checkWallCollision(nextX, nextY, DUEL_PLAYER_RADIUS)) {
        player.x = nextX;
        player.y = nextY;
      } else {
        // Slide along walls - check X and Y separately
        if (!checkWallCollision(nextX, player.y, DUEL_PLAYER_RADIUS)) {
          player.x = nextX;
        } else if (!checkWallCollision(player.x, nextY, DUEL_PLAYER_RADIUS)) {
          player.y = nextY;
        }
      }
    });

    socket.on('game_mouse', ({ roomId, targetX, targetY }: { roomId: string; targetX: number; targetY: number }) => {
      const room = gameRooms.get(roomId);
      if (!room?.gameState) return;

      const player = room.gameState.players[userId];
      if (!player) return;

      player.direction = Math.atan2(targetY - player.y, targetX - player.x);
    });

    socket.on('game_shoot', ({ roomId, targetX, targetY }: { roomId: string; targetX: number; targetY: number }) => {
      const room = gameRooms.get(roomId);
      if (!room?.gameState || !room.players.includes(userId)) return;

      const player = room.gameState.players[userId];
      if (!player || room.gameState.phase !== 'live' || player.hp <= 0) return;

      const now = Date.now();
      if (player.ammo <= 0 || now < player.reloadAt) return;

      const angle = Math.atan2(targetY - player.y, targetX - player.x);
      player.direction = angle;
      player.ammo -= 1;
      
      // Rifle fire rate behavior
      player.reloadAt = now + DUEL_RIFLE_FIRE_RATE;

      room.gameState.shots.push({
        id: generateId(),
        x: player.x + Math.cos(angle) * 30,
        y: player.y + Math.sin(angle) * 30,
        dx: Math.cos(angle) * DUEL_SHOT_SPEED,
        dy: Math.sin(angle) * DUEL_SHOT_SPEED,
        ownerId: userId,
        createdAt: now,
        ttl: DUEL_SHOT_TTL,
      });
    });

    socket.on('disconnect', () => {
      console.log(`User ${user.username} disconnected`);

      gameRooms3D.forEach((room, roomId) => {
        if (!room.players.includes(userId)) return;

        room.players = room.players.filter((playerId) => playerId !== userId);
        if (room.gameState) {
          delete room.gameState.players[userId];
          if (room.players.length < 2 && room.gameState.phase !== 'match_end') {
            room.status = 'waiting';
            room.gameState.phase = 'waiting';
            room.gameState.winnerId = null;
            room.gameState.shots = [];
            room.gameState.roundEndsAt = null;
          }
        }

        io?.to(`game_3d_${roomId}`).emit('player_left_3d', {
          roomId,
          username: user.username,
        });
      });

      onlineUsers.delete(userId);
      io?.emit('online_users', Array.from(onlineUsers.values()));
    });

    // 3D Game Events
    socket.on('join_game_3d', ({ roomId }: { roomId: string }) => {
      let room = gameRooms3D.get(roomId);
      if (!room) {
        room = {
          id: roomId,
          players: [],
          status: 'waiting',
          maxPlayers: 2,
          gameState: {
            players: {},
            shots: [],
            phase: 'waiting',
            winnerId: null,
            round: 1,
            roundEndsAt: null,
          },
        };
        gameRooms3D.set(roomId, room);
      }

      if (room.status === 'ended') {
        socket.emit('game_error', { message: '该 3D 对局已结束' });
        return;
      }

      if (room.players.length >= room.maxPlayers && !room.players.includes(userId)) {
        socket.emit('game_error', { message: '3D 房间已满，仅支持 1v1' });
        return;
      }

      if (!room.players.includes(userId)) {
        const spawn = room.players.length === 0
          ? { x: -12, z: 0, rot: 0 }
          : { x: 12, z: 0, rot: Math.PI };

        room.players.push(userId);
        room.gameState!.players[userId] = {
          id: userId,
          username: user.username,
          x: spawn.x,
          y: 1.2,
          z: spawn.z,
          rotationY: spawn.rot,
          hp: 100,
          maxHp: 100,
          kills: 0,
          deaths: 0,
          score: 0,
          ammo: 1,
          reloadAt: 0,
        };
      }

      socket.join(`game_3d_${roomId}`);
      socket.emit('game_3d_joined', {
        playerId: userId,
        players: Object.values(room.gameState!.players),
      });

      if (room.players.length === 2 && room.status === 'waiting') {
        room.status = 'playing';
        room.gameState!.phase = 'live';
        room.gameState!.winnerId = null;
        room.gameState!.roundEndsAt = null;
      }

      io?.to(`game_3d_${roomId}`).emit('player_joined_3d', {
        roomId,
        username: user.username,
      });
    });

    socket.on('game_3d_input', ({ roomId, x, y, z, rotationY }: { roomId: string; x: number; y: number; z: number; rotationY: number }) => {
      const room = gameRooms3D.get(roomId);
      if (!room?.gameState || !room.players.includes(userId)) return;

      const player = room.gameState.players[userId];
      if (!player || room.gameState.phase === 'match_end') return;

      player.x = Math.max(-28, Math.min(28, x));
      player.y = Math.max(1.0, Math.min(2.2, y));
      player.z = Math.max(-28, Math.min(28, z));
      player.rotationY = rotationY;
    });

    socket.on('game_3d_shoot', ({ roomId, direction }: { roomId: string; direction: { x: number; y: number; z: number } }) => {
      const room = gameRooms3D.get(roomId);
      if (!room?.gameState || !room.players.includes(userId)) return;

      const player = room.gameState.players[userId];
      if (!player || room.gameState.phase !== 'live') return;

      const now = Date.now();
      if (player.ammo <= 0 || now < player.reloadAt) return;

      const norm = Math.sqrt(direction.x * direction.x + direction.y * direction.y + direction.z * direction.z) || 1;
      const ndx = direction.x / norm;
      const ndy = direction.y / norm;
      const ndz = direction.z / norm;

      player.ammo = 0;
      player.reloadAt = now + 1300;

      const shot: Shot3D = {
        id: generateId(),
        x: player.x + ndx * 0.9,
        y: player.y + 0.35,
        z: player.z + ndz * 0.9,
        dx: ndx * DUEL3D_SHOT_SPEED,
        dy: ndy * DUEL3D_SHOT_SPEED,
        dz: ndz * DUEL3D_SHOT_SPEED,
        ownerId: userId,
        createdAt: now,
        ttl: DUEL3D_SHOT_TTL,
      };

      room.gameState.shots.push(shot);
    });

    socket.on('leave_game_3d', ({ roomId }: { roomId: string }) => {
      const room = gameRooms3D.get(roomId);
      if (!room) return;

      room.players = room.players.filter((playerId) => playerId !== userId);
      delete room.gameState?.players[userId];
      socket.leave(`game_3d_${roomId}`);

      if (room.players.length < 2) {
        room.status = 'waiting';
        if (room.gameState) {
          room.gameState.phase = 'waiting';
          room.gameState.winnerId = null;
          room.gameState.roundEndsAt = null;
          room.gameState.shots = [];
        }
      }

      if (room.players.length === 0) {
        gameRooms3D.delete(roomId);
      }
    });
  });


  // Game loop
  const gameLoop = () => {
    gameRooms.forEach((room, roomId) => {
      if (room.status !== 'playing' || !room.gameState) return;

      const state = room.gameState;

      const now = Date.now();

      if (state.phase === 'round_end' && state.roundEndsAt && now >= state.roundEndsAt) {
        state.round += 1;
        resetDuelRound(room);
      }

      Object.values(state.players).forEach((player) => {
        if (player.ammo === 0 && now >= player.reloadAt && state.phase === 'live') {
          player.ammo = DUEL_RIFLE_MAX_AMMO;
        } else if (player.ammo === 0 && player.reloadAt === 0) {
          // Trigger magazine reload
          player.reloadAt = now + DUEL_RIFLE_RELOAD_TIME;
        }
      });

      state.shots = state.shots.filter((shot) => {
        shot.x += shot.dx;
        shot.y += shot.dy;
        shot.ttl -= 16;

        // Wall collision for shots
        if (checkShotWallCollision(shot.x, shot.y)) {
          return false;
        }

        if (shot.ttl <= 0 || shot.x < 0 || shot.x > DUEL_WORLD_WIDTH || shot.y < 0 || shot.y > DUEL_WORLD_HEIGHT) {
          return false;
        }

        const target = Object.values(state.players).find((player) => player.id !== shot.ownerId && player.hp > 0);
        if (target) {
          const dist = Math.sqrt((shot.x - target.x) ** 2 + (shot.y - target.y) ** 2);
          if (dist <= DUEL_PLAYER_RADIUS) {
            target.hp = Math.max(0, target.hp - DUEL_RIFLE_DAMAGE);
            
            if (target.hp <= 0) {
              target.deaths += 1;
              const shooter = state.players[shot.ownerId];
              if (shooter) {
                shooter.kills += 1;
                finishDuelRound(room, shooter.id);
              }
            }
            return false;
          }
        }

        return true;
      });

      // Broadcast game state
      if (io) {
        io.to(`game_${roomId}`).emit('game_state', state);
      }

      if (state.phase === 'match_end') {
        destroyGameRoom(roomId);
      }
    });
  };

  setInterval(gameLoop, 1000 / 60); // 60 FPS

  // 3D Game loop
  const game3DLoop = () => {
    gameRooms3D.forEach((room, roomId) => {
      if (!room.gameState) return;

      const state = room.gameState;
      const now = Date.now();

      if (room.players.length === 2 && room.status === 'waiting' && state.phase !== 'match_end') {
        room.status = 'playing';
        state.phase = 'live';
      }

      if (state.phase === 'round_end' && state.roundEndsAt && now >= state.roundEndsAt) {
        const winner = state.winnerId ? state.players[state.winnerId] : null;
        if (winner && winner.score >= DUEL3D_SCORE_TO_WIN) {
          state.phase = 'match_end';
          room.status = 'ended';
        } else {
          state.round += 1;
          state.phase = room.players.length === 2 ? 'live' : 'waiting';
          state.winnerId = null;
          state.roundEndsAt = null;
          state.shots = [];

          room.players.forEach((playerId, index) => {
            const player = state.players[playerId];
            if (!player) return;
            const spawn = index === 0 ? { x: -12, z: 0, rot: 0 } : { x: 12, z: 0, rot: Math.PI };
            player.x = spawn.x;
            player.y = 1.2;
            player.z = spawn.z;
            player.rotationY = spawn.rot;
            player.hp = player.maxHp;
            player.ammo = 1;
            player.reloadAt = 0;
          });

          if (room.players.length < 2) {
            room.status = 'waiting';
          }
        }
      }

      Object.values(state.players).forEach((player) => {
        if (player.ammo === 0 && now >= player.reloadAt && state.phase === 'live') {
          player.ammo = 1;
        }
      });

      if (state.phase === 'live') {
        state.shots = state.shots.filter((shot) => {
          shot.x += shot.dx;
          shot.y += shot.dy;
          shot.z += shot.dz;
          shot.ttl -= 16;

          if (
            shot.ttl <= 0 ||
            Math.abs(shot.x) > 35 ||
            Math.abs(shot.z) > 35 ||
            shot.y > 6 ||
            shot.y < 0.2
          ) {
            return false;
          }

          const target = Object.values(state.players).find(
            (player) => player.id !== shot.ownerId && player.hp > 0
          );

          if (target) {
            const dist = Math.sqrt(
              (shot.x - target.x) ** 2 +
                (shot.y - (target.y + 0.35)) ** 2 +
                (shot.z - target.z) ** 2
            );

            if (dist <= DUEL3D_PLAYER_RADIUS) {
              target.hp = 0;
              target.deaths += 1;

              const shooter = state.players[shot.ownerId];
              if (shooter) {
                shooter.kills += 1;
                shooter.score += 1;

                state.phase = 'round_end';
                state.winnerId = shooter.id;
                state.roundEndsAt = now + 1800;

                if (shooter.score >= DUEL3D_SCORE_TO_WIN) {
                  state.phase = 'match_end';
                  room.status = 'ended';
                }
              }

              return false;
            }
          }

          return true;
        });
      }

      // Broadcast game state
      if (io) {
        io.to(`game_3d_${roomId}`).emit('game_3d_state', state);
      }

      if (state.phase === 'match_end' && room.status === 'ended') {
        destroyGameRoom3D(roomId);
      }
    });
  };

  setInterval(game3DLoop, 1000 / 60); // 60 FPS

  return io;
}

function startGame(roomId: string) {
  const room = gameRooms.get(roomId);
  if (!room) return;

  room.status = 'playing';
  room.gameState = {
    players: {},
    shots: [],
    round: 1,
    phase: 'live',
    winnerId: null,
    roundEndsAt: null,
  };

  room.players.forEach((playerId, index) => {
    const user = users.get(playerId);
    if (user) {
      room.gameState!.players[playerId] = createDuelPlayerState(user, index);
    }
  });

  if (io) {
    io.to(`game_${roomId}`).emit('game_started', { roomId });
  }
}
