import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

export function DataBackground() {
  const [nodes, setNodes] = useState<Array<{ id: number; size: number; left: number; top: number; duration: number; delay: number }>>([]);

  useEffect(() => {
    // Generate static nodes array on mount to represent an AI neural network
    const newNodes = Array.from({ length: 35 }).map((_, i) => ({
      id: i,
      size: Math.random() * 5 + 2, // 2px to 7px
      left: Math.random() * 100, // 0 to 100%
      top: Math.random() * 100, // 0 to 100%
      duration: Math.random() * 8 + 4, // 4s to 12s pulsing
      delay: Math.random() * 5,
    }));
    setNodes(newNodes);
  }, []);

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
      {/* Animated AI Aurora Blobs */}
      <motion.div 
        className="absolute top-[-10%] right-[-5%] w-[800px] h-[800px] rounded-full bg-glow-orange opacity-50"
        animate={{
          x: ['-5%', '5%', '-5%'],
          y: ['-5%', '5%', '-5%'],
          scale: [1, 1.05, 1],
        }}
        transition={{ duration: 15, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div 
        className="absolute bottom-[-10%] left-[10%] w-[700px] h-[700px] rounded-full bg-glow-orange opacity-40"
        animate={{
          x: ['5%', '-5%', '5%'],
          y: ['5%', '-5%', '5%'],
          scale: [1, 1.1, 1],
        }}
        transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div 
        className="absolute top-[30%] left-[30%] w-[600px] h-[600px] rounded-full bg-glow-orange opacity-20"
        animate={{
          x: ['-8%', '8%', '-8%'],
          y: ['8%', '-8%', '8%'],
          scale: [1, 1.15, 1],
        }}
        transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
      />
      
      {/* Pulsating Neural Nodes */}
      {nodes.map((n) => (
        <motion.div
          key={n.id}
          className="absolute rounded-full bg-accent shadow-[0_0_15px_rgba(249,115,22,1)]"
          style={{
            width: n.size,
            height: n.size,
            left: `${n.left}%`,
            top: `${n.top}%`,
          }}
          animate={{
            opacity: [0.1, 0.9, 0.1],
            scale: [1, 1.5, 1],
          }}
          transition={{
            duration: n.duration,
            repeat: Infinity,
            delay: n.delay,
            ease: 'easeInOut',
          }}
        />
      ))}
    </div>
  );
}
