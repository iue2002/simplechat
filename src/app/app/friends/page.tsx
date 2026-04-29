'use client';

import { useState } from 'react';
import { useApp } from '@/components/providers/app-provider';
import { getSocket } from '@/lib/socket';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { UserPlus, UserMinus, Search, User, Wifi, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';

export default function FriendsPage() {
  const { friends, user } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResult, setSearchResult] = useState<{ id: string; username: string } | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSearch = () => {
    if (!searchQuery.trim()) return;
    console.log('添加好友按钮被点击，搜索查询:', searchQuery);
    const socket = getSocket();
    console.log('Socket 实例:', socket);
    console.log('Socket 连接状态:', socket.connected);
    
    // 检查 Socket 连接状态
    if (!socket.connected) {
      console.log('Socket 未连接，等待连接...');
      // 等待连接成功后再发送请求
      socket.once('connect', () => {
        console.log('Socket 连接成功，发送 add_friend 事件');
        socket.emit('add_friend', { username: searchQuery });
      });
    } else {
      console.log('Socket 已连接，发送 add_friend 事件');
      socket.emit('add_friend', { username: searchQuery });
    }
    
    socket.once('friend_added', (data: { username: string }) => {
      console.log('收到 friend_added 事件:', data);
      setSuccess(`已添加 ${data.username} 为好友！`);
      setSearchQuery('');
      setSearchResult(null);
      setTimeout(() => setSuccess(''), 3000);
    });

    socket.once('friend_error', (data: { message: string }) => {
      console.log('收到 friend_error 事件:', data);
      setError(data.message);
      setTimeout(() => setError(''), 3000);
    });
  };

  const handleRemoveFriend = (friendId: string) => {
    const socket = getSocket();
    socket.emit('remove_friend', { friendId });
  };

  return (
    <div className="p-6 space-y-6 grid-bg min-h-full">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-display font-bold">好友</h1>
          <p className="text-muted-foreground font-mono text-sm mt-1">
            管理你的战术网络
          </p>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary/50 border border-border">
          <Wifi className="w-4 h-4 text-green-500" />
          <span className="text-sm font-mono">{friends.filter((f) => f.online).length} 在线</span>
        </div>
      </div>

      {/* Search */}
      <Card className="bg-card/80 border-border">
        <CardContent className="p-4">
          <div className="flex gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <Input
                placeholder="搜索用户名..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="pl-10 bg-secondary/50 border-border"
              />
            </div>
            <Button onClick={handleSearch} className="cyber-btn">
              <UserPlus className="w-4 h-4 mr-2" />
              添加
            </Button>
          </div>
          {error && (
            <p className="text-destructive text-sm mt-2 animate-slide-up">{error}</p>
          )}
          {success && (
            <p className="text-green-500 text-sm mt-2 animate-slide-up">{success}</p>
          )}
        </CardContent>
      </Card>

      {/* Friends List */}
      <div className="space-y-4">
        <h2 className="text-lg font-semibold font-display">你的网络</h2>
        
        {friends.length > 0 ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {friends.map((friend) => (
              <Card key={friend.id} className="bg-card/80 border-border hover:border-primary/30 transition-all">
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    <div className="relative">
                      <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center">
                        <span className="text-lg font-bold text-primary">
                          {friend.username[0].toUpperCase()}
                        </span>
                      </div>
                      <div
                        className={cn(
                          'absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full border-2 border-card',
                          friend.online ? 'bg-green-500' : 'bg-muted'
                        )}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold truncate">{friend.username}</p>
                      <p className="text-xs text-muted-foreground font-mono flex items-center gap-1">
                        {friend.online ? (
                          <>
                            <Wifi className="w-3 h-3 text-green-500" />
                            在线
                          </>
                        ) : (
                          <>
                            <WifiOff className="w-3 h-3" />
                            离线
                          </>
                        )}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Link href={`/app/chat/${friend.id}`}>
                        <Button size="sm" variant="outline" className="border-primary/50 text-primary hover:bg-primary/10">
                          聊天
                        </Button>
                      </Link>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRemoveFriend(friend.id)}
                        className="border-destructive/50 text-destructive hover:bg-destructive/10"
                      >
                        <UserMinus className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="bg-card/50 border-border">
            <CardContent className="p-8 text-center">
              <User className="w-16 h-16 mx-auto mb-4 text-muted-foreground/50" />
              <h3 className="text-lg font-semibold mb-2">还没有好友</h3>
              <p className="text-muted-foreground text-sm">
                添加好友开始聊天和一起游戏！
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
