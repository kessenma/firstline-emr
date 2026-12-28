import React from 'react';
import { motion } from 'framer-motion';

interface ProgressBarProps {
    progress: number;
}

// Sign-up progress in the theme's primary (near-black / near-white), fading to the strong grey
// while unfinished. It was tinted by account type (blue, teal or orange) before Phase 7.
const FILL = 'hsl(var(--primary))';
const FILL_FADE = 'hsl(var(--border-strong))';

const ProgressBar: React.FC<ProgressBarProps> = ({ progress }) => {
    return (
        <div className="w-full bg-muted rounded-full h-2.5 mb-4 relative overflow-hidden">
            <div
                className="h-2.5 rounded-full transition-all duration-300 ease-in-out"
                style={{
                    width: `${progress}%`,
                    background: progress === 100 ? FILL : `linear-gradient(90deg, ${FILL}, ${FILL_FADE})`,
                    position: 'relative',
                }}
            >
                {progress < 100 && (
                    <motion.div
                        className="absolute top-0 left-0 h-full bg-linear-to-r from-white/0 via-white/20 to-white/0 rounded-full"
                        style={{
                            width: '100%',
                            x: -100,
                        }}
                        animate={{
                            x: 100,
                        }}
                        transition={{
                            duration: 2,
                            repeat: Infinity,
                            ease: 'linear',
                        }}
                    />
                )}
            </div>
        </div>
    );
};

export default ProgressBar;
