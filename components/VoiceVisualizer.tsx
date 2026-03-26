
import React, { useEffect, useRef } from 'react';

interface VoiceVisualizerProps {
  isActive: boolean;
  color?: string;
  analysers?: (AnalyserNode | null)[];
  stressLevel?: number;
  isRealMoment?: boolean;
}

const VoiceVisualizer: React.FC<VoiceVisualizerProps> = ({ 
  isActive, 
  color = '#ff0000', 
  analysers = [], 
  stressLevel = 0,
  isRealMoment = false 
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<number>();
  const frequencyDataRef = useRef<Uint8Array[]>([]);
  const barStatesRef = useRef<Float32Array | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      canvas.width = container.clientWidth;
      canvas.height = container.clientHeight;
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const barCount = 48;
    if (!barStatesRef.current) {
      barStatesRef.current = new Float32Array(barCount).fill(0);
    }

    frequencyDataRef.current = analysers
      .filter((a): a is AnalyserNode => a !== null)
      .map(a => new Uint8Array(a.frequencyBinCount));

    const animate = (time: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const width = canvas.width;
      const height = canvas.height;
      const centerY = height / 2;
      
      const barGap = 3;
      const totalGapWidth = (barCount - 1) * barGap;
      const barWidth = (width - totalGapWidth) / barCount;
      const minHeight = 2;

      const currentBarStates = barStatesRef.current!;
      let hasAudioSignal = false;
      const stressFactor = stressLevel / 100;
      
      const attackSpeed = 0.35 + (stressFactor * 0.2);
      const releaseSpeed = 0.12 + (stressFactor * 0.05);
      const targetHeights = new Float32Array(barCount).fill(minHeight);

      if (isActive && analysers.length > 0) {
        analysers.forEach((analyser, idx) => {
          if (!analyser) return;
          const data = frequencyDataRef.current[idx];
          if (!data) return;
          analyser.getByteFrequencyData(data);
          const binCount = data.length;
          const activeRange = Math.floor(binCount * 0.85);
          for (let i = 0; i < barCount; i++) {
            const startBin = Math.floor(Math.pow(i / barCount, 2) * activeRange);
            const endBin = Math.max(startBin + 1, Math.floor(Math.pow((i + 1) / barCount, 2) * activeRange));
            let sum = 0;
            for (let bin = startBin; bin < endBin; bin++) sum += data[bin];
            const average = sum / (endBin - startBin);
            const normalized = Math.max(0, average - 4) / 255;
            if (normalized > 0.005) hasAudioSignal = true;
            let barHeight = Math.pow(normalized, 0.5) * height * 0.95;
            if (stressLevel > 70 && Math.random() > 0.98) barHeight *= 1.4;
            targetHeights[i] = Math.max(targetHeights[i], barHeight);
          }
        });
      }

      for (let i = 0; i < barCount; i++) {
        let finalTarget = targetHeights[i];
        if (isActive && !hasAudioSignal) {
          finalTarget = minHeight + Math.sin(time * 0.002 + i * 0.2) * (2 + stressFactor * 5);
        } else if (!isActive) {
          finalTarget = minHeight + Math.sin(time * 0.0005 + i * 0.15) * 0.5;
        }

        const currentH = currentBarStates[i];
        const smoothing = finalTarget > currentH ? attackSpeed : releaseSpeed;
        currentBarStates[i] += (finalTarget - currentH) * smoothing;

        const x = i * (barWidth + barGap);
        const h = Math.max(minHeight, currentBarStates[i]);
        const y = centerY - h / 2;

        ctx.fillStyle = isRealMoment ? '#ff4d4d' : color;
        ctx.fillRect(x, y, barWidth, h);

        // Digital debris (strictly red)
        if (h > height * 0.4 && Math.random() > 0.96) {
          ctx.fillStyle = '#450a0a';
          ctx.fillRect(x - 2, y + Math.random() * h, barWidth + 4, 1);
        }
      }

      requestRef.current = requestAnimationFrame(animate);
    };

    requestRef.current = requestAnimationFrame(animate);
    return () => {
      window.removeEventListener('resize', resizeCanvas);
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isActive, color, analysers, stressLevel, isRealMoment]);

  return (
    <div ref={containerRef} className={`w-full h-full overflow-hidden relative border-y border-red-950/20 bg-black`}>
      <div className="absolute inset-0 opacity-[0.02] pointer-events-none bg-[radial-gradient(circle,rgba(255,0,0,0.5)_1px,transparent_1px)] bg-[length:15px_15px]" />
      <canvas ref={canvasRef} className="w-full h-full block" style={{ opacity: isActive ? 1 : 0.3, filter: isActive ? `drop-shadow(0 0 ${4 + (stressLevel/20)}px rgba(255, 0, 0, 0.4))` : 'none', transition: 'opacity 0.5s ease' }} />
    </div>
  );
};

export default VoiceVisualizer;