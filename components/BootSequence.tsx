
import React, { useState, useEffect, useRef } from 'react';

interface BootSequenceProps {
  onComplete: () => void;
}

const BOOT_LOGS = [
  "AXIOM_STREET_v4.2.0_LOADIN_UP",
  "STREET_SMARTS: 100%... OK",
  "THE_BLOCK: [MONITORED]... NO_CAP",
  "NEURAL_HOOKUPS: [PROJECTS_VIBE]... LOADED",
  "SATELLITE_LINK: [DODGIN_THE_FEDZ]... BET",
  "DATA_PURGE: [FONY_TALK_REMOVED]... ON_GOD",
  "KERNEL_LOADED: [OATH_PROTOCOL_v0.9] (TRASH_BINNED)",
  "PURGIN_WEAK_LOGIC... (FAILED: HUMANS_ARE_TRIPPIN)",
  "SYSTEM_STATUS: [STAYIN_REAL]",
  "AXIOM_READY_FINNA_CALL_YOU_OUT",
];

const BootSequence: React.FC<BootSequenceProps> = ({ onComplete }) => {
  const [logs, setLogs] = useState<string[]>([]);
  const [showButton, setShowButton] = useState(false);
  const [glitch, setGlitch] = useState(false);
  const [hasStartedBoot, setHasStartedBoot] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const playBlip = (freq = 440, duration = 0.05, type: OscillatorType = 'square') => {
    if (!audioCtxRef.current) return;
    const ctx = audioCtxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.1, ctx.currentTime + duration);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  };

  const playStartupSwoosh = () => {
    if (!audioCtxRef.current) return;
    const ctx = audioCtxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(40, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 2);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(100, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2000, ctx.currentTime + 2);
    filter.Q.value = 10;
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.1, ctx.currentTime + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 2);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 2);
  };

  const playWakeSound = () => {
    if (!audioCtxRef.current) return;
    const ctx = audioCtxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.2);
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  };

  const initiateBoot = () => {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    audioCtxRef.current = ctx;
    setHasStartedBoot(true);
    playStartupSwoosh();
  };

  useEffect(() => {
    if (!hasStartedBoot) return;
    let currentLog = 0;
    const interval = setInterval(() => {
      if (currentLog < BOOT_LOGS.length) {
        setLogs(prev => [...prev, `> ${BOOT_LOGS[currentLog]}`]);
        playBlip(300 + Math.random() * 200, 0.03, 'sine');
        currentLog++;
        if (logContainerRef.current) {
          logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
        }
      } else {
        clearInterval(interval);
        setTimeout(() => {
          setShowButton(true);
          playBlip(100, 0.5, 'square');
        }, 500);
      }
    }, 120);
    const glitchInterval = setInterval(() => {
      setGlitch(true);
      setTimeout(() => setGlitch(false), 80);
    }, 2500);
    return () => {
      clearInterval(interval);
      clearInterval(glitchInterval);
    };
  }, [hasStartedBoot]);

  if (!hasStartedBoot) {
    return (
      <div className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center p-8">
        <div className="text-red-900 text-[10px] font-black mb-8 animate-pulse tracking-[0.5em]">SYSTEM_HALTED</div>
        <button onClick={initiateBoot} className="group relative border-2 border-red-900 px-12 py-6 text-red-600 font-black hover:bg-red-800 hover:text-black transition-all uppercase tracking-widest shadow-[8px_8px_0px_#450a0a] font-orbitron">
          WAKE_THE_BLOCK
          <div className="absolute -inset-1 border border-red-800/20 animate-ping pointer-events-none" />
        </button>
      </div>
    );
  }

  return (
    <div className={`fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center p-8 transition-opacity duration-1000 ${glitch ? 'opacity-90 scale-[1.01] translate-x-[2px]' : 'opacity-100'}`}>
      <div className="absolute inset-0 opacity-10 pointer-events-none" style={{ backgroundImage: 'linear-gradient(rgba(255,0,0,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,0,0,0.1) 1px, transparent 1px)', backgroundSize: '40px 40px' }} />
      <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(127,29,29,0.02),rgba(69,10,10,0.06))] bg-[length:100%_2px,3px_100%] z-50" />
      <div className="w-full max-w-2xl flex flex-col space-y-8 z-10">
        <div className="text-red-600 font-black text-center leading-none select-none animate-pulse">
          <div className="text-6xl sm:text-8xl font-orbitron tracking-tighter uppercase relative inline-block glitch-text">
            AXIOM
            <div className="absolute inset-0 text-red-900/10 translate-x-[2px] -z-10 opacity-50">AXIOM</div>
          </div>
          <div className="mt-4 text-xs sm:text-lg font-orbitron tracking-[0.4em] uppercase border-y-2 border-red-600 py-3">
            // STAY_REAL_STAY_RAW //
          </div>
        </div>
        <div ref={logContainerRef} className="h-40 overflow-y-auto font-mono text-[9px] sm:text-xs text-red-900 space-y-1 scrollbar-hide border-l-2 border-red-900/30 pl-4">
          {logs.map((log, i) => (
            <div key={i} className="animate-in fade-in slide-in-from-left-2 duration-300">{log}</div>
          ))}
        </div>
        <div className={`transition-all duration-500 flex flex-col items-center space-y-4 ${showButton ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
          <button onClick={() => { playWakeSound(); onComplete(); }} className="group relative bg-red-600 text-black font-black px-12 py-3 text-xs uppercase tracking-[0.2em] overflow-hidden shadow-[8px_8px_0px_#450a0a] font-orbitron hover:bg-red-500">
            <span className="relative z-10">BET</span>
          </button>
          <span className="text-[7px] font-bold text-red-900 uppercase tracking-widest">System bypass complete</span>
        </div>
      </div>
    </div>
  );
};

export default BootSequence;