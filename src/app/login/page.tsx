'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Login failed');
        return;
      }

      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      router.push('/app');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background grid-bg relative overflow-hidden">
      {/* Decorative elements */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-20 w-64 h-64 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute bottom-20 right-20 w-96 h-96 bg-accent/5 rounded-full blur-3xl" />
      </div>

      {/* Scan line effect */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-[0.02]">
        <div className="w-full h-1 bg-primary animate-pulse" style={{ animation: 'scan-line 3s linear infinite' }} />
      </div>

      <div className="relative z-10 w-full max-w-md px-6">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold font-display glow-text text-primary tracking-wider">
            NEXUS ARENA
          </h1>
          <p className="text-muted-foreground mt-2 font-mono text-sm">
            战术聊天与战斗平台
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-card border border-border rounded-xl p-8 glow-border">
          <h2 className="text-2xl font-semibold mb-6 font-display tracking-wide">
            登录
          </h2>

          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                操作员ID
              </label>
              <Input
                type="text"
                placeholder="输入用户名"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="bg-secondary/50 border-border focus:border-primary transition-colors h-11"
                autoComplete="username"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                访问码
              </label>
              <Input
                type="password"
                placeholder="输入密码"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-secondary/50 border-border focus:border-primary transition-colors h-11"
                autoComplete="current-password"
              />
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm animate-slide-up">
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={loading}
              className={cn(
                'w-full h-11 bg-primary text-primary-foreground font-semibold',
                'hover:bg-primary/90 transition-all cyber-btn',
                loading && 'opacity-50 cursor-not-allowed'
              )}
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
                  正在验证...
                </span>
              ) : (
                '登录'
              )}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-muted-foreground text-sm">
              新操作员？{' '}
              <Link href="/register" className="text-primary hover:underline">
                注册
              </Link>
            </p>
          </div>

          {/* Demo accounts */}
          <div className="mt-6 pt-6 border-t border-border">
            <p className="text-xs text-muted-foreground mb-3 font-mono">演示账号</p>
            <div className="grid grid-cols-3 gap-2">
              {['Player1', 'Player2', 'Player3'].map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    setUsername(name);
                    setPassword('demo123');
                  }}
                  className="px-3 py-2 text-xs bg-secondary/50 border border-border rounded hover:border-primary/50 transition-colors font-mono"
                >
                  {name}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-2 font-mono">密码: demo123</p>
          </div>
        </div>

        {/* Footer */}
        <p className="text-center text-muted-foreground/50 text-xs mt-6 font-mono">
          v1.0.0 // NEXUS SYSTEMS
        </p>
      </div>
    </div>
  );
}
