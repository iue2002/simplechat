'use client';

import { useMemo } from 'react';
import { useApp } from '@/components/providers/app-provider';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { User, Users, Search, Plus, ArrowLeft } from 'lucide-react';

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  const { friends, groups, notifications, chatPreviews } = useApp();
  const pathname = usePathname();

  const isChatDetail =
    (pathname.startsWith('/app/chat/') && pathname !== '/app/chat') ||
    pathname.startsWith('/app/chat/group/');

  const sortedFriends = useMemo(() => {
    return [...friends].sort((a, b) => {
      const ta = chatPreviews[a.id]?.timestamp ?? 0;
      const tb = chatPreviews[b.id]?.timestamp ?? 0;
      if (tb !== ta) return tb - ta;
      return a.username.localeCompare(b.username);
    });
  }, [friends, chatPreviews]);

  const formatPreviewTime = (timestamp?: number) => {
    if (!timestamp) return '';
    const d = new Date(timestamp);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    return sameDay
      ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '昨天';
  };

  const getUnreadCount = (friendId: string) => {
    const link = `/app/chat/${friendId}`;
    return notifications.filter((n) => !n.read && n.type === 'message' && n.link === link).length;
  };

  return (
    /**
     * 三栏容器：占满父级高度，overflow hidden 防止子列表撑出
     * 桌面（≥640px）：flex-row，左侧列表 w-64 + 右侧聊天 flex-1，两栏永远可见
     * 手机（<640px）：列表和聊天全屏切换，详情时显示返回按钮
     */
    <div className="flex h-full overflow-hidden">

      {/* ─── 左侧会话列表 ─────────────────────────────────────────── */}
      <div
        className={cn(
          'flex-shrink-0 border-r border-border bg-white flex flex-col',
          // 桌面端（≥640px）：始终显示，固定宽度
          'sm:flex sm:w-64 md:w-72 lg:w-80 xl:w-96',
          // 手机端（<640px）：聊天详情时隐藏列表，非详情时全屏显示列表
          isChatDetail
            ? 'hidden sm:flex'
            : 'flex w-full sm:w-64 md:w-72 lg:w-80 xl:w-96'
        )}
      >
        {/* 搜索栏 */}
        <div className="flex-shrink-0 flex items-center gap-2 px-4 py-3 border-b border-border/40 bg-white h-[60px]">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input
              type="text"
              placeholder="搜索"
              className="w-full bg-gray-100 text-sm rounded-full pl-8 pr-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#12b7f5]/40 transition-all text-gray-800 placeholder:text-gray-400"
            />
          </div>
          <button className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center hover:bg-gray-200 transition-colors text-gray-500">
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {/* 会话列表 */}
        <div className="flex-1 overflow-y-auto">
          {friends.length > 0 || groups.length > 0 ? (
            <div>
              {/* 群聊 */}
              {groups.map((group) => {
                const isActive = pathname === `/app/chat/group/${group.id}`;
                return (
                  <Link
                    key={group.id}
                    href={`/app/chat/group/${group.id}`}
                    className={cn(
                      'flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors',
                      isActive && 'bg-[#12b7f5]/10'
                    )}
                  >
                    <div className="flex-shrink-0 w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
                      <Users className="w-6 h-6 text-blue-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center">
                        <p className="font-semibold text-[15px] text-gray-900 truncate">{group.name}</p>
                        <span className="text-xs text-gray-400 ml-2 flex-shrink-0">群聊</span>
                      </div>
                      <p className="text-[13px] text-gray-400 truncate mt-0.5">[群聊消息]</p>
                    </div>
                  </Link>
                );
              })}

              {/* 私聊 */}
              {sortedFriends.map((friend) => {
                const isActive = pathname === `/app/chat/${friend.id}`;
                const preview = chatPreviews[friend.id];
                const unread = getUnreadCount(friend.id);
                return (
                  <Link
                    key={friend.id}
                    href={`/app/chat/${friend.id}`}
                    className={cn(
                      'flex items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors',
                      isActive && 'bg-[#12b7f5]/10'
                    )}
                  >
                    {/* 头像 + 在线点 + 未读角标 */}
                    <div className="relative flex-shrink-0">
                      <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#12b7f5] to-[#33c9ff] flex items-center justify-center shadow-sm">
                        <span className="text-lg font-bold text-white">
                          {friend.username[0].toUpperCase()}
                        </span>
                      </div>
                      {/* 在线状态 */}
                      <div
                        className={cn(
                          'absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white',
                          friend.online ? 'bg-green-400' : 'bg-gray-300'
                        )}
                      />
                      {/* 未读红点 */}
                      {unread > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] leading-[18px] text-center font-semibold border-2 border-white">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </div>

                    {/* 名字 + 预览 */}
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center">
                        <p className="font-semibold text-[15px] text-gray-900 truncate">{friend.username}</p>
                        {preview?.timestamp && (
                          <span className="text-xs text-gray-400 ml-2 flex-shrink-0">
                            {formatPreviewTime(preview.timestamp)}
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] text-gray-400 truncate mt-0.5">
                        {preview ? `${preview.senderName}: ${preview.content}` : '点击开始聊天...'}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full gap-3 p-8 text-center text-gray-400">
              <User className="w-12 h-12 opacity-20" />
              <p className="text-sm">暂无联系人</p>
              <Link href="/app/friends" className="text-[#12b7f5] hover:underline text-xs">
                去添加好友
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* ─── 右侧聊天区 ───────────────────────────────────────────── */}
      {/*
        桌面端（≥640px）：始终 flex-1 显示
        手机端（<640px）：非详情时隐藏右侧（显示列表），详情时全屏显示聊天
      */}
      <div
        className={cn(
          'flex-1 flex flex-col overflow-hidden bg-[#f5f6fa] relative',
          !isChatDetail ? 'hidden sm:flex' : 'flex sm:pb-0 pb-[60px]'
        )}
      >
        {/* 手机端聊天详情：顶部返回按钮 */}
        {isChatDetail && (
          <Link
            href="/app/chat"
            className="sm:hidden flex items-center gap-1 px-3 py-2 text-[#12b7f5] text-sm font-medium bg-white border-b border-gray-100 flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            返回列表
          </Link>
        )}
        {children}
      </div>
    </div>
  );
}
