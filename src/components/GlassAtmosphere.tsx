import { useEffect, useRef } from 'react';
import gsap from 'gsap';

export function GlassAtmosphere() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const tweens = Array.from(root.querySelectorAll<HTMLElement>('[data-orb]')).map((orb, index) =>
      gsap.to(orb, {
        x: index % 2 === 0 ? 48 : -40,
        y: index % 2 === 0 ? -32 : 36,
        duration: 16 + index * 5,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      })
    );

    return () => {
      tweens.forEach(tween => tween.kill());
    };
  }, []);

  return (
    <div ref={rootRef} className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div className="absolute inset-0 bg-[#0B0D12]" />
      <div data-orb className="absolute -left-16 top-[-8%] h-[42rem] w-[42rem] rounded-full bg-[#FFCD00]/12 blur-[120px]" />
      <div data-orb className="absolute right-[-8%] top-[28%] h-[36rem] w-[36rem] rounded-full bg-[#8d6a3a]/20 blur-[130px]" />
      <div data-orb className="absolute bottom-[-12%] left-[28%] h-[32rem] w-[32rem] rounded-full bg-[#f4efe4]/8 blur-[140px]" />
    </div>
  );
}
