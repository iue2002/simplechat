'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/providers/app-provider';
import { getSocket } from '@/lib/socket';
import { Button } from '@/components/ui/button';
import { Swords, Gamepad2, Users, Trophy, Zap, X, Send, MousePointerClick, Keyboard, Mouse, RotateCcw, Move } from 'lucide-react';
import { cn } from '@/lib/utils';

export default function GamePage() {
  const router = useRouter();
  const { user, friends } = useApp();
  const [creating, setCreating] = useState(false);
  const [inviteMode, setInviteMode] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());

  // 创建房间并直接进入
  const handleCreateRoom = () => {
    if (!user) return;
    setCreating(true);
    const socket = getSocket();
    const roomId = `room_${Date.now()}`;
    socket.emit('join_game_room', { roomId });
    router.push(`/app/game/play?room=${roomId}`);
  };

  // 从大厅直接邀请好友：创建房间 + 发邀请 + 进入等待
  const handleInviteFriend = (friendId: string) => {
    if (!user) return;
    const socket = getSocket();
    const roomId = `room_${Date.now()}`;
    socket.emit('join_game_room', { roomId });
    socket.emit('invite_game', { roomId, friendIds: [friendId] });
    setInvitedIds((prev) => new Set(prev).add(friendId));
    setTimeout(() => {
      router.push(`/app/game/play?room=${roomId}`);
    }, 300);
  };

  const onlineFriends = friends.filter((f) => f.online);

  return (
    <div className="h-full flex flex-col bg-gradient-to-b from-[#e8f4fc] via-[#f0f8ff] to-[#ffffff] text-[#1a1a2e] overflow-y-auto">
      {/* Hero 区域 - 明亮天空蓝风格 */}
      <div className="relative flex flex-col items-center justify-center py-12 px-6 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-[#87ceeb]/30 via-transparent to-white/50 pointer-events-none" />
        <div className="absolute top-2 left-1/2 -translate-x-1/2 w-[500px] h-[250px] bg-[#87ceeb]/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 right-1/4 w-[200px] h-[200px] bg-[#d4a76a]/15 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center gap-4 text-center">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#e67e22] to-[#d35400] flex items-center justify-center shadow-lg shadow-orange-200/50">
            <Swords className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-black tracking-tight text-[#1a1a2e]">Strike Zone</h1>
          <p className="text-gray-500 max-w-sm text-sm leading-relaxed">
            2D 射击游戏 &middot; 好友邀战 &middot; 实时竞技
          </p>
        </div>
      </div>

      {/* 主内容区 */}
      <div className="flex-1 px-6 pb-8 max-w-2xl mx-auto w-full space-y-5">

        {/* 快速开始卡片 */}
        <div className="rounded-2xl border border-white/60 bg-white/90 backdrop-blur-md p-6 space-y-4 shadow-lg shadow-gray-200/40">
          <div className="flex items-center gap-3">
            <Zap className="w-5 h-5 text-[#e67e22]" />
            <h2 className="font-bold text-[#1a1a2e]">快速开始</h2>
          </div>
          <div className="flex gap-3">
            <Button
              onClick={handleCreateRoom}
              disabled={creating}
              className="flex-1 h-12 bg-gradient-to-r from-[#e67e22] to-[#d35400] hover:from-[#d35400] hover:to-[#ba4a00] text-white font-bold text-sm rounded-xl shadow-md shadow-orange-200/50 transition-all hover:shadow-lg hover:shadow-orange-300/50 disabled:opacity-50"
            >
              {creating ? '创建中...' : '创建房间'}
            </Button>
            <Button
              onClick={() => setInviteMode(!inviteMode)}
              variant="outline"
              className="flex-1 h-12 border-[#3498db]/30 hover:bg-[#3498db]/10 text-[#2980b9] font-bold text-sm rounded-xl transition-all"
            >
              <Swords className="w-4 h-4 mr-2" />
              {inviteMode ? '取消邀战' : '邀请好友对狙'}
            </Button>
          </div>
        </div>

        {/* 邀请好友面板 */}
        {inviteMode && (
          <div className="rounded-2xl border border-[#e67e22]/20 bg-white/85 backdrop-blur-md p-6 space-y-4 shadow-md animate-in slide-in-from-top duration-300">
            <div className="flex items-center gap-3">
              <Send className="w-5 h-5 text-[#e67e22]" />
              <h2 className="font-bold text-[#1a1a2e]">选择好友发起对狙</h2>
              <button onClick={() => setInviteMode(false)} className="ml-auto text-gray-400 hover:text-gray-600 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-gray-500 text-xs leading-relaxed">
              点击好友旁边的「邀战」按钮，将自动创建房间并发送邀请，好友可在聊天框或通知中接受邀请
            </p>

            {onlineFriends.length === 0 ? (
              <div className="py-8 text-center text-gray-400 text-sm">
                暂无在线好友
              </div>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto">
                {onlineFriends.map((friend) => {
                  const alreadyInvited = invitedIds.has(friend.id);
                  return (
                    <div
                      key={friend.id}
                      className="flex items-center gap-3 p-3 rounded-xl bg-gray-50/80 border border-gray-100 hover:border-[#e67e22]/30 transition-colors"
                    >
                      <div className="relative flex-shrink-0">
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#87ceeb]/30 to-[#d4a76a]/30 flex items-center justify-center border border-white shadow-sm">
                          <span className="text-sm font-bold text-[#1a1a2e]">
                            {friend.username[0]?.toUpperCase()}
                          </span>
                        </div>
                        <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-400 border-2 border-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[#1a1a2e] truncate">{friend.username}</p>
                        <p className="text-xs text-green-600">在线</p>
                      </div>
                      <Button
                        size="sm"
                        disabled={alreadyInvited}
                        className={cn(
                          'h-8 px-3 text-xs rounded-lg font-semibold transition-all',
                          alreadyInvited
                            ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                            : 'bg-[#e67e22] hover:bg-[#d35400] text-white shadow-sm'
                        )}
                        onClick={() => handleInviteFriend(friend.id)}
                      >
                        <Swords className="w-3 h-3 mr-1" />
                        {alreadyInvited ? '已邀请' : '邀战'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 在线好友 */}
        <div className="rounded-2xl border border-white/60 bg-white/90 backdrop-blur-md p-6 space-y-4 shadow-lg shadow-gray-200/40">
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-[#3498db]" />
            <h2 className="font-bold text-[#1a1a2e]">在线好友</h2>
            <span className="ml-auto text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">{onlineFriends.length} 人在线</span>
          </div>

          {onlineFriends.length === 0 ? (
            <div className="py-8 text-center text-gray-400 text-sm">
              暂无在线好友
            </div>
          ) : (
            <div className="space-y-2">
              {onlineFriends.map((friend) => (
                <div
                  key={friend.id}
                  className="flex items-center gap-3 p-3 rounded-xl bg-gray-50/70 border border-gray-100 hover:border-[#3498db]/30 transition-colors"
                >
                  <div className="relative flex-shrink-0">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#87ceeb]/30 to-[#d4a76a]/30 flex items-center justify-center border border-white shadow-sm">
                      <span className="text-sm font-bold text-[#1a1a2e]">
                        {friend.username[0]?.toUpperCase()}
                      </span>
                    </div>
                    <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-green-400 border-2 border-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-[#1a1a2e] truncate">{friend.username}</p>
                    <p className="text-xs text-green-600">在线</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-3 text-xs border-[#3498db]/30 hover:bg-[#3498db]/10 text-[#2980b9] rounded-lg font-semibold transition-all"
                    onClick={() => router.push(`/app/chat/${friend.id}`)}
                  >
                    聊天
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 操作说明 */}
        <div className="rounded-2xl border border-white/60 bg-white/90 backdrop-blur-md p-6 space-y-4 shadow-lg shadow-gray-200/40">
          <div className="flex items-center gap-3">
            <Trophy className="w-5 h-5 text-[#e67e22]" />
            <h2 className="font-bold text-[#1a1a2e]">操作指南</h2>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: Keyboard, title: 'WASD 移动', desc: '键盘控制角色移动' },
              { icon: MousePointerClick, title: '鼠标瞄准', desc: '鼠标控制射击方向' },
              { icon: Mouse, title: '左键射击', desc: '点击鼠标发射子弹' },
            ].map((tip) => {
              const IconComp = tip.icon;
              return (
                <div key={tip.title} className="rounded-xl bg-gray-50/80 p-3.5 border border-gray-100 hover:border-[#e67e22]/20 transition-colors group">
                  <IconComp className="w-5 h-5 mb-1.5 text-[#3498db] group-hover:text-[#e67e22] transition-colors" />
                  <p className="text-xs font-bold text-[#1a1a2e]">{tip.title}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5 leading-tight">{tip.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-center py-2">
          <Gamepad2 className="w-7 h-7 text-gray-200" />
        </div>
      </div>
    </div>
  );
}
