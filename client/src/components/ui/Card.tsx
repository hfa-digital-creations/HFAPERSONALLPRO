import { type HTMLAttributes } from 'react';
import { motion } from 'framer-motion';
import clsx from 'clsx';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-10px" }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className={clsx('rounded-xl border border-surface-border bg-surface-raised p-5', className)}
      {...(props as any)}
    />
  );
}
