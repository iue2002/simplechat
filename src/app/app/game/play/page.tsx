'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useApp } from '@/components/providers/app-provider';
import Game2D from '@/components/game/Game2D';

export default function GamePlayPage() {
  const searchParams = useSearchParams();
  const roomId = searchParams.get('roomId') || searchParams.get('room') || '';
  const { user } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [gameReady, setGameReady] = useState(false);

  const handleReady = useCallback(() => {
    setGameReady(true);
    // Hide loading overlay
    setTimeout(() => {
      const loadingEl = document.getElementById('bb-loading');
      if (loadingEl) loadingEl.style.display = 'none';
    }, 500);
  }, []);

  const handleError = useCallback((err: string) => {
    setError(err);
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-black text-white select-none">
      {/* BananaBread Engine - full screen */}
      <Game2D
          key={roomId}
          roomId={roomId}
          username={user?.username || 'Player'} 
          userId={user?.id || ''} 
          onReady={handleReady} 
          onError={handleError} 
        />

      {/* Error display */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center z-[100] bg-black/90">
          <div className="text-center max-w-md p-6 rounded-xl border border-red-500/30 bg-red-950/50">
            <h3 className="text-lg font-bold text-red-400 mb-2">Engine Error</h3>
            <p className="text-sm text-red-200/80 mb-4">{error}</p>
            <Button variant="outline" onClick={() => window.location.reload()}>
              Reload Page
            </Button>
          </div>
        </div>
      )}

      {/* Top bar - Room info */}
      <div className="absolute left-4 top-4 z-20 flex items-center gap-2 rounded-lg border border-white/10 bg-black/60 px-3 py-1.5 text-xs text-white/70 backdrop-blur-sm pointer-events-none">
        <span>Room: {roomId || '---'}</span>
        <span>|</span>
        <span>{user?.username || 'Guest'}</span>
      </div>

      {/* Exit button */}
      <div className="absolute bottom-4 right-4 z-20">
        <Button asChild variant="secondary" size="sm" className="bg-white/15 hover:bg-white/25 text-white border-white/20 backdrop-blur-sm">
          <Link href="/app/game">Exit Room</Link>
        </Button>
      </div>

      <div className="absolute top-4 left-4 bg-black/70 text-white p-3 rounded-lg text-sm">
          <p className="font-bold mb-1">Controls:</p>
          <p>WASD - Move</p>
          <p>Mouse - Aim</p>
          <p>Left Click / Space - Shoot</p>
          <p>R - Reload</p>
        </div>
    </div>
  );
}
