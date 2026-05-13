'use client';

import { useEffect, useState, useRef, use, useMemo, useCallback, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/providers/app-provider';
import { getSocket } from '@/lib/socket';
import { Button } from '@/components/ui/button';
import {
  ArrowLeft,
  Users,
  Phone,
  Video,
  MonitorUp,
  MoreHorizontal,
  Smile,
  Folder,
  ImageIcon,
  Scissors,
  Clock,
  X,
  Gamepad2,
} from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { domToDataUrl } from 'modern-screenshot';

interface Message {
  id: string;
  from: string;
  to: string | null;
  groupId: string | null;
  content: string;
  timestamp: number;
}

interface GroupMember {
  id: string;
  username: string;
  online: boolean;
}

interface AttachmentContent {
  kind: 'image' | 'file';
  name: string;
  mime: string;
  size: number;
  dataUrl?: string;
  source?: 'image' | 'screenshot' | 'file';
}

interface GroupScreenShareSignal {
  groupId: string;
  fromId: string;
  fromUsername: string;
}

interface GroupScreenShareTargets {
  groupId: string;
  targetIds: string[];
}

export default function GroupDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const router = useRouter();
  const { user, groups, startCall } = useApp();

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [sending, setSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const [screenPreviewOpen, setScreenPreviewOpen] = useState(false);
  const [screenshotMode, setScreenshotMode] = useState<{ active: boolean; dataUrl: string; startX: number; startY: number; currentX: number; currentY: number; isDragging: boolean } | null>(null);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteScreenShare, setRemoteScreenShare] = useState<{ fromId: string; fromUsername: string; stream: MediaStream | null } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<ReturnType<typeof getSocket> | null>(null);
  const screenPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingScreenIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const group = groups.find((g) => g.id === resolvedParams.id);

  const emojiList = useMemo(
    () => ['😀', '😁', '😂', '🤣', '😊', '😍', '😎', '🤝', '👍', '🙏', '🔥', '🎯'],
    []
  );

  const createScreenOfferToTarget = useCallback(
    async (targetId: string, stream: MediaStream, socket: ReturnType<typeof getSocket>) => {
      if (!targetId || targetId === user?.id) return;

      const peerKey = `send:${targetId}`;
      if (screenPeersRef.current.has(peerKey)) return;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        socket.emit('group_screen_share_ice', {
          groupId: resolvedParams.id,
          to: targetId,
          candidate: event.candidate.toJSON(),
        });
      };

      screenPeersRef.current.set(peerKey, pc);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      socket.emit('group_screen_share_offer', {
        groupId: resolvedParams.id,
        to: targetId,
        offer: pc.localDescription ?? offer,
      });
    },
    [resolvedParams.id, user?.id]
  );

  const resolveSenderKey = (sender: string) => {
    if (!sender) return sender;
    if (user && (sender === user.id || sender === user.username || sender === `demo_${user.username}`)) {
      return 'me';
    }

    const matchedMember = members.find(
      (member) => sender === member.id || sender === member.username || sender === `demo_${member.username}`
    );

    return matchedMember?.id || sender;
  };

  const parsedMessages = useMemo(() => {
    return messages.map((message) => {
      if (!message.content.startsWith('__ATTACHMENT__')) {
        return { ...message, attachment: null as AttachmentContent | null };
      }

      try {
        const attachment = JSON.parse(message.content.replace('__ATTACHMENT__', '')) as AttachmentContent;
        return { ...message, attachment };
      } catch {
        return { ...message, attachment: null as AttachmentContent | null };
      }
    });
  }, [messages]);
  const activeScreenStream = isScreenSharing ? localScreenStream : remoteScreenShare?.stream || null;

  useEffect(() => {
    if (!group) {
      router.push('/app/chat');
      return;
    }

    const socket = getSocket();
    socketRef.current = socket;

    socket.emit('get_messages', { targetId: resolvedParams.id, type: 'group' });
    socket.emit('get_group_members', { groupId: resolvedParams.id });

    const handleMessagesHistory = (history: Message[]) => {
      setMessages(history);
    };

    const handleGroupMembers = (data: { groupId: string; members: GroupMember[] }) => {
      if (data.groupId === resolvedParams.id) {
        setMembers(data.members);
      }
    };

    const handleIncomingMessage = (message: Message) => {
      if (message.groupId === resolvedParams.id) {
        setMessages((prev) => {
          // Strong deduplication: check by ID first
          if (prev.some(m => m.id === message.id)) return prev;
          
          // For own messages, try to find and replace optimistic local version
          if (resolveSenderKey(message.from) === 'me') {
            // More flexible matching: same content, within 30 seconds
            const localIdx = prev.findIndex(m => 
              m.id.startsWith('local_') && 
              m.content === message.content &&
              Math.abs(m.timestamp - message.timestamp) < 30000
            );
            if (localIdx !== -1) {
              const next = [...prev];
              next[localIdx] = message;
              return next;
            }
          }
          
          return [...prev, message];
        });
      }
    };

    const closeScreenPeer = (key: string) => {
      const pc = screenPeersRef.current.get(key);
      if (!pc) return;
      pc.close();
      screenPeersRef.current.delete(key);
      pendingScreenIceRef.current.delete(key);
    };

    const handleScreenShareStarted = (payload: GroupScreenShareSignal) => {
      if (payload.groupId !== resolvedParams.id || payload.fromId === user?.id) return;
      showTip(`${payload.fromUsername} 开始共享屏幕`);
    };

    const handleScreenShareTargets = async (payload: GroupScreenShareTargets) => {
      if (payload.groupId !== resolvedParams.id) return;
      const stream = localScreenStreamRef.current;
      if (!stream || payload.targetIds.length === 0) return;

      const socketClient = socketRef.current || getSocket();
      await Promise.all(
        payload.targetIds.map((targetId) => createScreenOfferToTarget(targetId, stream, socketClient))
      );
    };

    const handleScreenShareOffer = async (payload: GroupScreenShareSignal & { offer: RTCSessionDescriptionInit }) => {
      if (payload.groupId !== resolvedParams.id || payload.fromId === user?.id) return;

      const socketClient = socketRef.current || getSocket();
      const peerKey = `recv:${payload.fromId}`;
      closeScreenPeer(peerKey);

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });

      pc.ontrack = (event) => {
        const stream = event.streams[0];
        setRemoteScreenShare({ fromId: payload.fromId, fromUsername: payload.fromUsername, stream });
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        socketClient.emit('group_screen_share_ice', {
          groupId: resolvedParams.id,
          to: payload.fromId,
          candidate: event.candidate.toJSON(),
        });
      };

      screenPeersRef.current.set(peerKey, pc);
      await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
      const pendingCandidates = pendingScreenIceRef.current.get(peerKey) || [];
      for (const candidate of pendingCandidates) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      }
      pendingScreenIceRef.current.delete(peerKey);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      socketClient.emit('group_screen_share_answer', {
        groupId: resolvedParams.id,
        to: payload.fromId,
        answer,
      });
    };

    const handleScreenShareAnswer = async (payload: GroupScreenShareSignal & { answer: RTCSessionDescriptionInit }) => {
      if (payload.groupId !== resolvedParams.id) return;
      const peerKey = `send:${payload.fromId}`;
      const pc = screenPeersRef.current.get(peerKey);
      if (!pc) return;
      await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
    };

    const handleScreenShareIce = async (payload: GroupScreenShareSignal & { candidate: RTCIceCandidateInit }) => {
      if (payload.groupId !== resolvedParams.id) return;

      const sendKey = `send:${payload.fromId}`;
      const recvKey = `recv:${payload.fromId}`;
      const pc = screenPeersRef.current.get(sendKey) || screenPeersRef.current.get(recvKey);
      const peerKey = screenPeersRef.current.has(sendKey) ? sendKey : recvKey;
      if (!pc || !pc.remoteDescription) {
        const pendingCandidates = pendingScreenIceRef.current.get(peerKey) || [];
        pendingCandidates.push(payload.candidate);
        pendingScreenIceRef.current.set(peerKey, pendingCandidates);
        return;
      }
      await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
    };

    const handleScreenShareStopped = (payload: GroupScreenShareSignal) => {
      if (payload.groupId !== resolvedParams.id) return;

      closeScreenPeer(`recv:${payload.fromId}`);
      setRemoteScreenShare((prev) => (prev?.fromId === payload.fromId ? null : prev));
      setScreenPreviewOpen(false);

      if (payload.fromId !== user?.id) {
        showTip(`${payload.fromUsername} 已停止共享`);
      }
    };

    socket.on('messages_history', handleMessagesHistory);
    socket.on('group_members', handleGroupMembers);
    socket.on('message', handleIncomingMessage);
    socket.on('group_screen_share_started', handleScreenShareStarted);
    socket.on('group_screen_share_targets', handleScreenShareTargets);
    socket.on('group_screen_share_offer', handleScreenShareOffer);
    socket.on('group_screen_share_answer', handleScreenShareAnswer);
    socket.on('group_screen_share_ice', handleScreenShareIce);
    socket.on('group_screen_share_stopped', handleScreenShareStopped);

    return () => {
      socket.off('messages_history', handleMessagesHistory);
      socket.off('group_members', handleGroupMembers);
      socket.off('message', handleIncomingMessage);
      socket.off('group_screen_share_started', handleScreenShareStarted);
      socket.off('group_screen_share_targets', handleScreenShareTargets);
      socket.off('group_screen_share_offer', handleScreenShareOffer);
      socket.off('group_screen_share_answer', handleScreenShareAnswer);
      socket.off('group_screen_share_ice', handleScreenShareIce);
      socket.off('group_screen_share_stopped', handleScreenShareStopped);
    };
  }, [resolvedParams.id, group, router, user?.id, isScreenSharing, createScreenOfferToTarget]);

  useEffect(() => {
    return () => {
      const socket = socketRef.current || getSocket();
      if (localScreenStreamRef.current) {
        socket.emit('group_screen_share_stop', { groupId: resolvedParams.id });
      }

      localScreenStreamRef.current?.getTracks().forEach((track) => track.stop());
      localScreenStreamRef.current = null;
      setLocalScreenStream(null);
      setIsScreenSharing(false);
      setScreenPreviewOpen(false);

      screenPeersRef.current.forEach((pc) => pc.close());
      screenPeersRef.current.clear();
      pendingScreenIceRef.current.clear();
      setRemoteScreenShare(null);
    };
  }, [resolvedParams.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const handleClickOutside = () => {
      setShowEmojiPicker(false);
      setShowMoreMenu(false);
    };

    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!bannerText) return;
    const timer = setTimeout(() => setBannerText(null), 2200);
    return () => clearTimeout(timer);
  }, [bannerText]);

  const showTip = (text: string) => setBannerText(text);

  const insertEmoji = (emoji: string) => {
    setInputValue((prev) => prev + emoji);
    setShowEmojiPicker(false);
    textareaRef.current?.focus();
  };

  const sendAttachment = (attachment: AttachmentContent) => {
    const socket = socketRef.current || getSocket();
    const content = `__ATTACHMENT__${JSON.stringify(attachment)}`;
    const now = Date.now();
    
    // Optimistic update
    const localMsg: Message = {
      id: `local_${now}_${Math.random().toString(36).slice(2, 7)}`,
      from: user?.username || 'me',
      to: null,
      groupId: resolvedParams.id,
      content,
      timestamp: now,
    };
    setMessages((prev) => [...prev, localMsg]);

    socket.emit('send_message', {
      to: resolvedParams.id,
      content,
      type: 'group',
    });
  };

  const handleFileSelection = (event: ChangeEvent<HTMLInputElement>, source: AttachmentContent['source']) => {
    const file = event.target.files?.[0];
    if (!file) return;

    showTip('正在准备发送...');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
      const attachment: AttachmentContent = {
        kind: file.type.startsWith('image/') ? 'image' : 'file',
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl: dataUrl,
        source,
      };
      sendAttachment(attachment);
      showTip(file.type.startsWith('image/') ? '图片已发送' : '文件已发送');
    };

    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleSend = () => {
    if (!inputValue.trim() || sending) return;
    setSending(true);

    const socket = socketRef.current || getSocket();
    const content = inputValue.trim();
    const now = Date.now();

    // Optimistic update
    const localMsg: Message = {
      id: `local_${now}_${Math.random().toString(36).slice(2, 7)}`,
      from: user?.username || 'me',
      to: null,
      groupId: resolvedParams.id,
      content,
      timestamp: now,
    };
    setMessages((prev) => [...prev, localMsg]);

    socket.emit('send_message', {
      to: resolvedParams.id,
      content,
      type: 'group',
    });

    setInputValue('');
    setTimeout(() => setSending(false), 200);
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getCallableMember = () => {
    if (!user) return null;
    return members.find((member) => member.id !== user.id && member.online) || null;
  };

  const handleVoiceCall = () => {
    const target = getCallableMember();
    if (!target) {
      showTip('暂无可呼叫的在线成员');
      return;
    }

    startCall(target.id, target.username, 'voice');
    showTip(`正在呼叫 ${target.username}（语音）`);
  };

  const handleVideoCall = () => {
    const target = getCallableMember();
    if (!target) {
      showTip('暂无可呼叫的在线成员');
      return;
    }

    startCall(target.id, target.username, 'video');
    showTip(`正在呼叫 ${target.username}（视频）`);
  };

  const stopScreenShare = () => {
    const socket = socketRef.current || getSocket();

    localScreenStreamRef.current?.getTracks().forEach((track) => track.stop());
    localScreenStreamRef.current = null;
    setLocalScreenStream(null);
    setIsScreenSharing(false);
    setScreenPreviewOpen(false);

    screenPeersRef.current.forEach((pc) => pc.close());
    screenPeersRef.current.clear();
    pendingScreenIceRef.current.clear();

    socket.emit('group_screen_share_stop', { groupId: resolvedParams.id });
  };

  const handleScreenShare = async () => {
    if (isScreenSharing) {
      stopScreenShare();
      showTip('已停止屏幕共享');
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      showTip('当前浏览器不支持实时屏幕共享');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        showTip('未获取到屏幕画面');
        return;
      }

      localScreenStreamRef.current = stream;
      setLocalScreenStream(stream);
      setIsScreenSharing(true);

      const socket = socketRef.current || getSocket();
      socket.emit('group_screen_share_start', { groupId: resolvedParams.id });

      const targets = members.filter((member) => user?.id && member.id && member.id !== user.id);
      await Promise.all(
        targets.map((member) => createScreenOfferToTarget(member.id, stream, socket))
      );

      videoTrack.onended = () => {
        stopScreenShare();
      };

      showTip('已开始实时屏幕共享');
    } catch (err) {
      console.error('Screen share error:', err);
      showTip('屏幕共享失败');
    }
  };
  const handleScreenshot = async () => {
    try {
      showTip('正在准备截图...');
      const dataUrl = await domToDataUrl(document.body, {
        features: {
          removeControlCharacter: true,
        },
        scale: window.devicePixelRatio || 1,
        backgroundColor: '#ffffff',
        width: window.innerWidth,
        height: window.innerHeight,
      });

      setScreenshotMode({
        active: true,
        dataUrl,
        startX: 0,
        startY: 0,
        currentX: 0,
        currentY: 0,
        isDragging: false
      });
      showTip('请在浏览器内拖拽选择截图区域');
    } catch (err) {
      console.error('Screenshot error:', err);
      showTip('截图失败');
    }
  };

  const confirmScreenshot = () => {
    if (!screenshotMode) return;
    const { dataUrl, startX, startY, currentX, currentY } = screenshotMode;
    
    const x = Math.min(startX, currentX);
    const y = Math.min(startY, currentY);
    const width = Math.abs(startX - currentX);
    const height = Math.abs(startY - currentY);

    if (width < 10 || height < 10) {
      const attachment: AttachmentContent = {
        kind: 'image',
        name: `screenshot_${new Date().getTime()}.png`,
        mime: 'image/png',
        size: Math.round(dataUrl.length * 0.75),
        dataUrl: dataUrl,
        source: 'screenshot',
      };
      sendAttachment(attachment);
      setScreenshotMode(null);
      showTip('已发送全屏截图');
      return;
    }

    const img = new Image();
    img.src = dataUrl;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = window.devicePixelRatio || 1;
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(
          img, 
          x * scale, y * scale, width * scale, height * scale, 
          0, 0, width * scale, height * scale
        );
      }
      
      const croppedDataUrl = canvas.toDataURL('image/png', 1.0);
      const attachment: AttachmentContent = {
        kind: 'image',
        name: `screenshot_${new Date().getTime()}.png`,
        mime: 'image/png',
        size: Math.round(croppedDataUrl.length * 0.75),
        dataUrl: croppedDataUrl,
        source: 'screenshot',
      };
      sendAttachment(attachment);
      setScreenshotMode(null);
      showTip('截图已发送');
    };
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    setScreenshotMode(prev => prev ? { 
      ...prev, 
      isDragging: true, 
      startX: touch.clientX, 
      startY: touch.clientY, 
      currentX: touch.clientX, 
      currentY: touch.clientY 
    } : null);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (screenshotMode?.isDragging) {
      const touch = e.touches[0];
      setScreenshotMode(prev => prev ? { ...prev, currentX: touch.clientX, currentY: touch.clientY } : null);
    }
  };

  const handleTouchEnd = () => {
    setScreenshotMode(prev => prev ? { ...prev, isDragging: false } : null);
  };

  const handleImagePick = () => imageInputRef.current?.click();
  const handleFilePick = () => fileInputRef.current?.click();

  const handleDownloadFile = (dataUrl: string, fileName: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const clearLocalChat = () => {
    setMessages([]);
    setShowMoreMenu(false);
    showTip('当前聊天显示已清空');
  };

  if (!group) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">加载中...</div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-background overflow-hidden">
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        <div className="p-4 border-b border-border/50 bg-card/40 flex items-center gap-4 h-[72px] flex-shrink-0 z-20">
          <Link href="/app/chat" className="md:hidden">
            <Button variant="ghost" size="icon">
              <ArrowLeft className="w-5 h-5" />
            </Button>
          </Link>

          <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center flex-shrink-0">
            <Users className="w-5 h-5 text-blue-500" />
          </div>

          <div className="flex-1 min-w-0">
            <h2 className="font-semibold text-lg truncate">{group.name}</h2>
            <p className="text-xs text-muted-foreground">{members.length} 位成员</p>
          </div>

          <div className="hidden md:flex items-center gap-5 text-muted-foreground mr-2 relative">
            <Link href="/app/game" className="hover:text-[#00ff88] transition-colors" title="游戏">
              <Gamepad2 className="w-5 h-5" />
            </Link>
            <button className="hover:text-[#00ff88] transition-colors" title="语音通话" onClick={handleVoiceCall}>
              <Phone className="w-5 h-5" />
            </button>
            <button className="hover:text-[#00ff88] transition-colors" title="视频通话" onClick={handleVideoCall}>
              <Video className="w-5 h-5" />
            </button>
            <button
              className={cn('transition-colors', isScreenSharing ? 'text-red-400 hover:text-red-300' : 'hover:text-[#00ff88]')}
              title={isScreenSharing ? '停止共享' : '屏幕共享'}
              onClick={handleScreenShare}
            >
              <MonitorUp className="w-5 h-5" />
            </button>
            <button
              className="hover:text-[#00ff88] transition-colors relative"
              title="更多"
              onClick={(e) => {
                e.stopPropagation();
                setShowMoreMenu((v) => !v);
              }}
            >
              <MoreHorizontal className="w-5 h-5" />
              {showMoreMenu && (
                <div className="absolute right-0 top-10 w-44 rounded-xl border border-gray-200 bg-white shadow-lg p-2 z-30 text-sm text-gray-700">
                  <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100" onClick={clearLocalChat}>
                    清空本地显示
                  </button>
                </div>
              )}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 md:p-6 space-y-4 md:space-y-6 bg-card/10 relative scroll-smooth custom-scrollbar">
          {bannerText && (
            <div className="fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">
              {bannerText}
            </div>
          )}

          {(isScreenSharing || remoteScreenShare) && (
            <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
              <div className="mb-2 flex items-center justify-between text-xs text-gray-500">
                {isScreenSharing ? '你正在共享屏幕' : `${remoteScreenShare?.fromUsername || '成员'} 正在共享屏幕`}
                <button
                  className="text-[#00ff88] hover:text-[#00dd77] transition-colors"
                  onClick={() => activeScreenStream && setScreenPreviewOpen(true)}
                >
                  放大查看
                </button>
              </div>
              <div className="overflow-hidden rounded-lg bg-black/80">
                <video
                  autoPlay
                  playsInline
                  muted={isScreenSharing}
                  className="w-full max-h-[360px] object-contain cursor-zoom-in"
                  onClick={() => activeScreenStream && setScreenPreviewOpen(true)}
                  ref={(el) => {
                    if (!el) return;
                    if (el.srcObject !== activeScreenStream) {
                      el.srcObject = activeScreenStream;
                    }
                  }}
                />
              </div>
            </div>
          )}

          {parsedMessages.map((msg, index) => {
            const isOwn = resolveSenderKey(msg.from) === 'me';
            const prevSenderKey = index === 0 ? null : resolveSenderKey(parsedMessages[index - 1]?.from || '');
            const currentSenderKey = resolveSenderKey(msg.from);
            const showAvatar = index === 0 || prevSenderKey !== currentSenderKey;

            return (
              <div
                key={msg.id}
                className={cn('flex gap-3', isOwn ? 'flex-row-reverse' : '')}
              >
                {showAvatar ? (
                  <div className="w-10 h-10 rounded-full bg-secondary flex-shrink-0 flex items-center justify-center">
                    <span className="text-sm font-bold text-foreground/80">{(isOwn ? user?.username : msg.from)?.[0]?.toUpperCase()}</span>
                  </div>
                ) : (
                  <div className="w-10 flex-shrink-0" />
                )}

                <div className={cn('flex flex-col max-w-[65%]', isOwn ? 'items-end' : 'items-start')}>
                  {showAvatar && !isOwn && (
                    <span className="text-xs text-muted-foreground mb-1 ml-1">{msg.from}</span>
                  )}
                  <div
                    className={cn(
                      'px-4 py-2.5 rounded-2xl break-words shadow-sm',
                      isOwn ? 'bg-[#12b7f5] text-white rounded-tr-sm' : 'bg-white text-gray-800 border border-gray-100 rounded-tl-sm'
                    )}
                  >
                    {msg.attachment ? (
                      <div className="space-y-2">
                        {msg.attachment.kind === 'image' && msg.attachment.dataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img 
                            src={msg.attachment.dataUrl} 
                            alt={msg.attachment.name} 
                            className="max-h-64 w-full rounded-xl object-contain bg-black/5 cursor-zoom-in hover:opacity-90 transition-opacity" 
                            onClick={() => msg.attachment?.dataUrl && setPreviewImage({ url: msg.attachment.dataUrl, name: msg.attachment.name })}
                          />
                        ) : (
                          <div 
                            className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white/70 p-3 min-w-[220px] cursor-pointer hover:bg-white/90 transition-colors"
                            onClick={() => msg.attachment?.dataUrl && handleDownloadFile(msg.attachment.dataUrl, msg.attachment.name)}
                            title="点击下载文件"
                          >
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#12b7f5]/10 text-[#12b7f5] font-bold">
                              {msg.attachment.kind === 'image' ? '图' : '文'}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-gray-800">{msg.attachment.name}</p>
                              <p className="text-xs text-gray-500">
                                {msg.attachment.kind === 'image' ? '图片' : '文件'} · {(msg.attachment.size / 1024).toFixed(1)} KB
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-[15px] leading-relaxed">{msg.content}</p>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground/60 mt-1 mx-1">{formatTime(msg.timestamp)}</span>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        <div className="h-[180px] border-t border-border/50 bg-card/30 flex flex-col flex-shrink-0">
          <div className="flex items-center justify-between px-4 py-2 text-muted-foreground/80">
            <div className="relative flex items-center gap-3">
              <button
                className="p-1.5 hover:bg-secondary hover:text-foreground rounded-md transition-colors"
                title="表情"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowEmojiPicker((v) => !v);
                  setShowMoreMenu(false);
                }}
              >
                <Smile className="w-[18px] h-[18px]" />
              </button>
              <button className="p-1.5 hover:bg-secondary hover:text-foreground rounded-md transition-colors" title="截图" onClick={handleScreenshot}>
                <Scissors className="w-[18px] h-[18px]" />
              </button>
              <button className="p-1.5 hover:bg-secondary hover:text-foreground rounded-md transition-colors" title="文件" onClick={handleFilePick}>
                <Folder className="w-[18px] h-[18px]" />
              </button>
              <button className="p-1.5 hover:bg-secondary hover:text-foreground rounded-md transition-colors" title="图片" onClick={handleImagePick}>
                <ImageIcon className="w-[18px] h-[18px]" />
              </button>

              {showEmojiPicker && (
                <div 
                  className="absolute left-0 bottom-full mb-1 z-[100] w-[240px] rounded-xl border border-gray-200 bg-white p-3 shadow-lg"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="grid grid-cols-6 gap-2 text-xl">
                    {emojiList.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className="rounded-md p-2 hover:bg-gray-100 transition-colors"
                        onClick={(e) => {
                          e.stopPropagation();
                          insertEmoji(emoji);
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <textarea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder=""
            className="flex-1 w-full bg-transparent resize-none border-none focus:outline-none px-4 py-1 text-[14px] leading-relaxed scrollbar-thin text-foreground"
            disabled={sending}
            ref={textareaRef}
          />

          <div className="px-4 pb-3 pt-1 flex justify-end">
            <Button
              onClick={handleSend}
              disabled={!inputValue.trim() || sending}
              className="px-6 h-[32px] bg-[#00ff88]/20 text-[#00ff88] hover:bg-[#00ff88]/30 transition-colors border border-[#00ff88]/30 rounded-sm text-[13px] font-medium"
            >
              发送 (S)
            </Button>
          </div>
        </div>
      </div>

      <div className="hidden lg:flex w-64 border-l border-border/50 bg-card/30 flex-col">
        <div className="p-4 border-b border-border/50 h-[72px] flex items-center">
          <h3 className="font-semibold text-md flex items-center gap-2">群成员 ({members.length})</h3>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {members.map((member) => (
            <div key={member.id} className="flex items-center gap-3 p-2 rounded-lg hover:bg-secondary/40 transition-colors">
              <div className="relative">
                <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center">
                  <span className="text-xs font-bold text-foreground/80">{member.username[0].toUpperCase()}</span>
                </div>
                <div
                  className={cn(
                    'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-card',
                    member.online ? 'bg-green-500' : 'bg-muted'
                  )}
                />
              </div>
              <span className="text-[14px] truncate flex-1">
                {member.username}
                {member.id === user?.id && <span className="text-muted-foreground ml-1">(我)</span>}
              </span>
            </div>
          ))}
        </div>
      </div>

      <input ref={fileInputRef} type="file" className="hidden" onChange={(e) => handleFileSelection(e, 'file')} />
      <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleFileSelection(e, 'image')} />

      {/* Image Preview Modal */}
      {previewImage && (
        <div 
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 md:p-10 cursor-zoom-out"
          onClick={() => setPreviewImage(null)}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button 
              className="absolute top-0 right-0 p-3 text-white/70 hover:text-white transition-colors z-[101]"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewImage(null);
              }}
            >
              <X className="w-8 h-8" />
            </button>
            <img 
              src={previewImage.url} 
              alt={previewImage.name} 
              className="max-w-full max-h-full object-contain shadow-2xl animate-in zoom-in-95 duration-200"
              onClick={(e) => e.stopPropagation()}
            />
            <div className="absolute bottom-0 left-0 right-0 p-6 text-center">
              <p className="text-white text-sm font-medium drop-shadow-md">{previewImage.name}</p>
              <button 
                className="mt-4 px-4 py-2 bg-[#00ff88]/20 hover:bg-[#00ff88]/30 text-[#00ff88] rounded-full text-xs backdrop-blur-md transition-colors border border-[#00ff88]/30"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownloadFile(previewImage.url, previewImage.name);
                }}
              >
                下载原图
              </button>
            </div>
          </div>
        </div>
      )}

      {screenPreviewOpen && activeScreenStream && (
        <div
          className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 md:p-10"
          onClick={() => setScreenPreviewOpen(false)}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button
              className="absolute top-0 right-0 p-3 text-white/70 hover:text-white transition-colors z-[121]"
              onClick={(e) => {
                e.stopPropagation();
                setScreenPreviewOpen(false);
              }}
            >
              <X className="w-8 h-8" />
            </button>
            <video
              autoPlay
              playsInline
              muted={isScreenSharing}
              className="max-w-full max-h-full object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
              ref={(el) => {
                if (!el) return;
                if (el.srcObject !== activeScreenStream) {
                  el.srcObject = activeScreenStream;
                }
              }}
            />
          </div>
        </div>
      )}

      {/* Screenshot Area Selection Overlay */}
      {screenshotMode?.active && (
        <div 
          className="fixed inset-0 z-[150] bg-black/50 cursor-crosshair overflow-hidden touch-none"
          onMouseDown={(e) => {
            setScreenshotMode(prev => prev ? { ...prev, isDragging: true, startX: e.clientX, startY: e.clientY, currentX: e.clientX, currentY: e.clientY } : null);
          }}
          onMouseMove={(e) => {
            if (screenshotMode.isDragging) {
              setScreenshotMode(prev => prev ? { ...prev, currentX: e.clientX, currentY: e.clientY } : null);
            }
          }}
          onMouseUp={() => {
            setScreenshotMode(prev => prev ? { ...prev, isDragging: false } : null);
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        >
          <img 
            src={screenshotMode.dataUrl} 
            className="absolute inset-0 w-full h-full object-fill pointer-events-none opacity-100" 
            alt="Screenshot preview"
          />
          
          <div className="absolute inset-0 bg-black/40 pointer-events-none" />
          
          <div 
            className="absolute border-2 border-[#00ff88] bg-transparent shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] flex flex-col items-center justify-end"
            style={{
              left: Math.min(screenshotMode.startX, screenshotMode.currentX),
              top: Math.min(screenshotMode.startY, screenshotMode.currentY),
              width: Math.abs(screenshotMode.startX - screenshotMode.currentX),
              height: Math.abs(screenshotMode.startY - screenshotMode.currentY),
            }}
          >
            <div 
              className="absolute inset-0 pointer-events-none"
              style={{
                backgroundImage: `url(${screenshotMode.dataUrl})`,
                backgroundPosition: `-${Math.min(screenshotMode.startX, screenshotMode.currentX)}px -${Math.min(screenshotMode.startY, screenshotMode.currentY)}px`,
                backgroundSize: `${window.innerWidth}px ${window.innerHeight}px`,
                backgroundRepeat: 'no-repeat'
              }}
            />
            {(Math.abs(screenshotMode.startX - screenshotMode.currentX) > 20) && (
              <div 
                className="mb-4 flex items-center gap-2 z-[160] pointer-events-auto"
                onMouseDown={(e) => e.stopPropagation()}
                onMouseUp={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
              >
                <Button 
                  size="sm" 
                  variant="secondary" 
                  className="rounded-full px-4 h-9 shadow-lg bg-white text-gray-800 hover:bg-gray-100 border-none"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setScreenshotMode(null);
                  }}
                >
                  取消
                </Button>
                <Button 
                  size="sm" 
                  className="rounded-full px-4 h-9 bg-[#00ff88] hover:bg-[#00dd77] text-black font-bold shadow-lg border-none"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    confirmScreenshot();
                  }}
                >
                  确认发送
                </Button>
              </div>
            )}
          </div>

          <div className="absolute top-10 left-1/2 -translate-x-1/2 bg-black/80 text-white px-6 py-2 rounded-full text-sm font-medium backdrop-blur-md pointer-events-none">
            请拖动鼠标选择截图区域，完成后点击确认
          </div>
          
          <button 
            className="absolute top-10 right-10 p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
            onClick={() => setScreenshotMode(null)}
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      )}
    </div>
  );
}
