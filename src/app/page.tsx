import { Suspense } from 'react';
import { ObsidianTerminalApp } from '@/components/ObsidianTerminalApp';

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#040507] font-mono text-xs text-[#00d4ff]">
          Booting Obsidian Terminal…
        </div>
      }
    >
      <ObsidianTerminalApp />
    </Suspense>
  );
}
