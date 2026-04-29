'use client';

import { useEffect, useRef, useState } from 'react';

interface BananaBreadGameProps {
  roomId?: string;
  username?: string;
  onReady?: () => void;
  onError?: (err: string) => void;
}

export default function BananaBreadGame({ username, onReady, onError }: BananaBreadGameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // Notify parent when game container mounts
    onReady?.();

    // Listen for messages from the game iframe
    const handleMessage = (event: MessageEvent) => {
      if (event.data?.type === 'iframe-ready') {
        console.log('[BB] Game iframe ready');
        setLoaded(true);
        if (iframeRef.current?.contentWindow && username) {
          iframeRef.current.contentWindow.postMessage(
            { type: 'set-player-name', name: username },
            '*'
          );
        }
      }
      if (event.data?.type === 'game-started') {
        console.log('[BB] Game started!');
      }
      if (event.data?.type === 'error' && event.data?.msg) {
        onError?.(event.data.msg);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only run once on mount
  }, []);

  return (
    <div className="relative w-full h-full bg-black">
      <iframe
        ref={iframeRef}
        src="/game/iframe.html"
        className="absolute inset-0 w-full h-full border-none"
        sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-downloads"
        allow="fullscreen; pointer-lock"
        title="BananaBread 3D FPS Game"
      />
      {/* Loading overlay while iframe loads */}
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a0f] z-50 transition-opacity duration-500">
          <div className="text-center">
            <div className="w-12 h-12 border-3 border-t-[#00ff88] border-white/10 rounded-full animate-spin mx-auto mb-4" />
            <p className="text-sm text-white/40 font-mono">Loading engine...</p>
          </div>
        </div>
      )}
    </div>
  );
}
