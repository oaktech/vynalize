import { Suspense, useEffect, useState } from 'react';
import { components } from '../visualizer/VisualizerView';
import type { VisualizerMode } from '../../types';
import { startSyntheticAudio } from './syntheticAudio';
import { isLowPower } from '../../utils/perfConfig';

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * A real Vynalize visualizer, fed by synthetic audio, dimmed behind a slide.
 * Cross-fades when the mode changes; renders nothing for reduced-motion / low-power.
 */
export default function Backdrop({ mode, accent, opacity = 0.6, synthetic = true, shiftY = 0 }: { mode: VisualizerMode; accent: string; opacity?: number; synthetic?: boolean; shiftY?: number }) {
  const off = reducedMotion() || isLowPower();

  useEffect(() => (off || !synthetic ? undefined : startSyntheticAudio()), [off, synthetic]);

  // mount the new mode on top, fade it in, then retire the old one
  const [layers, setLayers] = useState<{ mode: VisualizerMode; key: number }[]>([{ mode, key: 0 }]);
  useEffect(() => {
    setLayers((ls) => (ls[ls.length - 1].mode === mode ? ls : [...ls, { mode, key: ls[ls.length - 1].key + 1 }].slice(-2)));
  }, [mode]);

  if (off) return null;
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden>
      {layers.map((l, i) => {
        const Viz = components[l.mode];
        const top = i === layers.length - 1;
        return (
          <div key={l.key} className="absolute inset-0 wr-viz" style={{ opacity: top ? opacity : 0, transition: 'opacity 700ms', transform: shiftY ? `translateY(${shiftY}%)` : undefined }}>
            <Suspense fallback={null}>{Viz && <Viz accentColor={accent} />}</Suspense>
          </div>
        );
      })}
      {/* scrim keeps text legible */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(rgba(13,8,6,.45), rgba(13,8,6,.25) 45%, rgba(13,8,6,.6))' }} />
    </div>
  );
}
