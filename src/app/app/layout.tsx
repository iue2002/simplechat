'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { AppProvider, useApp } from '@/components/providers/app-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  MessageSquare,
  UserPlus,
  Gamepad2,
  LogOut,
  Menu,
  X,
  Bell,
  Settings,
  XCircle,
  Swords,
} from 'lucide-react';
import { getSocket } from '@/lib/socket';

const navItems = [
  { href: '/app/chat', label: '消息', icon: MessageSquare },
  { href: '/app/friends', label: '联系人', icon: UserPlus },
  { href: '/app/game', label: '游戏', icon: Gamepad2 },
];

function SidebarContent() {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    logout,
    onlineUsers,
    notifications,
    pendingGameInvites,
    unreadMessageCount,
    unreadGameInviteCount,
    markNotificationsRead,
    updateProfile,
    removeNotification,
    clearPendingGameInvite,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [pendingName, setPendingName] = useState(user?.username || '');

  const isOnline = user && onlineUsers.some((u) => u.id === user.id);
  const totalUnread = unreadMessageCount + unreadGameInviteCount;

  const latestNotifications = useMemo(
    () => notifications.slice(0, 8),
    [notifications]
  );

  const latestPendingInvite = useMemo(() => {
    const invites = Object.values(pendingGameInvites);
    if (invites.length === 0) return null;
    return invites.sort((a, b) => b.createdAt - a.createdAt)[0];
  }, [pendingGameInvites]);

  const shouldShowInviteToast =
    !!latestPendingInvite && !pathname.startsWith('/app/chat');

  useEffect(() => {
    if (pathname.startsWith('/app/chat')) {
      markNotificationsRead('message');
    }
    if (pathname.startsWith('/app/game/play')) {
      markNotificationsRead('game_invite');
    }
  }, [pathname, markNotificationsRead]);

  useEffect(() => {
    setPendingName(user?.username || '');
  }, [user?.username]);

  const handleNotificationClick = (link: string, type: 'message' | 'game_invite') => {
    markNotificationsRead(type);
    setShowNotifications(false);
    router.push(link);
  };

  const handleQuickOpenInvite = () => {
    if (!latestPendingInvite) return;
    markNotificationsRead('game_invite');
    router.push(`/app/chat/${latestPendingInvite.fromId}`);
  };

  const isChatDetail = pathname.startsWith('/app/chat/') && pathname !== '/app/chat';

  return (
    <>
      {/* Sidebar - Desktop */}
      <aside className="hidden md:flex w-[68px] flex-col items-center py-4 bg-[#12b7f5] text-white border-r border-border/50 justify-between flex-shrink-0">
        <div className="flex flex-col items-center gap-6 w-full">
          {/* User Avatar */}
          <div className="relative group cursor-pointer mt-2">
            <button
              type="button"
              onClick={() => setShowProfile((prev) => !prev)}
              className="w-10 h-10 rounded-full bg-white text-[#12b7f5] flex items-center justify-center overflow-hidden shadow-sm"
              title="个人资料"
            >
              {user?.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatarUrl}
                  alt="avatar"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-lg font-bold">{user?.username?.[0]?.toUpperCase()}</span>
              )}
            </button>
            <div
              className={cn(
                'absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-[#12b7f5]',
                isOnline ? 'bg-green-400' : 'bg-gray-400'
              )}
            />

            {showProfile && (
              <div className="absolute top-0 left-[76px] w-[320px] rounded-xl border border-gray-200 bg-white shadow-xl p-3 z-50 text-gray-800">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold text-gray-700">个人资料</p>
                  <button
                    onClick={() => setShowProfile(false)}
                    className="text-gray-400 hover:text-gray-600"
                    title="关闭"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full overflow-hidden bg-gray-100 flex items-center justify-center text-primary border border-gray-200">
                      {user?.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={user.avatarUrl} alt="avatar" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-base font-bold">{user?.username?.[0]?.toUpperCase()}</span>
                      )}
                    </div>
                    <div className="flex-1">
                      <label className="text-xs text-gray-500">头像</label>
                      <Input
                        type="file"
                        accept="image/*"
                        className="mt-1 h-8 text-xs"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const result = typeof reader.result === 'string' ? reader.result : null;
                            if (!result) return;
                            updateProfile({ avatarUrl: result });
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                      <div className="mt-2 flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="h-8 px-2 text-xs"
                          onClick={() => updateProfile({ avatarUrl: null })}
                        >
                          清除头像
                        </Button>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs text-gray-500">昵称</label>
                    <Input
                      value={pendingName}
                      onChange={(e) => setPendingName(e.target.value)}
                      className="mt-1 h-9"
                      placeholder="输入新昵称"
                    />
                    <div className="mt-2 flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-8 px-3 text-xs"
                        onClick={() => {
                          setPendingName(user?.username || '');
                          setShowProfile(false);
                        }}
                      >
                        取消
                      </Button>
                      <Button
                        type="button"
                        className="h-8 px-3 text-xs bg-[#12b7f5] hover:bg-[#00a3e0]"
                        onClick={() => {
                          const next = pendingName.trim();
                          if (!next) return;
                          updateProfile({ username: next });
                          setShowProfile(false);
                        }}
                      >
                        保存
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Navigation */}
          <nav className="flex flex-col gap-4 w-full px-2 mt-4">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname.startsWith(item.href);

              return (                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  className={cn(
                    'flex items-center justify-center p-3 rounded-lg transition-all text-white/70 hover:text-white',
                    isActive ? 'bg-black/10 text-white shadow-inner block' : 'hover:bg-white/10'
                  )}
                >
                  <div className="relative">
                    <Icon className="w-[24px] h-[24px]" strokeWidth={1.5} />
                    {item.href === '/app/chat' && unreadMessageCount > 0 && (
                      <span className="absolute -top-2 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] leading-4 text-center font-semibold">
                        {unreadMessageCount > 99 ? '99+' : unreadMessageCount}
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions */}
        <div className="relative flex flex-col items-center gap-4 w-full px-2">
          <button
            onClick={() => setShowNotifications((prev) => !prev)}
            className="relative p-3 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition-all"
            title="通知"
          >
            <Bell className="w-[24px] h-[24px]" strokeWidth={1.5} />
            {totalUnread > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] leading-4 text-center font-semibold">
                {totalUnread > 99 ? '99+' : totalUnread}
              </span>
            )}
          </button>
          {/* 已移除“设置”按钮与设置面板（按需求取消） */}
          <button
            onClick={logout}
            title="登出"
            className="p-3 rounded-xl text-white/70 hover:text-red-100 hover:bg-red-500/20 transition-all"
          >
            <LogOut className="w-[24px] h-[24px]" strokeWidth={1.5} />
          </button>

          {showNotifications && (
            <div className="absolute bottom-0 left-[76px] w-[320px] rounded-xl border border-gray-200 bg-white shadow-xl p-3 z-50 text-gray-800">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-700">通知中心</p>
                <button
                  onClick={() => setShowNotifications(false)}
                  className="text-gray-400 hover:text-gray-600"
                  title="关闭"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="max-h-[280px] overflow-y-auto space-y-2">
                {latestNotifications.length === 0 ? (
                  <p className="text-xs text-gray-400 p-3 text-center">暂无通知</p>
                ) : (
                  latestNotifications.map((item) => (
                    <div
                      key={item.id}
                      className={cn(
                        'rounded-lg border p-2.5 transition-colors',
                        item.read ? 'border-gray-100 bg-gray-50' : 'border-[#bfe9fb] bg-[#eef9ff]'
                      )}
                    >
                      <button
                        onClick={() => handleNotificationClick(item.link, item.type)}
                        className="w-full text-left"
                      >
                        <p className="text-xs font-semibold text-gray-700">{item.title}</p>
                        <p className="text-xs text-gray-500 mt-1 truncate">{item.body}</p>
                      </button>
                      <div className="mt-2 flex justify-end">
                        <button
                          onClick={() => removeNotification(item.id)}
                          className="text-gray-400 hover:text-gray-600"
                          title="删除"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Tab Bar — 始终显示，让用户在聊天详情也能切 Tab */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-gray-200 h-[60px] flex items-center justify-around px-2 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-col items-center gap-1 flex-1 py-1 transition-colors',
                isActive ? 'text-[#12b7f5]' : 'text-gray-400'
              )}
            >
              <div className="relative">
                <Icon className="w-6 h-6" strokeWidth={isActive ? 2 : 1.5} />
                {item.href === '/app/chat' && unreadMessageCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] leading-4 text-center font-semibold border-2 border-white">
                    {unreadMessageCount > 99 ? '99+' : unreadMessageCount}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium">{item.label}</span>
            </Link>
          );
        })}
        <button
          onClick={() => setShowProfile(true)}
          className={cn(
            'flex flex-col items-center gap-1 flex-1 py-1 text-gray-400',
            showProfile && 'text-[#12b7f5]'
          )}
        >
          <div className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center overflow-hidden border border-gray-200">
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt="me" className="w-full h-full object-cover" />
            ) : (
              <span className="text-[10px] font-bold text-gray-500">{user?.username?.[0]?.toUpperCase()}</span>
            )}
          </div>
          <span className="text-[10px] font-medium">我</span>
        </button>
      </div>

      {/* Mobile Header — 只在列表页显示（详情页有自己的 Header） */}
      {!isChatDetail && (
        <div className="md:hidden fixed top-0 left-0 right-0 z-50 bg-white border-b border-gray-100 h-[56px] flex items-center justify-between px-4 shadow-sm">
          <span className="font-bold text-gray-800 text-lg">
            {pathname.startsWith('/app/friends') ? '联系人' : '消息'}
          </span>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowNotifications(!showNotifications)}
              className="relative p-1.5 text-gray-500"
            >
              <Bell className="w-5 h-5" />
              {totalUnread > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 border border-white" />
              )}
            </button>
            <button onClick={logout} className="p-1.5 text-gray-500">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Notifications Overlay */}
      {showNotifications && !isChatDetail && (
        <div className="md:hidden fixed inset-0 z-[100] bg-black/40 backdrop-blur-sm" onClick={() => setShowNotifications(false)}>
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl p-4 max-h-[80vh] overflow-y-auto animate-in slide-in-from-bottom duration-300" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-gray-800">通知中心</h3>
              <button onClick={() => setShowNotifications(false)} className="p-2 bg-gray-100 rounded-full"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3">
              {latestNotifications.length === 0 ? (
                <div className="py-12 text-center text-gray-400">暂无通知</div>
              ) : (
                latestNotifications.map(item => (
                  <div key={item.id} className="p-3 bg-gray-50 rounded-2xl border border-gray-100 flex items-start gap-3">
                    <div className="flex-1" onClick={() => handleNotificationClick(item.link, item.type)}>
                      <p className="text-sm font-bold text-gray-800">{item.title}</p>
                      <p className="text-xs text-gray-500 mt-1">{item.body}</p>
                    </div>
                    <button onClick={() => removeNotification(item.id)} className="text-gray-400"><XCircle className="w-4 h-4" /></button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 移除移动端个人设置面板 — 已取消设置界面 */}

      {shouldShowInviteToast && latestPendingInvite && (
        <div className="fixed right-4 bottom-4 z-[70] w-[340px] rounded-xl border border-[#00ff88]/30 bg-[#0d1a12]/95 p-4 shadow-2xl shadow-[#00ff8815] backdrop-blur text-white">
          <div className="flex items-center gap-2 mb-2">
            <Swords className="w-5 h-5 text-[#00ff88]" />
            <p className="text-sm font-bold text-[#00ff88]">收到对狙邀请</p>
          </div>
          <p className="text-xs text-gray-300">
            {latestPendingInvite.fromUsername} 邀请你进行 1v1 对狙
          </p>
          <div className="mt-3 flex gap-2 justify-end">
            <Button
              type="button"
              variant="ghost"
              className="h-8 px-3 text-xs text-gray-400 hover:text-white"
              onClick={() => {
                // 忽略：清除 pending invite
                clearPendingGameInvite(latestPendingInvite.fromId);
              }}
            >
              忽略
            </Button>
            <Button
              type="button"
              className="h-8 px-3 text-xs bg-[#00ff88] hover:bg-[#00cc6a] text-black font-bold"
              onClick={() => {
                // 直接接受邀请，加入房间并跳转
                const socket = getSocket();
                // 对狙邀请是 2D 房间：先加入房间，再进入游戏页
                socket.emit('join_game_room', { roomId: latestPendingInvite.roomId });
                clearPendingGameInvite(latestPendingInvite.fromId);
                markNotificationsRead('game_invite');
                router.push(`/app/game/play?room=${latestPendingInvite.roomId}`);
              }}
            >
              接受对狙
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isChatDetail = pathname.startsWith('/app/chat/') && pathname !== '/app/chat';
  const isGamePlay = pathname.startsWith('/app/game');

  return (
    <AppProvider>
      {/* 桌面：h-screen 固定视口，三栏全在一行；移动：flex-col + 底部Tab */}
      <div className="flex h-[100dvh] overflow-hidden bg-background">
        <SidebarContent />
        {/* Main 区域 */}
        <main
          className={cn(
            'flex-1 overflow-hidden flex flex-col',
            // 移动端：非游戏页面保留顶部+底部安全区给系统 UI
            !isGamePlay && !isChatDetail && 'pt-[56px] pb-[60px] md:pt-0 md:pb-0',
            // 移动端聊天详情：不需要顶部 header padding（页面内部有自己的 header）
            isChatDetail && 'pt-0 pb-[60px] md:pt-0 md:pb-0',
            // 游戏：全屏无padding
            isGamePlay && 'pt-0 pb-0',
          )}
        >
          <div className="flex-1 overflow-hidden h-full">
            {children}
          </div>
        </main>
      </div>
    </AppProvider>
  );
}
