import { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';

export function CustomCursor() {
  const cursorX = useMotionValue(-100);
  const cursorY = useMotionValue(-100);
  const [isHovering, setIsHovering] = useState(false);

  // Smooth out the movement using a spring for the particle swarm container
  const springConfig = { damping: 20, stiffness: 300, mass: 0.5 };
  const cursorXSpring = useSpring(cursorX, springConfig);
  const cursorYSpring = useSpring(cursorY, springConfig);

  useEffect(() => {
    const moveCursor = (e: MouseEvent) => {
      cursorX.set(e.clientX);
      cursorY.set(e.clientY);
    };

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName.toLowerCase() === 'button' ||
        target.tagName.toLowerCase() === 'a' ||
        target.closest('button') ||
        target.closest('a') ||
        target.closest('[role="button"]')
      ) {
        setIsHovering(true);
      } else {
        setIsHovering(false);
      }
    };

    window.addEventListener('mousemove', moveCursor);
    window.addEventListener('mouseover', handleMouseOver);
    document.documentElement.classList.add('has-custom-cursor');

    return () => {
      document.documentElement.classList.remove('has-custom-cursor');
      window.removeEventListener('mousemove', moveCursor);
      window.removeEventListener('mouseover', handleMouseOver);
    };
  }, [cursorX, cursorY]);

  return (
    <>
      {/* Orbiting Particle Swarm */}
      <motion.div
        className="fixed top-0 left-0 pointer-events-none z-[9999]"
        style={{
          x: cursorXSpring,
          y: cursorYSpring,
        }}
        animate={{
          rotate: 360,
        }}
        transition={{
          rotate: { duration: isHovering ? 2 : 5, repeat: Infinity, ease: 'linear' },
        }}
      >
        {Array.from({ length: 8 }).map((_, i) => {
          const angle = (i * 360) / 8;
          const isLarge = i % 2 === 0;
          return (
            <motion.div
              key={i}
              className="absolute rounded-full bg-accent shadow-[0_0_8px_rgba(249,115,22,1)]"
              style={{
                width: isLarge ? 6 : 4,
                height: isLarge ? 6 : 4,
                marginTop: isLarge ? -3 : -2,
                marginLeft: isLarge ? -3 : -2,
              }}
              animate={{
                x: Math.cos((angle * Math.PI) / 180) * (isHovering ? 32 : 18),
                y: Math.sin((angle * Math.PI) / 180) * (isHovering ? 32 : 18),
                opacity: isHovering ? 1 : 0.6,
                scale: isHovering ? 1.5 : 1,
              }}
              transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            />
          );
        })}
      </motion.div>

      {/* Inner Sci-Fi Arrow */}
      <motion.div
        className="fixed top-0 left-0 pointer-events-none z-[10000] drop-shadow-[0_0_8px_rgba(249,115,22,1)]"
        style={{ x: cursorX, y: cursorY }}
        animate={{
          scale: isHovering ? 0.8 : 1,
          rotate: isHovering ? -10 : 0,
        }}
        transition={{ type: 'spring', stiffness: 400, damping: 15 }}
      >
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M0 0L24 8.5L12 12L8.5 24L0 0Z" fill="#F97316" stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </motion.div>
    </>
  );
}
