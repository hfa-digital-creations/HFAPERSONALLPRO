import { useOutlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { getSocket } from '@/lib/socket';
import { toast } from '@/store/toast.store';
import { motion, AnimatePresence } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toaster } from '@/components/ui/Toaster';
import { DataBackground } from '@/components/ui/DataBackground';
import { CustomCursor } from '@/components/ui/CustomCursor';
import { AiWidget } from '@/components/ai/AiWidget';

export function AppShell() {
  const location = useLocation();
  const outlet = useOutlet();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  // An AI code fix finished (Settings → System health) — tell the user wherever they are.
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onDone = (e: { status: string; message: string }) => (e.status === 'succeeded' ? toast.success(e.message) : toast.error(e.message));
    socket.on('code-fix:done', onDone);
    return () => {
      socket.off('code-fix:done', onDone);
    };
  }, []);
  return (
    <div className="relative flex h-screen bg-background overflow-hidden">
      {/* Animated Data Background */}
      <DataBackground />
      <CustomCursor />

      {/* Main Layout */}
      {isMobileSidebarOpen && (
        <div 
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-sm md:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}
      <Sidebar isMobileOpen={isMobileSidebarOpen} setIsMobileOpen={setIsMobileSidebarOpen} />
      <div className="relative flex flex-1 flex-col overflow-hidden z-10">
        <Topbar toggleMobileSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)} />
        <main className="scrollbar-thin flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-6 relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              transition={{ duration: 0.3, ease: 'easeOut' }}
              className="h-full w-full"
            >
              {outlet}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <ConfirmDialog />
      <Toaster />
      <AiWidget />
    </div>
  );
}
