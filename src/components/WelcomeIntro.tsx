import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { WaymarkLogo } from './WaymarkLogo';
import { GlassBackdrop, GlassButton, GlassCard } from './glass/GlassPrimitives';

interface WelcomeIntroProps {
  onComplete: () => void;
}

export const WelcomeIntro: React.FC<WelcomeIntroProps> = ({ onComplete }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onComplete();
    }, 3900);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, y: -18 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 text-slate-900 dark:text-slate-50 overflow-hidden flex flex-col items-center justify-center px-6"
    >
      <GlassBackdrop />

      {/* Skip control */}
      <div className="absolute top-6 right-6 z-20">
        <GlassButton variant="secondary" size="sm" onClick={onComplete}>
          Skip Intro
        </GlassButton>
      </div>

      {/* Swaying luminous flight ribbons + gliding aircraft */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 520"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-[115vw] max-w-none h-[440px] md:h-[520px]"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <linearGradient id="ribbon-cyan" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#06B6D4" stopOpacity="0" />
              <stop offset="35%" stopColor="#22D3EE" stopOpacity="0.85" />
              <stop offset="75%" stopColor="#38BDF8" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#818CF8" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ribbon-rose" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FB7185" stopOpacity="0" />
              <stop offset="35%" stopColor="#F472B6" stopOpacity="0.72" />
              <stop offset="75%" stopColor="#FBBF24" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#FB923C" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ribbon-teal" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#14B8A6" stopOpacity="0" />
              <stop offset="40%" stopColor="#2DD4BF" stopOpacity="0.7" />
              <stop offset="80%" stopColor="#38BDF8" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ribbon-violet" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#A78BFA" stopOpacity="0" />
              <stop offset="40%" stopColor="#C084FC" stopOpacity="0.65" />
              <stop offset="75%" stopColor="#22D3EE" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
            </linearGradient>
          </defs>

          <motion.path
            d="M -120 330 C 180 410, 380 150, 720 250 C 1020 340, 1210 120, 1580 190"
            stroke="url(#ribbon-cyan)"
            strokeWidth="12"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0, y: 12 }}
            animate={{
              pathLength: [0, 1, 1],
              opacity: [0, 0.92, 0],
              y: [12, -14, 6, -18],
              x: [0, 24, 90],
            }}
            transition={{
              duration: 3.4,
              times: [0, 0.55, 1],
              ease: [0.16, 1, 0.3, 1],
            }}
          />

          <motion.path
            d="M -140 355 C 160 435, 410 185, 745 275 C 1040 355, 1230 155, 1590 215"
            stroke="url(#ribbon-rose)"
            strokeWidth="9"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0, y: -8 }}
            animate={{
              pathLength: [0, 1, 1],
              opacity: [0, 0.84, 0],
              y: [-8, 16, -12, 14],
              x: [0, 32, 110],
            }}
            transition={{
              duration: 3.5,
              delay: 0.08,
              times: [0, 0.55, 1],
              ease: [0.16, 1, 0.3, 1],
            }}
          />

          <motion.path
            d="M -100 305 C 210 385, 360 125, 700 225 C 1005 315, 1200 100, 1560 165"
            stroke="url(#ribbon-teal)"
            strokeWidth="7"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0, y: 8 }}
            animate={{
              pathLength: [0, 1, 1],
              opacity: [0, 0.78, 0],
              y: [8, -10, 12, -8],
              x: [0, 20, 85],
            }}
            transition={{
              duration: 3.3,
              delay: 0.14,
              times: [0, 0.55, 1],
              ease: [0.16, 1, 0.3, 1],
            }}
          />

          <motion.path
            d="M -130 375 C 190 450, 440 205, 760 295 C 1070 380, 1250 175, 1600 235"
            stroke="url(#ribbon-violet)"
            strokeWidth="4.5"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{
              pathLength: [0, 1, 1],
              opacity: [0, 0.74, 0],
              y: [0, 14, -10, 10],
              x: [0, 40, 120],
            }}
            transition={{
              duration: 3.45,
              delay: 0.18,
              times: [0, 0.58, 1],
              ease: [0.16, 1, 0.3, 1],
            }}
          />
        </svg>

        {/* Gliding Flight Aircraft */}
        <motion.div
          initial={{ x: '-58vw', y: 95, rotate: -14, opacity: 0, scale: 0.85 }}
          animate={{
            x: ['-58vw', '-18vw', '14vw', '62vw'],
            y: [95, -42, 26, -78],
            rotate: [-14, -22, 10, -18],
            opacity: [0, 1, 1, 0],
            scale: [0.85, 1.08, 1.04, 0.92],
          }}
          transition={{
            duration: 2.9,
            times: [0, 0.36, 0.68, 1],
            ease: [0.22, 1, 0.36, 1],
          }}
          className="absolute z-10"
        >
          <svg
            width="76"
            height="76"
            viewBox="0 0 64 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="drop-shadow-[0_4px_14px_rgba(34,211,238,0.45)]"
          >
            <path
              d="M57 25.5L38.2 29.8L22.5 11.5L16.4 13.1L25.6 31.8L12.5 34.8L7.5 29.5L3.8 30.6L7.4 39.2L11.2 46.8L14.9 45.7L14.1 39.2L27.5 36.8L24.5 54.4L30.7 52.8L41.5 34.2L57.8 30.4C59.8 29.9 60.8 28.4 60.4 26.8C60 25.4 58.6 25.1 57 25.5Z"
              className="fill-slate-900 dark:fill-white"
            />
            <path
              d="M38.2 29.8L22.5 11.5L19.4 12.3L31.4 31.2L38.2 29.8Z"
              fill="#22D3EE"
            />
          </svg>
        </motion.div>
      </div>

      {/* Center Frosted Glass Welcome Card */}
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{
          duration: 0.75,
          delay: 0.55,
          ease: [0.16, 1, 0.3, 1],
        }}
        className="relative z-10 w-full max-w-lg"
      >
        <GlassCard
          elevated
          as="div"
          className="px-8 py-9 text-center flex flex-col items-center"
        >
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="mb-5"
          >
            <WaymarkLogo size="lg" />
          </motion.div>

          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white">
            Waymark
          </h1>

          <p className="mt-3 text-sm sm:text-base text-slate-700 dark:text-slate-200 leading-relaxed text-balance">
            Welcome aboard. Plan constraint-checked itineraries in INR or global currencies, explore live international flight fares, and export straight to your calendar.
          </p>

          <div className="mt-7 flex flex-col items-center gap-4">
            <GlassButton
              variant="primary"
              onClick={onComplete}
              className="px-5 py-2.5 text-sm"
            >
              Open Travel Planner
              <ArrowRight className="w-4 h-4" />
            </GlassButton>

            <div className="w-44 h-1.5 bg-slate-900/15 dark:bg-white/15 rounded-full overflow-hidden">
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 3.6, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className="h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-teal-300"
              />
            </div>
          </div>
        </GlassCard>
      </motion.div>
    </motion.div>
  );
};
