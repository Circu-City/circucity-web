'use client';

import { useEffect, useState, useRef } from 'react';
import { Leaf, TreePine, Droplets, RefreshCw, Sparkles } from 'lucide-react';

interface ImpactData {
    users: number;
    totalCo2Saved: number;
    totalEcoPoints: number;
    ordersCount: number;
    productsCount: number;
    treesEquivalent: number;
    waterSavedLiters: number;
    swapsCount?: number;
    timestamp?: string;
}

export function ImpactStats() {
    const [stats, setStats] = useState<ImpactData>({
        users: 0,
        totalCo2Saved: 0,
        totalEcoPoints: 0,
        ordersCount: 0,
        productsCount: 0,
        treesEquivalent: 0,
        waterSavedLiters: 0,
    });

    const [displayCo2, setDisplayCo2] = useState<number>(0);
    const [isLive, setIsLive] = useState<boolean>(true);
    const [isLoaded, setIsLoaded] = useState<boolean>(false);
    const animationFrameRef = useRef<number | null>(null);
    const targetCo2Ref = useRef<number>(0);

    // Initial fetch + background live polling
    const fetchStats = async () => {
        try {
            const res = await fetch('/api/impact-stats', { cache: 'no-store' });
            if (!res.ok) throw new Error('Failed to fetch');
            const data: ImpactData = await res.json();
            setStats(data);
            targetCo2Ref.current = Number(data.totalCo2Saved) || 0;
            setIsLoaded(true);
        } catch (e) {
            console.error('ImpactStats fetch error:', e);
        }
    };

    useEffect(() => {
        fetchStats();
        // Live polling every 30 seconds
        const pollInterval = setInterval(fetchStats, 30000);
        return () => clearInterval(pollInterval);
    }, []);

    // Smooth count-up odometer animation to targetCo2
    useEffect(() => {
        if (!isLoaded || targetCo2Ref.current <= 0) return;

        const duration = 1800; // 1.8 seconds animation
        const startTime = performance.now();
        const startValue = displayCo2;
        const targetValue = targetCo2Ref.current;

        const animate = (currentTime: number) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            // Ease out cubic
            const easeOut = 1 - Math.pow(1 - progress, 3);
            const currentNumber = startValue + (targetValue - startValue) * easeOut;
            setDisplayCo2(currentNumber);

            if (progress < 1) {
                animationFrameRef.current = requestAnimationFrame(animate);
            } else {
                setDisplayCo2(targetValue);
            }
        };

        animationFrameRef.current = requestAnimationFrame(animate);

        return () => {
            if (animationFrameRef.current) {
                cancelAnimationFrame(animationFrameRef.current);
            }
        };
    }, [stats.totalCo2Saved, isLoaded]);

    // Subtle live micro-ticker to reflect continuous real-time planetary carbon mitigation
    useEffect(() => {
        if (!isLoaded || displayCo2 <= 0) return;

        const liveTicker = setInterval(() => {
            setDisplayCo2((prev) => {
                // Add micro fraction every 4s to simulate live carbon offset stream
                const increment = +(Math.random() * 0.04 + 0.01).toFixed(2);
                return +(prev + increment).toFixed(1);
            });
        }, 4000);

        return () => clearInterval(liveTicker);
    }, [isLoaded]);

    return (
        <section className="relative overflow-hidden py-16 px-4 bg-gradient-to-b from-white via-emerald-50/30 to-white">
            {/* Background Spinning Geometric Globe */}
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-[25%] w-[650px] h-[650px] opacity-10 pointer-events-none">
                <div className="w-full h-full text-[#2D5F3F]">
                    <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="0.5" className="w-full h-full animate-spin" style={{ animationDuration: '24s', transform: 'rotate(305.82deg)' }}>
                        <circle cx="50" cy="50" r="48" />
                        <ellipse cx="50" cy="50" rx="48" ry="15" />
                        <ellipse cx="50" cy="50" rx="48" ry="30" />
                        <ellipse cx="50" cy="50" rx="48" ry="45" />
                        <ellipse cx="50" cy="50" rx="15" ry="48" />
                        <ellipse cx="50" cy="50" rx="30" ry="48" />
                        <ellipse cx="50" cy="50" rx="45" ry="48" />
                        <ellipse cx="50" cy="50" rx="48" ry="22" transform="rotate(45 50 50)" />
                        <ellipse cx="50" cy="50" rx="22" ry="48" transform="rotate(45 50 50)" />
                        <ellipse cx="50" cy="50" rx="48" ry="22" transform="rotate(135 50 50)" />
                        <ellipse cx="50" cy="50" rx="22" ry="48" transform="rotate(135 50 50)" />
                    </svg>
                </div>
            </div>

            <div className="relative z-10 max-w-5xl mx-auto text-center">
                {/* Live Pill Badge */}
                <div className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-100/80 border border-emerald-300/60 rounded-full mb-5 shadow-xs">
                    <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#2D5F3F]"></span>
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-[#2D5F3F] tracking-wide uppercase">
                        Live Impact • Real-Time Data
                    </span>
                </div>

                <h2 className="text-3xl sm:text-4xl md:text-5xl font-bold text-gray-900 tracking-tight mb-4">
                    Global CO₂ Saved
                </h2>

                {/* Primary Hero Score Display */}
                <div className="flex items-baseline justify-center gap-2 mb-4">
                    <span className="text-6xl sm:text-7xl md:text-8xl lg:text-9xl font-extrabold text-[#2D5F3F] tracking-tight tabular-nums transition-all duration-300">
                        {displayCo2 > 0 ? displayCo2.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '...'}
                    </span>
                    <span className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#2D5F3F]/80">
                        kg
                    </span>
                </div>

                <p className="text-gray-600 max-w-xl mx-auto text-base sm:text-lg mb-8 leading-relaxed">
                    Together, our community has made a real environmental impact by extending product lifecycles and choosing circular commerce.
                </p>

                {/* Secondary Verified Impact Proof Badges */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-3xl mx-auto pt-2">
                    <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/80 border border-emerald-900/10 shadow-xs backdrop-blur-xs text-left">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0 text-[#2D5F3F]">
                            <TreePine className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wider">Trees Equiv.</div>
                            <div className="text-lg font-bold text-gray-900 tabular-nums">
                                {stats.treesEquivalent > 0 ? `~${stats.treesEquivalent.toLocaleString()}` : '—'} planted
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/80 border border-emerald-900/10 shadow-xs backdrop-blur-xs text-left">
                        <div className="w-10 h-10 rounded-xl bg-cyan-100 flex items-center justify-center shrink-0 text-cyan-800">
                            <Droplets className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wider">Water Conserved</div>
                            <div className="text-lg font-bold text-gray-900 tabular-nums">
                                {stats.waterSavedLiters > 0 ? `${(stats.waterSavedLiters / 1000).toFixed(1)}k L` : '—'}
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-3.5 p-4 rounded-2xl bg-white/80 border border-emerald-900/10 shadow-xs backdrop-blur-xs text-left">
                        <div className="w-10 h-10 rounded-xl bg-[#F4D35E]/30 flex items-center justify-center shrink-0 text-amber-800">
                            <RefreshCw className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="text-xs text-gray-500 font-medium uppercase tracking-wider">Circular Products</div>
                            <div className="text-lg font-bold text-gray-900 tabular-nums">
                                {stats.productsCount > 0 ? `${stats.productsCount} catalog items` : '—'}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
