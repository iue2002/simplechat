'use client';

import { MessageSquare, Plus, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useState } from 'react';
import { useApp } from '@/components/providers/app-provider';
import { getSocket } from '@/lib/socket';

export default function ChatIndexPage() {
  const { friends } = useApp();
  const [showCreate, setShowCreate] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  const toggleMember = (friendId: string) => {
    setSelectedMembers((prev) =>
      prev.includes(friendId)
        ? prev.filter((id) => id !== friendId)
        : [...prev, friendId]
    );
  };

  const handleCreateGroup = () => {
    if (!groupName.trim()) return;

    // Ensure at least two other members are included so group 总人数为 3（含自己）
    const available = friends.map(f => f.id).filter(id => !selectedMembers.includes(id));
    const needed = Math.max(0, 2 - selectedMembers.length);
    const autoAdd = available.slice(0, needed);
    const membersToSend = [...selectedMembers, ...autoAdd];

    if (membersToSend.length < 1) return; // 无好友可加

    const socket = getSocket();
    socket.emit('create_group', {
      name: groupName.trim(),
      members: membersToSend,
    });

    socket.once('group_created', () => {
      setShowCreate(false);
      setGroupName('');
      setSelectedMembers([]);
    });
  };

  return (
    <div className="h-full flex flex-col items-center justify-center text-muted-foreground bg-grid-white/[0.02]">
      {!showCreate ? (
        <>
          <div className="w-24 h-24 rounded-full bg-secondary/50 flex items-center justify-center mb-6">
            <MessageSquare className="w-10 h-10 opacity-50" />
          </div>
          <h3 className="text-xl font-medium mb-2 font-display">欢迎使用消息中心</h3>
          <p className="text-sm opacity-60 mb-6">在左侧选择一个联系人或群组开始聊天</p>
          <Button onClick={() => setShowCreate(true)} variant="outline" className="gap-2">
            <Plus className="w-4 h-4" />
            发起群聊
          </Button>
        </>
      ) : (
        <Card className="w-full max-w-md bg-card/80 border-border m-4 animate-in fade-in zoom-in duration-200">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold font-display">发起群聊</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="p-2 hover:bg-secondary rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-muted-foreground block mb-2">
                  群组名称
                </label>
                <Input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="输入群聊名称..."
                  className="bg-secondary/50 border-border"
                />
              </div>

              <div>
                <label className="text-sm font-medium text-muted-foreground block mb-2">
                  选择邀请的好友
                </label>
                <div className="flex flex-wrap gap-2">
                  {friends.map((friend) => (
                    <button
                      key={friend.id}
                      onClick={() => toggleMember(friend.id)}
                      className={`px-3 py-2 rounded-lg text-sm transition-all ${
                        selectedMembers.includes(friend.id)
                          ? 'bg-primary/20 border border-primary text-primary'
                          : 'bg-secondary/50 border border-border hover:border-primary/50'
                      }`}
                    >
                      {friend.username}
                    </button>
                  ))}
                </div>
                {friends.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    先添加好友才能邀请他们
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setShowCreate(false)}
                  className="flex-1"
                >
                  取消
                </Button>
                <Button
                  onClick={handleCreateGroup}
                  disabled={!groupName.trim() || (friends.length < 1 && selectedMembers.length < 1)}
                  className="flex-1"
                >
                  创建并开始聊天
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
