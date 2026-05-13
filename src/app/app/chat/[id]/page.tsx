'use client';

import { useEffect, useState, useRef, use, useCallback, useMemo, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/providers/app-provider';
import { getSocket } from '@/lib/socket';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Phone, Video, MoreHorizontal, Smile, Folder, ImageIcon, Scissors, Clock, Swords, X, Gamepad2 } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { domToDataUrl } from 'modern-screenshot';

interface Message {
  id: string;
  from: string;
  to: string | null;
  groupId?: string | null;
  content: string;
  timestamp: number;
}

interface AttachmentContent {
  kind: 'image' | 'file';
  name: string;
  mime: string;
  size: number;
  dataUrl?: string;
  source?: 'image' | 'screenshot' | 'file';
}

interface GameInvitePayload {
  id: string;
  fromId: string;
  fromUsername: string;
  roomId: string;
  createdAt: number;
}

export default function ChatDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = use(params);
  const router = useRouter();
  const { user, friends, markChatRead, setActiveChatFriendId, pendingGameInvites, clearPendingGameInvite, notifications, removeNotification, startCall } = useApp();
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [sending, setSending] = useState(false);
  const [pendingInviteRoomId, setPendingInviteRoomId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const [screenshotMode, setScreenshotMode] = useState<{ active: boolean; dataUrl: string; startX: number; startY: number; currentX: number; currentY: number; isDragging: boolean } | null>(null);
  const [incomingInvite, setIncomingInvite] = useState<GameInvitePayload | null>(null);
  const [invite3DRoomId, setInvite3DRoomId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<ReturnType<typeof getSocket> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const friend = friends.find((f) => f.id === resolvedParams.id);

  const isOwnSender = useCallback((sender: string) => {
    if (!user) return false;
    return (
      sender === user.id ||
      sender === user.username ||
      sender === `demo_${user.username}`
    );
  }, [user]);

  const isFriendSender = useCallback((sender: string) => {
    if (!friend) return false;
    return (
      sender === friend.id ||
      sender === friend.username ||
      sender === `demo_${friend.username}`
    );
  }, [friend]);

  const getSenderDisplayName = useCallback((sender: string) => {
    if (isOwnSender(sender)) return user?.username || sender;
    if (isFriendSender(sender)) return friend?.username || sender;
    return sender;
  }, [friend, isFriendSender, isOwnSender, user?.username]);

  const emojiList = useMemo(() => ['😀', '😁', '😂', '🤣', '😊', '😍', '😎', '🤝', '👍', '🙏', '🔥', '🎯'], []);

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

  useEffect(() => {
    if (!bannerText) return;
    const timer = setTimeout(() => setBannerText(null), 2200);
    return () => clearTimeout(timer);
  }, [bannerText]);

  useEffect(() => {
    if (!friend) {
      router.push('/app/chat');
      return;
    }

    setActiveChatFriendId(friend.id);
    markChatRead(friend.id);

    const socket = getSocket();
    socketRef.current = socket;

    const handleMessagesHistory = (history: Message[]) => {
      setMessages(history);
      markChatRead(friend.id);
    };

    const handleIncomingMessage = (message: Message) => {
      if (message.groupId) {
        return;
      }
      if (isFriendSender(message.from) || isOwnSender(message.from)) {
        setMessages((prev) => {
          // Strong deduplication: check by ID first
          if (prev.some(m => m.id === message.id)) return prev;
          
          // For own messages, try to find and replace optimistic local version
          if (isOwnSender(message.from)) {
            // More flexible matching: same content, within 30 seconds
            const localIdx = prev.findIndex(m => 
              m.id.startsWith('local_') && 
              m.content === message.content &&
              Math.abs(m.timestamp - message.timestamp) < 30000
            );
            if (localIdx !== -1) {
              const next = [...prev];
              next[localIdx] = message; // Update with server message
              return next;
            }
          }
          
          return [...prev, message];
        });
      }

      if (isFriendSender(message.from)) {
        markChatRead(friend.id);
      }
    };

  const handleGameInvite = (invite: GameInvitePayload) => {
    console.log('Received game invite:', invite);
    if (!isFriendSender(invite.fromId) && !isFriendSender(invite.fromUsername)) {
      console.log('Invite not from friend, ignoring');
      return;
    }
    console.log('Setting incoming invite');
    setIncomingInvite(invite);
  };

  const handlePlayerJoined3D = ({ roomId }: { roomId: string }) => {
    if (!pendingInviteRoomId || roomId !== pendingInviteRoomId) return;
    router.push(`/app/game/play?room=${roomId}`);
  };

    // Request message history
    socket.emit('get_messages', { targetId: resolvedParams.id, type: 'private' });

    socket.on('messages_history', handleMessagesHistory);
    socket.on('message', handleIncomingMessage);
    socket.on('game_invite', handleGameInvite);
    socket.on('player_joined_3d', handlePlayerJoined3D);

    return () => {
      socket.off('messages_history', handleMessagesHistory);
      socket.off('message', handleIncomingMessage);
      socket.off('game_invite', handleGameInvite);
      socket.off('player_joined_3d', handlePlayerJoined3D);
      setActiveChatFriendId(null);
    };
  }, [resolvedParams.id, friend, user, router, isFriendSender, isOwnSender, markChatRead, setActiveChatFriendId, pendingInviteRoomId]);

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

  const showTip = (text: string) => {
    setBannerText(text);
  };

  const insertEmoji = (emoji: string) => {
    setInputValue((prev) => prev + emoji);
    setShowEmojiPicker(false);
    textareaRef.current?.focus();
  };

  const sendAttachment = (attachment: AttachmentContent) => {
    const socket = socketRef.current || getSocket();
    const content = `__ATTACHMENT__${JSON.stringify(attachment)}`;
    const now = Date.now();
    
    // Optimistically add to local messages so it shows up immediately
    const localMsg: Message = {
      id: `local_${now}_${Math.random().toString(36).slice(2, 7)}`,
      from: user?.username || 'me',
      to: resolvedParams.id,
      content,
      timestamp: now,
    };
    setMessages((prev) => [...prev, localMsg]);

    socket.emit('send_message', {
      to: resolvedParams.id,
      content,
      type: 'private',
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

    // Optimistically add text message
    const localMsg: Message = {
      id: `local_${now}_${Math.random().toString(36).slice(2, 7)}`,
      from: user?.username || 'me',
      to: resolvedParams.id,
      content,
      timestamp: now,
    };
    setMessages((prev) => [...prev, localMsg]);

    socket.emit('send_message', {
      to: resolvedParams.id,
      content,
      type: 'private',
    });

    setInputValue('');
    setTimeout(() => setSending(false), 200);
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleInvite3DGame = () => {
    if (!friend) return;
    const socket = socketRef.current || getSocket();
    const roomId = `room_${Date.now()}`;
    
    console.log('Sending 3D game invite to friend:', friend.id, 'roomId:', roomId);
    socket.emit('join_game_3d', { roomId });
    socket.emit('invite_game', { roomId, friendIds: [friend.id] });
    setInvite3DRoomId(roomId);
    showTip('已发送 3D 游戏邀请');
    router.push(`/app/game/play?room=${roomId}`);
  };

  const handleAcceptInvite = () => {
    if (!incomingInvite) return;
    const socket = socketRef.current || getSocket();
    // For 3D game, use join_game_3d
    socket.emit('join_game_3d', { roomId: incomingInvite.roomId });
    clearPendingGameInvite(incomingInvite.fromId);
    const inviteNotification = notifications.find(
      (item) => item.type === 'game_invite' && item.link === `/app/chat/${incomingInvite.fromId}`
    );
    if (inviteNotification) {
      removeNotification(inviteNotification.id);
    }
    router.push(`/app/game/play?room=${incomingInvite.roomId}`);
  };

  const handleVoiceCall = () => {
    if (friend) {
      startCall(friend.id, friend.username, 'voice');
    }
  };

  const handleVideoCall = () => {
    if (friend) {
      startCall(friend.id, friend.username, 'video');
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

    // If area is too small, assume they want the full viewport capture they already took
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

  const handleCopyName = async () => {
    if (!friend) return;
    try {
      await navigator.clipboard.writeText(friend.username);
      showTip(`已复制 ${friend.username}`);
    } catch {
      showTip('复制失败，请手动复制');
    }
  };

  const clearLocalChat = () => {
    setMessages([]);
    setShowMoreMenu(false);
    showTip('当前聊天显示已清空');
  };

  if (!friend) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-pulse text-muted-foreground">加载中...</div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 flex flex-col bg-[#f4f7f9] overflow-hidden">
      {/* Header - Fixed height and stays on top */}
      <div className="h-[60px] md:h-[72px] bg-white border-b border-[#e2e8f0] flex items-center justify-between px-4 flex-shrink-0 shadow-sm z-20">
        <div className="flex items-center gap-3">
          <Link href="/app/chat" className="md:hidden p-2 -ml-2 hover:bg-gray-100 rounded-full transition-colors">
            <ArrowLeft className="w-5 h-5 text-gray-600" />
          </Link>
          <div className="relative">
            <div className="w-9 h-9 md:w-11 md:h-11 rounded-full bg-gradient-to-tr from-[#12b7f5] to-[#33c9ff] flex items-center justify-center text-white font-bold text-lg shadow-inner">
              {friend?.username[0].toUpperCase()}
            </div>
            {friend?.online && (
              <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#00ff88] border-2 border-white" />
            )}
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-gray-800 text-[15px] md:text-base leading-tight">
                {friend?.username}
              </span>
              {friend?.online && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#00ff88] animate-pulse" />
              )}
            </div>
            <span className="text-[11px] md:text-xs text-gray-400 font-medium">
              {friend?.online ? '在线' : '离线'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 md:gap-2">
          <Link href="/app/game" className="p-2 md:p-2.5 hover:bg-gray-100 rounded-full transition-all active:scale-90" title="游戏">
            <Gamepad2 className="w-[18px] h-[18px] md:w-[20px] md:h-[20px] text-gray-600" strokeWidth={1.5} />
          </Link>
          <button
            className="p-2 md:p-2.5 hover:bg-gray-100 rounded-full transition-all active:scale-90"
            onClick={handleVoiceCall}
            title="语音通话"
          >
            <Phone className="w-[18px] h-[18px] md:w-[20px] md:h-[20px] text-gray-600" strokeWidth={1.5} />
          </button>
          <button
            className="p-2 md:p-2.5 hover:bg-gray-100 rounded-full transition-all active:scale-90"
            onClick={handleVideoCall}
            title="视频通话"
          >
            <Video className="w-[18px] h-[18px] md:w-[20px] md:h-[20px] text-gray-600" strokeWidth={1.5} />
          </button>
          <div className="w-[1px] h-4 bg-gray-200 mx-1" />
          <div className="relative">
            <button 
              className="p-2 md:p-2.5 hover:bg-gray-100 rounded-full transition-all" 
              title="更多"
              onClick={(e) => { e.stopPropagation(); setShowMoreMenu((v) => !v); }}
            >
              <MoreHorizontal className="w-[18px] h-[18px] md:w-[20px] md:h-[20px] text-gray-600" strokeWidth={1.5} />
            </button>
            {showMoreMenu && (
              <div className="absolute right-0 top-11 w-44 rounded-xl border border-gray-200 bg-white shadow-lg p-2 z-30 text-sm text-gray-700 animate-in fade-in zoom-in-95 duration-200">
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100" onClick={() => { handleInvite3DGame(); setShowMoreMenu(false); }}>邀请玩 3D 游戏</button>
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100" onClick={() => { clearLocalChat(); setShowMoreMenu(false); }}>清空本地显示</button>
                <button className="w-full text-left px-3 py-2 rounded-lg hover:bg-gray-100" onClick={() => { handleCopyName(); setShowMoreMenu(false); }}>复制好友昵称</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-3 md:p-6 space-y-4 md:space-y-6 bg-[#f5f6fa] scroll-smooth custom-scrollbar">
        {bannerText && (
          <div className="fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-2 text-sm text-white shadow-lg">
            {bannerText}
          </div>
        )}

        {pendingInviteRoomId && (
          <div className="rounded-xl border border-[#bfe9fb] bg-[#eef9ff] p-3 text-sm text-[#11698b]">
            已发出对狙邀请，正在等待对方接受...
          </div>
        )}

        {/* Banner for invites */}
        {incomingInvite && (
          <div className="flex justify-center animate-in slide-in-from-top duration-300">
            <div className="bg-white/90 backdrop-blur-md border border-[#12b7f5]/20 rounded-2xl p-3 md:p-4 shadow-xl max-w-sm w-full flex items-center gap-3 md:gap-4">
              <div className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-[#12b7f5]/10 flex items-center justify-center flex-shrink-0">
                <Swords className="w-5 h-5 md:w-6 md:h-6 text-[#12b7f5]" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold text-gray-800">对战邀请</p>
                <p className="text-[11px] md:text-xs text-gray-500">{incomingInvite.fromUsername} 邀请你加入对局</p>
              </div>
              <Button
                size="sm"
                className="bg-[#12b7f5] hover:bg-[#00a3e0] text-white rounded-full px-4 md:px-5 h-8 md:h-9 text-xs md:text-sm font-bold"
                onClick={handleAcceptInvite}
              >
                接受
              </Button>
            </div>
          </div>
        )}

        {parsedMessages.map((msg, index) => {
          const isOwn = isOwnSender(msg.from);
          const showAvatar =
            index === 0 || isOwnSender(parsedMessages[index - 1].from) !== isOwn;
          const senderName = getSenderDisplayName(msg.from);

          return (
            <div
              key={msg.id || index}
              className={cn(
                'flex gap-2 md:gap-3 group animate-in slide-in-from-bottom-2 fade-in duration-300',
                isOwn ? 'flex-row-reverse' : ''
              )}
            >
              {/* Avatar */}
              <div
                className={cn(
                  "w-8 h-8 md:w-10 md:h-10 rounded-full flex-shrink-0 flex items-center justify-center text-white shadow-sm overflow-hidden",
                  isOwn ? "bg-[#12b7f5]" : "bg-white text-[#12b7f5] border border-gray-100"
                )}
                style={{ visibility: showAvatar ? 'visible' : 'hidden' }}
              >
                <span className="text-xs md:text-[15px] font-bold">
                  {senderName[0]?.toUpperCase()}
                </span>
              </div>

              {/* Message Bubble */}
              <div
                className={cn(
                  'flex flex-col max-w-[85%] md:max-w-[65%]',
                  isOwn ? 'items-end' : 'items-start'
                )}
              >
                {showAvatar && !isOwn && (
                  <span className="text-[10px] md:text-xs text-gray-400 mb-1 ml-1 font-medium">{senderName}</span>
                )}
                <div
                  className={cn(
                    'px-3 py-2 md:px-4 md:py-2.5 rounded-[15px] md:rounded-[18px] break-words shadow-sm relative text-[13px] md:text-[15px] leading-relaxed',
                    isOwn
                      ? 'bg-[#12b7f5] text-white rounded-tr-sm'
                      : 'bg-white text-gray-800 border border-gray-100 rounded-tl-sm'
                  )}
                >
                  {msg.attachment ? (
                    <div className="space-y-2">
                      {msg.attachment.kind === 'image' && msg.attachment.dataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={msg.attachment.dataUrl}
                          alt={msg.attachment.name}
                          className="max-h-48 md:max-h-64 w-full rounded-xl object-contain bg-black/5 cursor-zoom-in hover:opacity-90 transition-opacity"
                          onClick={() => msg.attachment?.dataUrl && setPreviewImage({ url: msg.attachment.dataUrl, name: msg.attachment.name })}
                        />
                      ) : (
                        <div 
                          className="flex items-center gap-2 md:gap-3 rounded-xl border border-gray-200 bg-white/70 p-2 md:p-3 min-w-[180px] md:min-w-[220px] cursor-pointer hover:bg-white/90 transition-colors"
                          onClick={() => msg.attachment?.dataUrl && handleDownloadFile(msg.attachment.dataUrl, msg.attachment.name)}
                          title="点击下载文件"
                        >
                          <div className="flex h-8 w-8 md:h-10 md:w-10 items-center justify-center rounded-full bg-[#12b7f5]/10 text-[#12b7f5] font-bold text-xs md:text-base">
                            {msg.attachment.kind === 'image' ? '图' : '文'}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] md:text-sm font-medium text-gray-800">{msg.attachment.name}</p>
                            <p className="text-[10px] md:text-xs text-gray-500">{msg.attachment.kind === 'image' ? '图片' : '文件'} · {(msg.attachment.size / 1024).toFixed(1)} KB</p>
                          </div>
                        </div>
                      )}
                      {msg.attachment.source === 'screenshot' && (
                        <p className="text-[10px] md:text-xs text-gray-500">截图已发送</p>
                      )}
                    </div>
                  ) : (
                    msg.content
                  )}
                </div>
                <span className={cn(
                  "text-[10px] text-gray-400 mt-1 px-1 transition-opacity",
                  "opacity-100 md:opacity-0 md:group-hover:opacity-100"
                )}>
                  {formatTime(msg.timestamp)}
                </span>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="h-auto md:h-[180px] bg-white border-t border-[#e2e8f0] flex flex-col flex-shrink-0">
        {/* Toolbar */}
        <div className="flex items-center justify-between px-2 md:px-4 py-1.5 md:py-2 text-gray-500 bg-white overflow-x-auto no-scrollbar">
          <div className="relative flex items-center gap-0.5 md:gap-1.5 flex-shrink-0">
            <button
              className="p-1.5 md:p-2 hover:bg-gray-100 rounded-md transition-colors"
              title="表情"
              onClick={(e) => {
                e.stopPropagation();
                setShowEmojiPicker((v) => !v);
                setShowMoreMenu(false);
              }}
            >
              <Smile className="w-[18px] h-[18px] md:w-[20px] md:h-[20px]" strokeWidth={1.5} />
            </button>
            <button className="p-1.5 md:p-2 hover:bg-gray-100 rounded-md transition-colors" title="截图" onClick={handleScreenshot}><Scissors className="w-[18px] h-[18px] md:w-[20px] md:h-[20px]" strokeWidth={1.5} /></button>
            <button className="p-1.5 md:p-2 hover:bg-gray-100 rounded-md transition-colors" title="文件" onClick={handleFilePick}><Folder className="w-[18px] h-[18px] md:w-[20px] md:h-[20px]" strokeWidth={1.5} /></button>
            <button className="p-1.5 md:p-2 hover:bg-gray-100 rounded-md transition-colors" title="图片" onClick={handleImagePick}><ImageIcon className="w-[18px] h-[18px] md:w-[20px] md:h-[20px]" strokeWidth={1.5} /></button>

            {showEmojiPicker && (
              <div 
                className="absolute left-0 bottom-full mb-1 z-[100] w-[240px] md:w-[280px] rounded-xl border border-gray-200 bg-white p-2 md:p-3 shadow-lg"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="grid grid-cols-6 md:grid-cols-7 gap-1 md:gap-2 text-lg md:text-xl">
                  {emojiList.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="rounded-md p-1.5 md:p-2 hover:bg-gray-100 transition-colors"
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
        
        {/* Textarea */}
        <div className="flex-1 px-3 md:px-4 py-1 md:py-1 relative min-h-[40px] md:min-h-0">
          <textarea
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="输入消息..."
            className="w-full h-full bg-transparent resize-none border-none focus:outline-none text-[13px] md:text-[14px] leading-relaxed text-gray-800 placeholder:text-gray-400 py-1 md:py-0"
            disabled={sending}
            ref={textareaRef}
            rows={1}
          />
        </div>
        
        {/* Bottom Action */}
        <div className="px-3 md:px-4 pb-2 md:pb-3 pt-1 flex justify-end bg-white">
          <Button 
            onClick={handleSend} 
            disabled={!inputValue.trim() || sending}
            className="px-4 md:px-6 h-[28px] md:h-[32px] bg-[#12b7f5] hover:bg-[#00a3e0] text-white transition-colors border border-[#00a3e0] rounded-sm text-[12px] md:text-[13px] font-medium shadow-none"
          >
            发送(S)
          </Button>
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
                className="mt-4 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-full text-xs backdrop-blur-md transition-colors border border-white/20"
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
          {/* The full screen image to crop from */}
          <img 
            src={screenshotMode.dataUrl} 
            className="absolute inset-0 w-full h-full object-fill pointer-events-none opacity-100" 
            alt="Screenshot preview"
          />
          
          {/* Dark overlay with hole punch via mask-image or huge shadow */}
          <div className="absolute inset-0 bg-black/40 pointer-events-none" />

          {/* The selection box */}
          <div 
            className="absolute border-2 border-[#00ff88] bg-transparent shadow-[0_0_0_9999px_rgba(0,0,0,0.5)] flex flex-col items-center justify-end"
            style={{
              left: Math.min(screenshotMode.startX, screenshotMode.currentX),
              top: Math.min(screenshotMode.startY, screenshotMode.currentY),
              width: Math.abs(screenshotMode.startX - screenshotMode.currentX),
              height: Math.abs(screenshotMode.startY - screenshotMode.currentY),
            }}
          >
            {/* The selection box itself should show the clear image */}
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
