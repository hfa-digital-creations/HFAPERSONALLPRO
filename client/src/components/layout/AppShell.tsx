import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { AiWidget } from '@/components/ai/AiWidget';

export function AppShell() {
  return (
    <div className="relative flex h-screen bg-surface overflow-hidden">
      {/* Ambient Orange & Amber Glow Backgrounds */}
      <div className="absolute top-[-20%] right-[-10%] w-[600px] h-[600px] rounded-full bg-glow-orange pointer-events-none z-0" />
      <div className="absolute bottom-[-15%] left-[20%] w-[500px] h-[500px] rounded-full bg-glow-orange pointer-events-none z-0 opacity-70" />

      <Sidebar />
      <div className="relative flex flex-1 flex-col overflow-hidden z-10">
        <Topbar />
        <main className="scrollbar-thin flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
      <ConfirmDialog />
      <AiWidget />
    </div>
  );
}
