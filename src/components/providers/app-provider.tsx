'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { getSocket, disconnectSocket } from '@/lib/socket';
import { Phone, Video, X, PhoneOff, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface User {
  id: string;
  username: string;
  avatarUrl?: string | null;
}

interface Friend {
  id: string;
  username: string;
  online: boolean;
}

interface Group {
  id: string;
  name: string;
  members: string[];
  createdBy?: string;
}

interface OnlineUser {
  id: string;
  username: string;
}

interface AppNotification {
  id: string;
  type: 'message' | 'game_invite';
  title: string;
  body: string;
  link: string;
  createdAt: number;
  read: boolean;
}

interface ChatPreview {
  friendId: string;
  friendUsername: string;
  senderName: string;
  content: string;
  timestamp: number;
}

interface IncomingMessage {
  id: string;
  from: string;
  to: string | null;
  groupId?: string | null;
  content: string;
  timestamp: number;
}

interface GameInvitePayload {
  id: string;
  fromId: string;
  fromUsername: string;
  roomId: string;
  createdAt: number;
}

interface PendingGameInvite {
  id: string;
  fromId: string;
  fromUsername: string;
  roomId: string;
  createdAt: number;
}

interface CallState {
  status: 'idle' | 'calling' | 'incoming' | 'connected';
  type: 'voice' | 'video';
  target: { id: string; username: string };
  startTime?: number;
}

interface AppContextType {
  user: User | null;
  friends: Friend[];
  groups: Group[];
  onlineUsers: OnlineUser[];
  notifications: AppNotification[];
  chatPreviews: Record<string, ChatPreview>;
  unreadMessageCount: number;
  unreadGameInviteCount: number;
  pendingGameInvites: Record<string, PendingGameInvite>;
  callState: CallState;
  callDuration: number;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startCall: (targetId: string, targetUsername: string, type: 'voice' | 'video') => void;
  acceptCall: () => void;
  rejectCall: () => void;
  endCall: () => void;
  sendSignal: (signal: any) => void;
  markNotificationsRead: (type?: 'message' | 'game_invite') => void;
  markChatRead: (friendId: string) => void;
  setActiveChatFriendId: (friendId: string | null) => void;
  clearPendingGameInvite: (fromId: string) => void;
  updateProfile: (payload: { username?: string; avatarUrl?: string | null }) => void;
  removeNotification: (id: string) => void;
  logout: () => void;
}

const AppContext = createContext<AppContextType | null>(null);

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [chatPreviews, setChatPreviews] = useState<Record<string, ChatPreview>>({});
  const [pendingGameInvites, setPendingGameInvites] = useState<Record<string, PendingGameInvite>>({});
  const [callState, setCallState] = useState<CallState>({
    status: 'idle',
    type: 'voice',
    target: { id: '', username: '' },
  });
  const [callDuration, setCallDuration] = useState(0);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [isReady, setIsReady] = useState(false);
  const friendsRef = useRef<Friend[]>([]);
  const userRef = useRef<User | null>(null);
  const onlineUsersRef = useRef<OnlineUser[]>([]);
  const activeChatFriendIdRef = useRef<string | null>(null);
  const callTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  const createPeerConnection = useCallback((targetId: string) => {
    if (pcRef.current) {
      pcRef.current.close();
    }

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        const socket = getSocket();
        socket.emit('webrtc_signal', { to: targetId, signal: { type: 'candidate', candidate: event.candidate } });
      }
    };

    pc.ontrack = (event) => {
      console.log('Received remote track:', event.track.kind, event.streams[0]);
      setRemoteStream(event.streams[0]);
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = event.streams[0];
      }
    };

    pcRef.current = pc;
    return pc;
  }, []);

  useEffect(() => {
    const socket = getSocket();

    socket.on('webrtc_signal', async ({ from, signal }: { from: string; signal: any }) => {
      console.log('Received WebRTC signal from', from, signal.type);
      
      if (!pcRef.current && (signal.type === 'offer' || signal.type === 'candidate')) {
        // If we get an offer but no PC, we might be the receiver who just accepted
        // or we need to wait for acceptance. For now, we assume acceptCall handles PC creation.
      }

      const pc = pcRef.current;
      if (!pc) return;

      try {
        if (signal.type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('webrtc_signal', { to: from, signal: answer });
        } else if (signal.type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal));
        } else if (signal.type === 'candidate') {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      } catch (err) {
        console.error('WebRTC signaling error:', err);
      }
    });

    return () => {
      socket.off('webrtc_signal');
    };
  }, []);

  useEffect(() => {
    if (callState.status === 'connected') {
      setCallDuration(0);
      callTimerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);
    } else {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
      if (callState.status === 'idle') {
        setCallDuration(0);
      }
    }
    return () => {
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    };
  }, [callState.status]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const stopTracks = (stream: MediaStream | null) => {
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }
  };

  useEffect(() => {
    friendsRef.current = friends;
  }, [friends]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    onlineUsersRef.current = onlineUsers;
  }, [onlineUsers]);

  const isOwnSender = (sender: string, currentUser: User | null) => {
    if (!currentUser) return false;
    return (
      sender === currentUser.id ||
      sender === currentUser.username ||
      sender === `demo_${currentUser.username}`
    );
  };

  const resolveFriendBySender = (sender: string, list: Friend[]) => {
    return list.find(
      (friend) =>
        sender === friend.id ||
        sender === friend.username ||
        sender === `demo_${friend.username}`
    );
  };

  const resolveFriendByIdOrName = (value: string, list: Friend[]) => {
    return list.find(
      (friend) =>
        value === friend.id ||
        value === friend.username ||
        value === `demo_${friend.username}`
    );
  };

  const mergeOnlineStatus = useCallback((list: Friend[], onlineList: OnlineUser[]) => {
    const onlineIds = new Set(onlineList.map((entry) => entry.id));
    return list.map((friend) => ({
      ...friend,
      online: onlineIds.has(friend.id),
    }));
  }, []);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userStr = localStorage.getItem('user');

    if (!token || !userStr) {
      router.push('/login');
      return;
    }

    const userData = JSON.parse(userStr) as User;
    const normalizedUser: User = {
      ...userData,
      avatarUrl: userData.avatarUrl ?? null,
    };
    setUser(normalizedUser);

    const socket = getSocket();

    const applyServerUser = (serverUser: { id: string; username: string }) => {
      setUser((prev) => {
        const next: User = {
          id: serverUser.id,
          username: serverUser.username,
          avatarUrl: prev?.avatarUrl ?? normalizedUser.avatarUrl ?? null,
        };
        localStorage.setItem('user', JSON.stringify(next));
        return next;
      });
    };

    socket.on('auth_success', (data: { user: { id: string; username: string } }) => {
      console.log('Socket authenticated:', data.user);
      applyServerUser(data.user);
    });

    socket.on('user_updated', (data: { user: { id: string; username: string } }) => {
      applyServerUser(data.user);
    });

    socket.on('rename_error', (data: { message: string }) => {
      console.log('Rename failed:', data.message);
    });

    socket.on('friends_list', (data: Friend[]) => {
      setFriends(mergeOnlineStatus(data, onlineUsersRef.current));
    });

    socket.on('groups_list', (data: Group[]) => {
      setGroups(data);
    });

    socket.on('group_created', (data: Group) => {
      setGroups((prev) => {
        if (prev.some((group) => group.id === data.id)) {
          return prev;
        }
        return [...prev, data];
      });

      socket.emit('get_groups', {});
    });

    socket.on('online_users', (data: OnlineUser[]) => {
      setOnlineUsers(data);
      setFriends((prev) => mergeOnlineStatus(prev, data));
    });

    socket.on('connect_error', () => {
      console.log('Socket connection failed, will retry');
    });

    socket.on('message', (message: IncomingMessage) => {
      if (message.groupId) {
        return;
      }

      const currentUser = userRef.current ?? normalizedUser;
      const senderFriend = resolveFriendBySender(message.from, friendsRef.current);
      const toFriend = message.to
        ? resolveFriendByIdOrName(message.to, friendsRef.current)
        : undefined;

      const relatedFriend = isOwnSender(message.from, currentUser) ? toFriend : senderFriend;
      const senderName = isOwnSender(message.from, currentUser)
        ? currentUser.username
        : senderFriend?.username || message.from;

      let displayContent = message.content;
      if (message.content.startsWith('__ATTACHMENT__')) {
        try {
          const attachment = JSON.parse(message.content.replace('__ATTACHMENT__', ''));
          displayContent = attachment.kind === 'image' ? '[图片]' : `[文件] ${attachment.name}`;
        } catch {
          displayContent = '[附件]';
        }
      }

      if (relatedFriend) {
        setChatPreviews((prev) => ({
          ...prev,
          [relatedFriend.id]: {
            friendId: relatedFriend.id,
            friendUsername: relatedFriend.username,
            senderName,
            content: displayContent,
            timestamp: message.timestamp || Date.now(),
          },
        }));
      }

      if (isOwnSender(message.from, currentUser)) return;

      const targetLink = senderFriend ? `/app/chat/${senderFriend.id}` : '/app/chat';
      const isActiveChat =
        !!senderFriend && activeChatFriendIdRef.current === senderFriend.id;

      setNotifications((prev) => {
        if (prev.some((n) => n.id === `msg_${message.id}`)) return prev;
        return [
          {
            id: `msg_${message.id}`,
            type: 'message' as const,
            title: `${senderName} 发来新消息`,
            body: displayContent,
            link: targetLink,
            createdAt: message.timestamp || Date.now(),
            read: isActiveChat,
          },
          ...prev,
        ].slice(0, 50);
      });
    });

    socket.on('game_invite', (invite: GameInvitePayload) => {
      setPendingGameInvites((prev) => ({
        ...prev,
        [invite.fromId]: invite,
      }));

      setNotifications((prev) => {
        if (prev.some((n) => n.id === `invite_${invite.id}`)) return prev;
        return [
          {
            id: `invite_${invite.id}`,
            type: 'game_invite' as const,
            title: `${invite.fromUsername} 邀请你一起游戏`,
            body: '点击进入聊天后可接受对局邀请',
            link: `/app/chat/${invite.fromId}`,
            createdAt: invite.createdAt || Date.now(),
            read: false,
          },
          ...prev,
        ].slice(0, 50);
      });
    });

    socket.on('incoming_call', ({ from, type }: { from: { id: string; username: string }; type: 'voice' | 'video' }) => {
      setCallState({
        status: 'incoming',
        type,
        target: from,
      });
    });

    socket.on('call_accepted', async ({ from }: { from: { id: string; username: string } }) => {
      setCallState(prev => ({
        ...prev,
        status: 'connected',
      }));

      // Create offer when call is accepted
      const pc = pcRef.current;
      if (pc) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit('webrtc_signal', { to: from.id, signal: offer });
        } catch (err) {
          console.error('Failed to create offer:', err);
        }
      }
    });

    socket.on('call_rejected', () => {
      setCallState({
        status: 'idle',
        type: 'voice',
        target: { id: '', username: '' },
      });
      stopTracks(localStream);
      setLocalStream(null);
    });

    socket.on('call_ended', () => {
      setCallState({
        status: 'idle',
        type: 'voice',
        target: { id: '', username: '' },
      });
      stopTracks(localStream);
      setLocalStream(null);
      setRemoteStream(null);
    });

    // Request initial data
    socket.emit('get_groups', {});
    // Request friends list
    socket.emit('get_friends', {});

    setIsReady(true);

    return () => {
      socket.off('auth_success');
      socket.off('user_updated');
      socket.off('rename_error');
      socket.off('friends_list');
      socket.off('groups_list');
      socket.off('group_created');
      socket.off('online_users');
      socket.off('connect_error');
      socket.off('message');
      socket.off('game_invite');
      socket.off('incoming_call');
      socket.off('call_accepted');
      socket.off('call_rejected');
      socket.off('call_ended');
      socket.off('webrtc_signal');
      disconnectSocket();
    };
  }, [router]);

  const unreadMessageCount = notifications.filter((n) => !n.read && n.type === 'message').length;
  const unreadGameInviteCount = notifications.filter((n) => !n.read && n.type === 'game_invite').length;

  const markNotificationsRead = useCallback((type?: 'message' | 'game_invite') => {
    setNotifications((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        const shouldMark = type ? n.type === type : true;
        if (shouldMark && !n.read) {
          changed = true;
          return { ...n, read: true };
        }
        return n;
      });
      return changed ? next : prev;
    });
  }, []);

  const markChatRead = useCallback((friendId: string) => {
    const link = `/app/chat/${friendId}`;
    setNotifications((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        if (n.type === 'message' && n.link === link && !n.read) {
          changed = true;
          return { ...n, read: true };
        }
        return n;
      });
      return changed ? next : prev;
    });
  }, []);

  const setActiveChatFriendId = useCallback((friendId: string | null) => {
    activeChatFriendIdRef.current = friendId;
  }, []);

  const startCall = useCallback(async (targetId: string, targetUsername: string, type: 'voice' | 'video') => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === 'video'
      });
      setLocalStream(stream);
      
      const pc = createPeerConnection(targetId);
      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      const socket = getSocket();
      socket.emit('call_user', { to: targetId, type });
      setCallState({
        status: 'calling',
        type,
        target: { id: targetId, username: targetUsername },
      });
    } catch (err) {
      console.error('Failed to get local stream:', err);
    }
  }, [createPeerConnection]);

  const acceptCall = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callState.type === 'video'
      });
      setLocalStream(stream);

      const pc = createPeerConnection(callState.target.id);
      stream.getTracks().forEach(track => pc.addTrack(track, stream));

      const socket = getSocket();
      socket.emit('accept_call', { to: callState.target.id });
      setCallState(prev => ({ ...prev, status: 'connected' }));
    } catch (err) {
      console.error('Failed to get local stream for acceptance:', err);
    }
  }, [callState.target.id, callState.type, createPeerConnection]);

  const rejectCall = useCallback(() => {
    const socket = getSocket();
    socket.emit('reject_call', { to: callState.target.id });
    setCallState({
      status: 'idle',
      type: 'voice',
      target: { id: '', username: '' },
    });
    stopTracks(localStream);
    setLocalStream(null);
  }, [callState.target.id, localStream]);

  const endCall = useCallback(() => {
    const socket = getSocket();
    socket.emit('end_call', { to: callState.target.id });
    setCallState({
      status: 'idle',
      type: 'voice',
      target: { id: '', username: '' },
    });
    stopTracks(localStream);
    setLocalStream(null);
    setRemoteStream(null);
  }, [callState.target.id, localStream]);

  const sendSignal = useCallback((signal: any) => {
    const socket = getSocket();
    socket.emit('webrtc_signal', { to: callState.target.id, signal });
  }, [callState.target.id]);

  const clearPendingGameInvite = useCallback((fromId: string) => {
    setPendingGameInvites((prev) => {
      if (!prev[fromId]) return prev;
      const next = { ...prev };
      delete next[fromId];
      return next;
    });
  }, []);

  const updateProfile = useCallback(
    (payload: { username?: string; avatarUrl?: string | null }) => {
      const nextName = payload.username?.trim();

      setUser((prev) => {
        if (!prev) return prev;
        const next: User = {
          ...prev,
          avatarUrl:
            payload.avatarUrl === undefined ? prev.avatarUrl ?? null : payload.avatarUrl,
          username: nextName ? nextName : prev.username,
        };
        localStorage.setItem('user', JSON.stringify(next));
        return next;
      });

      if (nextName) {
        const socket = getSocket();
        socket.emit('rename_user', { username: nextName });
      }
    },
    []
  );

  const removeNotification = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.filter((n) => n.id !== id);
      return next.length === prev.length ? prev : next;
    });
  }, []);

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    disconnectSocket();
    router.push('/login');
  };

  if (!isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-muted-foreground font-mono">加载中...</p>
        </div>
      </div>
    );
  }

  return (
    <AppContext.Provider
      value={{
        user,
        friends,
        groups,
        onlineUsers,
        notifications,
        chatPreviews,
        unreadMessageCount,
        unreadGameInviteCount,
        pendingGameInvites,
        callState,
        callDuration,
        localStream,
        remoteStream,
        startCall,
        acceptCall,
        rejectCall,
        endCall,
        sendSignal,
        markNotificationsRead,
        markChatRead,
        setActiveChatFriendId,
        clearPendingGameInvite,
        updateProfile,
        removeNotification,
        logout,
      }}
    >
      {children}

      {/* Hidden audio for voice calls or as fallback */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Call Modal */}
      {callState.status !== 'idle' && (
        <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-card border border-border/50 w-full max-w-sm rounded-3xl p-8 flex flex-col items-center gap-6 shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="relative">
              <div className="w-24 h-24 rounded-full bg-primary/10 flex items-center justify-center">
                {callState.type === 'video' ? (
                  <Video className="w-10 h-10 text-primary animate-pulse" />
                ) : (
                  <Phone className="w-10 h-10 text-primary animate-pulse" />
                )}
              </div>
              {callState.status === 'connected' && (
                <div className="absolute -bottom-1 -right-1 w-6 h-6 bg-green-500 rounded-full border-4 border-card" />
              )}
            </div>

            <div className="text-center">
              <h3 className="text-xl font-bold mb-1">{callState.target.username}</h3>
              <p className="text-muted-foreground text-sm font-medium">
                {callState.status === 'calling' && '正在呼叫...'}
                {callState.status === 'incoming' && `发来${callState.type === 'video' ? '视频' : '语音'}通话`}
                {callState.status === 'connected' && '正在通话中'}
              </p>
            </div>

            {callState.status === 'connected' && (
              <div className="w-full py-4 flex flex-col items-center gap-4">
                <div className="text-primary font-mono text-lg animate-pulse">{formatDuration(callDuration)}</div>
                <div className="w-full h-48 bg-secondary/30 rounded-2xl flex flex-col items-center justify-center border border-border/50 overflow-hidden relative">
                  {callState.type === 'video' ? (
                    <>
                      {localStream && (
                        <video 
                          autoPlay 
                          muted 
                          playsInline 
                          className="w-full h-full object-cover"
                          ref={(el) => { if (el) el.srcObject = localStream; }}
                        />
                      )}
                      <div className="absolute bottom-2 right-2 w-24 h-32 bg-black rounded-lg border border-white/20 overflow-hidden">
                        {remoteStream ? (
                          <video 
                            autoPlay 
                            playsInline 
                            className="w-full h-full object-cover"
                            ref={(el) => { if (el) el.srcObject = remoteStream; }}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-white/40 text-center p-2">
                            等待对方视频...
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center">
                        <Phone className="w-8 h-8 text-primary" />
                      </div>
                      <p className="text-xs text-muted-foreground/60 italic">语音通话进行中</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-6 mt-2">
              {callState.status === 'incoming' ? (
                <>
                  <Button
                    size="icon"
                    className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 shadow-lg shadow-red-500/20"
                    onClick={rejectCall}
                  >
                    <PhoneOff className="w-6 h-6" />
                  </Button>
                  <Button
                    size="icon"
                    className="w-14 h-14 rounded-full bg-green-500 hover:bg-green-600 shadow-lg shadow-green-500/20"
                    onClick={acceptCall}
                  >
                    <Check className="w-6 h-6" />
                  </Button>
                </>
              ) : (
                <Button
                  size="icon"
                  className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 shadow-lg shadow-red-500/20"
                  onClick={endCall}
                >
                  <PhoneOff className="w-6 h-6" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </AppContext.Provider>
  );
}
