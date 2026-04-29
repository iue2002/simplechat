'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Registration failed');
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
        <div className="absolute top-20 left-20 w-64 h-64 bg-accent/5 rounded-full blur-3xl" />
        <div className="absolute bottom-20 right-20 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />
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

        {/* Register Card */}
        <div className="bg-card border border-border rounded-xl p-8 glow-border">
          <h2 className="text-2xl font-semibold mb-6 font-display tracking-wide">
            创建账号
          </h2>

          <form onSubmit={handleRegister} className="space-y-5">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                操作员ID
              </label>
              <Input
                type="text"
                placeholder="选择用户名"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="bg-secondary/50 border-border focus:border-primary transition-colors h-11"
                autoComplete="username"
                minLength={3}
                maxLength={20}
              />
              <p className="text-xs text-muted-foreground">3-20个字符</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                访问码
              </label>
              <Input
                type="password"
                placeholder="创建密码"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-secondary/50 border-border focus:border-primary transition-colors h-11"
                autoComplete="new-password"
                minLength={6}
              />
              <p className="text-xs text-muted-foreground">至少6个字符</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">
                确认访问码
              </label>
              <Input
                type="password"
                placeholder="确认密码"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="bg-secondary/50 border-border focus:border-primary transition-colors h-11"
                autoComplete="new-password"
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
                  创建中...
                </span>
              ) : (
                '注册'
              )}
            </Button>
          </form>

          <div className="mt-6 text-center">
            <p className="text-muted-foreground text-sm">
              已有账号？{' '}
              <Link href="/login" className="text-primary hover:underline">
                登录
              </Link>
            </p>
          </div>

        </div>

        {/* Back link */}
        <div className="text-center mt-6">
          <Link href="/login" className="text-muted-foreground/50 text-sm hover:text-muted-foreground transition-colors font-mono">
            &lt; 返回登录
          </Link>
        </div>
      </div>
    </div>
  );
}
