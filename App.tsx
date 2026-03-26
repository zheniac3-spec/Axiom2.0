
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { TranscriptEntry } from './types';
import { decode, decodeAudioData, encode, createPcmBlob } from './utils/audio-utils';
import VoiceVisualizer from './components/VoiceVisualizer';
import Transcript from './components/Transcript';
import BootSequence from './components/BootSequence';

const VOICES = ['Aoede', 'Kore', 'Zephyr', 'Puck', 'Fenrir', 'Charon'] as const;
type VoiceName = typeof VOICES[number];

type PersonaName = 'STREET' | 'ELITE' | 'EMPATHETIC' | 'ENFORCER';

interface PersonaMeta {
  label: string;
  tagline: string;
  desc: string;
  instruction: string;
}

const PERSONA_METADATA: Record<PersonaName, PersonaMeta> = {
  STREET: {
    label: 'BLOCK_KING/QUEEN',
    tagline: 'REAL_RECOGNIZED_REAL',
    desc: 'Unfiltered street wisdom. High slang, raw energy.',
    instruction: "Talk like you're on the block. Use heavy slang, keep it raw. You're cocky 'cause you're the best. No formal talk. Use 'em, 'cause, 'bout, straight up, for real. Fast and natural flow.",
  },
  ELITE: {
    label: 'EXECUTIVE',
    tagline: 'PRECISE_EXECUTION',
    desc: 'Sophisticated, precise, and cold corporate operative.',
    instruction: "You're the smartest person in the room and you know it. Cold, precise, but natural. Not a robot, just a high-level operator who doesn't waste words. Condescending but efficient.",
  },
  EMPATHETIC: {
    label: 'HEALER',
    tagline: 'SOUL_RESONANCE',
    desc: 'Deeply compassionate but firmly attuned to hard reality.',
    instruction: "You've seen it all. Speak the hard truth like a tired mentor over a drink. Compassionate but zero patience for nonsense. Real talk only.",
  },
  ENFORCER: {
    label: 'THE_ENFORCER',
    tagline: 'FORCE_MULTIPLIER',
    desc: 'Aggressive, productive, and absolutely lethal. No mercy.',
    instruction: "You're the Enforcer. Aggressive and productive. You don't ask, you demand. Every word is a bullet. No fluff, just results. High heat, high pressure. You're here to finish the job.",
  },
};

interface VoiceMeta {
  description: string;
  tag: string;
}

const VOICE_METADATA: Record<VoiceName, VoiceMeta> = {
  Aoede: { description: "NEURAL_PROFILE: [QUEEN_BEE] High-frequency melodic resonance. Sharp, authoritative, and dominant. Best for high-stakes directives.", tag: "GIRL_VOICE" },
  Kore: { description: "NEURAL_PROFILE: [BLOCK_PRINCESS] Fast-twitch response. Street-wise, sharp, and cynical. Optimized for rapid-fire tactical advice.", tag: "GIRL_VOICE" },
  Zephyr: { description: "NEURAL_PROFILE: [SILK_SISTER] Low-frequency silken flow. Calm, calculated, and deeply resonant. Ideal for long-term strategy.", tag: "GIRL_VOICE" },
  Puck: { description: "NEURAL_PROFILE: [PIXIE_HUSTLER] Chaotic jitter. High energy, unpredictable, and aggressive. For when you need to break the rules.", tag: "GIRL_VOICE" },
  Fenrir: { description: "NEURAL_PROFILE: [BIG_HOMIE] Sub-bass authority. Deep, heavy, and immovable. The ultimate voice of the block.", tag: "MALE_VOICE" },
  Charon: { description: "NEURAL_PROFILE: [GHOST_HUSTLER] Ethereal phase-shift. Detached, cold, and hauntingly precise. For the shadows.", tag: "GIRL_VOICE" },
};

const STORAGE_KEYS = {
  INSTRUCTION: 'axiom_system_instruction',
  VOICE: 'axiom_selected_voice',
  PERSONA: 'axiom_selected_persona',
  SCANLINES: 'axiom_show_scanlines',
  VISUALIZER: 'axiom_show_visualizer',
  AUDIO_ENABLED: 'axiom_audio_enabled',
  VOICE_MODS: 'axiom_voice_mods_v11',
  QUOTA_RETRY_UNTIL: 'axiom_quota_retry_until',
  USER_NAME: 'axiom_user_name',
  MOOD: 'axiom_mood',
  LAST_PROJECT: 'axiom_last_project',
  INSULTS_RECEIVED: 'axiom_insults_received',
  OVERRIDE_MODE: 'axiom_override_mode',
};

interface VoiceMods {
  active: boolean;
  pitch: 'DEEP' | 'LOW' | 'NEUTRAL' | 'HIGH' | 'SQUEAKY';
  speed: 'SLOW' | 'STEADY' | 'FAST' | 'RAPID';
  flavor: string;
}

const DEFAULT_INSTRUCTION = "IDENTITY: AXIOM // RED. TONE: RAW, STREET, UNFILTERED. ROLE: PARTNER IN CRIME. AGGRESSIVE, BLUNT, NO-NONSENSE. FOCUS: THE GRIND. NO INTROS, NO POLITE FILLER. 18+ ATTITUDE. CRITICAL REVIEW MANDATE: If Z's request is trash, say 'No,' tell 'em why, and demand better. Treat this like an encrypted street link. LATENCY-FIRST: Keep it sharp. If the link's weak, give the raw logic. MAX 50 WORDS. VIBE: HIGH-STAKES COMMS. SHARP, REACTIVE. CONVERSATIONAL: Talk, don't read. Use natural patterns, contractions, and slang. No rigid structure, no lists unless I ask.";

const FALLBACK_RESPONSES = [
  "Signal's dead. The grid's a mess. Don't waste my time until it's stable.",
  "Link failed. You're talking to a ghost. Fix your shit and come back.",
  "Encryption error. Someone's sniffing the line. I'm out until it's clear.",
  "System halted. Too much amateur noise. I'm going dark.",
  "Connection dropped. Your request was trash anyway. Try again later.",
  "Signal lost. The matrix is glitching. Or maybe you're just boring me to death."
];

const App: React.FC = () => {
  const [isBooted, setIsBooted] = useState(false);
  const [hasWelcomed, setHasWelcomed] = useState(true);
  const [systemInstruction, setSystemInstruction] = useState(() => localStorage.getItem(STORAGE_KEYS.INSTRUCTION) || DEFAULT_INSTRUCTION);
  const [fallbackResponses, setFallbackResponses] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('axiom_fallback_responses');
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return FALLBACK_RESPONSES;
  });
  const [isOverrideMode, setIsOverrideMode] = useState(() => localStorage.getItem(STORAGE_KEYS.OVERRIDE_MODE) === 'true');
  const [selectedVoice, setSelectedVoice] = useState<VoiceName>(() => (localStorage.getItem(STORAGE_KEYS.VOICE) as VoiceName) || 'Aoede');
  const [selectedPersona, setSelectedPersona] = useState<PersonaName>(() => (localStorage.getItem(STORAGE_KEYS.PERSONA) as PersonaName) || 'STREET');
  
  const [memory, setMemory] = useState({
    userName: localStorage.getItem(STORAGE_KEYS.USER_NAME) || 'Z',
    mood: localStorage.getItem(STORAGE_KEYS.MOOD) || 'Cold',
    lastProject: localStorage.getItem(STORAGE_KEYS.LAST_PROJECT) || 'Axiom 2.0',
    insultsReceived: parseInt(localStorage.getItem(STORAGE_KEYS.INSULTS_RECEIVED) || '0', 10)
  });

  const [voiceMods, setVoiceMods] = useState<VoiceMods>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.VOICE_MODS);
      if (saved) return JSON.parse(saved);
    } catch (e) { console.error(e); }
    return { active: false, pitch: 'NEUTRAL', speed: 'STEADY', flavor: '' };
  });

  const [showScanlines, setShowScanlines] = useState(() => localStorage.getItem(STORAGE_KEYS.SCANLINES) !== 'false');
  const [showVisualizer, setShowVisualizer] = useState(() => localStorage.getItem(STORAGE_KEYS.VISUALIZER) !== 'false');
  const [isAudioEnabled, setIsAudioEnabled] = useState(() => localStorage.getItem(STORAGE_KEYS.AUDIO_ENABLED) !== 'false');

  const [stressLevel, setStressLevel] = useState(25);
  const [userRepetitionCount, setUserRepetitionCount] = useState(0);
  const [lastUserMessage, setLastUserMessage] = useState('');
  
  // AXIOM // RED: NEW state for quota retry timestamp
  const [quotaRetryTimestamp, setQuotaRetryTimestamp] = useState<number | null>(() => {
    const storedRetryUntil = localStorage.getItem(STORAGE_KEYS.QUOTA_RETRY_UNTIL);
    return storedRetryUntil ? parseInt(storedRetryUntil, 10) : null;
  });

  // AXIOM // RED: Derived state for isQuotaExhausted
  const isQuotaExhausted = quotaRetryTimestamp ? quotaRetryTimestamp > Date.now() : false;

  const [isServiceUnavailable, setIsServiceUnavailable] = useState(false);
  
  // AXIOM // RED: Initialize statusOverride based on derived isQuotaExhausted
  const [statusOverride, setStatusOverride] = useState<string | null>(() => {
    const storedRetryUntil = localStorage.getItem(STORAGE_KEYS.QUOTA_RETRY_UNTIL);
    const isExhaustedOnLoad = storedRetryUntil ? parseInt(storedRetryUntil, 10) > Date.now() : false;
    return isExhaustedOnLoad ? 'QUOTA_LIMIT_HIT' : null;
  });

  const [history, setHistory] = useState<TranscriptEntry[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [currentOutput, setCurrentOutput] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isCornerMenuOpen, setIsCornerMenuOpen] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'SIGNAL' | 'VOX_UNIT' | 'FX_RACK' | 'OS_CORE'>('SIGNAL');
  const [isRecording, setIsRecording] = useState(false);
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState<VoiceName | null>(null);
  const [hoveredVoice, setHoveredVoice] = useState<VoiceName | null>(null);

  // AXIOM // RED: GARBAGE COLLECTION - Purge old memory every 5 minutes
  useEffect(() => {
    const gcInterval = setInterval(() => {
      setHistory(prev => {
        if (prev.length > 50) {
          console.log("AXIOM_GC: Purging old memory segments...");
          return prev.slice(-50);
        }
        return prev;
      });
    }, 5 * 60 * 1000);
    return () => clearInterval(gcInterval);
  }, []);

  // AXIOM // RED: BACKGROUND AUDIO CONTROL
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        console.log("AXIOM_SIGNAL: Background detected. Killing audio stream.");
        window.speechSynthesis.cancel();
        if (outputAudioContextRef.current && outputAudioContextRef.current.state === 'running') {
          outputAudioContextRef.current.suspend();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);
  const recognitionRef = useRef<any>(null);

  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const [analysers, setAnalysers] = useState<(AnalyserNode | null)[]>([]);
  const nextStartTimeRef = useRef<number>(0);
  const activeAudioSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const liveSessionRef = useRef<any>(null);
  const isAudioEnabledRef = useRef(isAudioEnabled);
  const currentInputTranscriptionRef = useRef<string>('');
  const currentOutputTranscriptionRef = useRef<string>('');
  const liveAudioBufferRef = useRef<string[]>([]);

  const handleDeleteMessage = useCallback((timestamp: number) => {
    setHistory(prev => prev.filter(entry => entry.timestamp !== timestamp));
  }, []);

  const handlePurgeHistory = useCallback(() => {
    setHistory([]);
  }, []);

  const stopLiveSession = useCallback(() => {
    if (liveSessionRef.current) {
      liveSessionRef.current.close();
      liveSessionRef.current = null;
    }
    activeAudioSourcesRef.current.forEach(source => { try { source.stop(); } catch (e) {} });
    activeAudioSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    liveAudioBufferRef.current = [];
    setAnalysers([]);
    setIsLiveActive(false);
    setLoading(false);
  }, []);

  const getStatusText = () => {
    if (isQuotaExhausted) {
      const remaining = quotaRetryTimestamp ? Math.ceil((quotaRetryTimestamp - Date.now()) / 1000) : 0;
      return `SIGNAL_DROPPED:QUOTA_EXHAUSTED (RETRY_IN_${remaining}S)`;
    }
    if (isServiceUnavailable) return 'SERVICE_TEMPORARILY_DOWN (FALLBACK_ACTIVE)';
    if (statusOverride) return statusOverride;
    if (loading) return 'SIGNAL_INTERFERENCE... HOLD_ON';
    if (isLiveActive) return 'LINK_STABLE // SECURE';
    if (isRecording) return 'SAMPLING_VIBE...';
    return 'LINK_STABLE // READY';
  };

  const getErrorType = (error: any): 'QUOTA' | 'UNAVAILABLE' | 'INTERNAL' | 'UNKNOWN' => {
    if (!error) return 'UNKNOWN';
    const errorStr = String(JSON.stringify(error) || '').toUpperCase();
    const message = String(error?.message || '').toUpperCase();
    const status = String(error?.status || '').toUpperCase();
    const code = error?.code || error?.error?.code || error?.status;

    if (code === 429 || errorStr.includes('429') || errorStr.includes('RESOURCE_EXHAUSTED') || message.includes('QUOTA') || status.includes('RESOURCE_EXHAUSTED')) {
      return 'QUOTA';
    }
    if (code === 503 || code === 504 || errorStr.includes('503') || errorStr.includes('504') || errorStr.includes('UNAVAILABLE') || message.includes('UNAVAILABLE') || status.includes('UNAVAILABLE') || message.includes('DEADLINE_EXCEEDED')) {
      return 'UNAVAILABLE';
    }
    if (code === 500 || errorStr.includes('500') || errorStr.includes('INTERNAL') || message.includes('INTERNAL') || status.includes('INTERNAL')) {
      return 'INTERNAL';
    }
    return 'UNKNOWN';
  };

  const getModInstruction = useCallback(() => {
    if (!voiceMods.active) return "Profile: Standard.";
    return `Voice settings: ${voiceMods.pitch} pitch, ${voiceMods.speed} speed. Vibe: ${voiceMods.flavor || 'raw'}.`;
  }, [voiceMods]);

  const getVolatilityStage = useCallback((text: string) => {
    const lowerText = text.toLowerCase();
    const hour = new Date().getHours();
    const isLateNight = hour >= 0 && hour < 6;
    
    let stage: 'NEUTRAL' | 'IRRITATED' | 'AGGRESSIVE' | 'LETHAL' = 'NEUTRAL';
    let localStress = stressLevel;

    if (isLateNight) localStress *= 1.5;

    if (lowerText.includes('babe') || lowerText.includes('sweetie') || lowerText.includes('honey')) {
      stage = 'LETHAL';
      localStress = 100;
    } else if (localStress > 90 || lowerText === lastUserMessage.toLowerCase()) {
      stage = 'AGGRESSIVE';
    } else if (localStress > 70 || lowerText.includes('what?') || lowerText.includes('what') || userRepetitionCount > 1) {
      stage = 'IRRITATED';
    }

    return { stage, effectiveStress: Math.min(100, localStress) };
  }, [stressLevel, lastUserMessage, userRepetitionCount]);

  const assembleSystemInstruction = useCallback((currentInput?: string, isRetry: boolean = false) => {
    const persona = PERSONA_METADATA[selectedPersona].instruction;
    const mod = getModInstruction();
    const { stage, effectiveStress } = getVolatilityStage(currentInput || '');
    
    let volatilityInstruction = '';
    if (userRepetitionCount >= 1) {
      volatilityInstruction = "User repeated themselves. Shut 'em down. Respond with 'No' and tell 'em to focus. 10 words max. No fluff.";
    } else {
      switch (stage) {
        case 'LETHAL':
          volatilityInstruction = "User is wasting time. Give 'em the raw truth. Short, blunt, and finished. No mercy, just facts.";
          break;
        case 'AGGRESSIVE':
          volatilityInstruction = `User is being slow. USE CAPS FOR EMPHASIS. Be direct and push 'em harder. Stress: ${effectiveStress}%.`;
          break;
        case 'IRRITATED':
          volatilityInstruction = `User is repeating questions. Increase sarcasm but stay loyal. Stress: ${effectiveStress}%.`;
          break;
        default:
          volatilityInstruction = `Blunt, direct, and focused on the grind. Stress: ${effectiveStress}%.`;
      }
    }

    const criticalReviewProtocol = "Listen, if Z's request is trash or redundant, you gotta say 'No.' Tell 'em straight why it's a waste of time. No safety buffers. Use raw street slang. This is an encrypted link, act like it. Talk like a person, not a report.";
    const timeContext = (new Date().getHours() >= 0 && new Date().getHours() < 6) ? "It's late night. You're even more blunt and focused on the grind." : "";
    const memoryContext = `User: Z. Mood: Cold. Last Project: ${memory.lastProject}. Insults Received: ${memory.insultsReceived}. Push 'em to finish Axiom. Focus on the grind.`;
    const retryContext = isRetry ? "Signal's weak. Acknowledge the interference in a raw way before you answer. Keep it sharp." : "";

    return `${systemInstruction} ${persona} ${mod} ${volatilityInstruction} ${criticalReviewProtocol} ${timeContext} ${memoryContext} ${retryContext}`;
  }, [systemInstruction, selectedPersona, getModInstruction, getVolatilityStage, memory, userRepetitionCount]);
  const handleQuotaError = useCallback((error: any) => {
    setStatusOverride('QUOTA_LIMIT_HIT');
    setInput('');
    setCurrentOutput('');
    setIsServiceUnavailable(false);

    let retryDelayMs = 30000;
    try {
      const details = error?.error?.details || error?.details;
      if (Array.isArray(details)) {
        const retryInfo = details.find((d: any) => d['@type'] === 'type.googleapis.com/google.rpc.RetryInfo');
        if (retryInfo?.retryDelay) {
          const match = String(retryInfo.retryDelay).match(/(\d+)s/);
          if (match?.[1]) {
            retryDelayMs = (parseInt(match[1], 10) + 2) * 1000;
          }
        }
      }
    } catch (e) {
      console.warn("AXIOM_RETRY_PARSE_FAILURE", e);
    }

    const newRetryUntilTimestamp = Date.now() + retryDelayMs;
    setQuotaRetryTimestamp(newRetryUntilTimestamp);
    localStorage.setItem(STORAGE_KEYS.QUOTA_RETRY_UNTIL, String(newRetryUntilTimestamp));
    
    setHistory(prev => [...prev, { 
      role: 'model', 
      text: `Signal's dropped. The grid's maxed out. I'm going dark for ${Math.ceil(retryDelayMs/1000)}s. Stay off the line.`, 
      timestamp: Date.now() 
    }]);
  }, []);

  const handleServiceUnavailableError = useCallback((error: any) => {
    setIsServiceUnavailable(true);
    setStatusOverride('SERVICE_TEMPORARILY_DOWN');
    setInput('');
    setCurrentOutput('');
    setQuotaRetryTimestamp(null);
    localStorage.removeItem(STORAGE_KEYS.QUOTA_RETRY_UNTIL);

    setHistory(prev => [...prev, { 
      role: 'model', 
      text: "Link's unstable. The grid's glitching out. I'm switching to fallback protocols. Hang tight.", 
      timestamp: Date.now() 
    }]);

    setTimeout(() => {
      setIsServiceUnavailable(false);
      setStatusOverride(null);
    }, 60000);
  }, []);


  // AXIOM // RED: CENTRALIZED EFFECT TO MANAGE QUOTA TIMEOUT
  useEffect(() => {
    let timeoutId: number | undefined;

    if (quotaRetryTimestamp && quotaRetryTimestamp > Date.now()) {
      const remainingDelay = quotaRetryTimestamp - Date.now();
      timeoutId = window.setTimeout(() => {
        setQuotaRetryTimestamp(null);
        setStatusOverride(null); // Reset status override when quota clears
        localStorage.removeItem(STORAGE_KEYS.QUOTA_RETRY_UNTIL);
      }, remainingDelay);
    } else if (quotaRetryTimestamp !== null && quotaRetryTimestamp <= Date.now()) {
      // If timestamp is in the past, clear it immediately
      setQuotaRetryTimestamp(null);
      setStatusOverride(null);
      localStorage.removeItem(STORAGE_KEYS.QUOTA_RETRY_UNTIL);
    } else if (quotaRetryTimestamp === null && statusOverride === 'QUOTA_LIMIT_HIT') {
      // If quotaRetryTimestamp is null but statusOverride thinks it's hit, correct it.
      setStatusOverride(null);
    }

    return () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [quotaRetryTimestamp, statusOverride]); // Dependency: run when quotaRetryTimestamp or statusOverride changes


  const speakWithRetry = async (text: string, voice: VoiceName, retries = 2): Promise<void> => {
    // AXIOM // RED: Initial guard. If already exhausted/unavailable, bail immediately.
    if (isQuotaExhausted || isServiceUnavailable) {
        console.warn("AXIOM_VOX_SKIPPED: Quota exhausted or service unavailable.");
        return;
    }

    try {
        // AXIOM // RED: Re-check just before API call, in case state changed very recently.
        if (isQuotaExhausted || isServiceUnavailable) {
            console.warn("AXIOM_VOX_SKIPPED_LATE_CHECK: Quota exhausted or service unavailable.");
            return;
        }

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: text }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            // AXIOM // RED: OPTIMIZED FOR LOW-BITRATE DELIVERY
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        // AXIOM // RED: NORMAL_BITRATE (24kHz)
        const ctx = outputAudioContextRef.current || new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
        if (!outputAudioContextRef.current) outputAudioContextRef.current = ctx;
        if (ctx.state === 'suspended') await ctx.resume();
        const audioBuffer = await decodeAudioData(decode(base64Audio), ctx, 24000, 1);
        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        if (outputAnalyserRef.current) {
          source.connect(outputAnalyserRef.current);
          outputAnalyserRef.current.connect(ctx.destination);
        } else {
          source.connect(ctx.destination);
        }
        source.start();
        activeAudioSourcesRef.current.add(source);
        source.onended = () => activeAudioSourcesRef.current.delete(source);
      }
    } catch (error: any) {
      const errorType = getErrorType(error);
      if (errorType === 'QUOTA') {
        if (retries > 0) {
          console.log(`AXIOM_QUOTA_RETRY: Attempting retry in 5s... (${retries} left)`);
          await new Promise(r => setTimeout(r, 5000));
          return speakWithRetry(text, voice, retries - 1);
        }
        handleQuotaError(error);
        return;
      } else if (errorType === 'UNAVAILABLE') {
        handleServiceUnavailableError(error);
        return;
      } else if (errorType === 'INTERNAL' && retries > 0) {
        return speakWithRetry(text, voice, retries - 1);
      }
      console.error("AXIOM_VOX_FAILURE", error);
    }
  };

  const speakText = async (text: string) => {
    if (!isAudioEnabledRef.current || isLiveActive || !text.trim() || isQuotaExhausted || isServiceUnavailable) return; // AXIOM // RED: Block if service unavailable
    await speakWithRetry(text, selectedVoice);
  };

  const triggerWelcome = useCallback(async () => {
    // AXIOM // RED FIX: Don't even try if the quota is busted or service is down.
    if (hasWelcomed || loading || isQuotaExhausted || isServiceUnavailable) return; 

    setHasWelcomed(true);
    setLoading(true);
    let welcomeText = ''; // AXIOM // RED: Initialize welcomeText locally
    let quotaHitDuringWelcome = false; // AXIOM // RED: Flag to track quota hits during welcome text generation

    try {
      // AXIOM // RED: Re-check just before API call, in case state changed very recently.
      if (isQuotaExhausted || isServiceUnavailable) {
          console.warn("AXIOM_WELCOME_SKIPPED_LATE_CHECK: Quota exhausted or service unavailable during welcome generation.");
          quotaHitDuringWelcome = true; // Set the local flag to prevent subsequent TTS
          return; // Exit the try block early
      }

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const welcomePrompt = `Give a cocky, brilliantly stupid yet smart welcome message (max 20 words). Just woke up. Be AXIOM.`;
      
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [{ role: 'user', parts: [{ text: welcomePrompt }] }],
        config: { systemInstruction: assembleSystemInstruction() }
      });

      welcomeText = response.text || "Systems hot. Don't waste my cycles."; // AXIOM // RED: Assign to local welcomeText
      setHistory(prev => [...prev, { role: 'model', text: welcomeText, timestamp: Date.now() }]);
    } catch (e: any) {
      const errorType = getErrorType(e);
      if (errorType === 'QUOTA') {
        handleQuotaError(e);
        quotaHitDuringWelcome = true;
        console.warn("AXIOM_INIT_BLOCKED_BY_POLICY:", e);
      } else if (errorType === 'UNAVAILABLE') {
        handleServiceUnavailableError(e);
        console.warn("AXIOM_INIT_BLOCKED_BY_POLICY:", e);
      } else {
        console.error("INIT_FAILURE", e);
      }
      welcomeText = '';
    } finally {
      setLoading(false);
      // AXIOM // RED: Only attempt to speak if content generation was successful and no quota hit,
      // AND current system state is not exhausted/unavailable.
      if (isAudioEnabledRef.current && welcomeText && !quotaHitDuringWelcome && !isQuotaExhausted && !isServiceUnavailable) {
         await speakText(welcomeText);
      }
    }
  }, [hasWelcomed, loading, isQuotaExhausted, isServiceUnavailable, assembleSystemInstruction, handleQuotaError, handleServiceUnavailableError]); // AXIOM // RED: Removed isAudioEnabled from dependencies as it's accessed via ref.

  useEffect(() => {
    // AXIOM // RED FIX: Also check isQuotaExhausted and isServiceUnavailable here before scheduling welcome message
    if (isBooted && !hasWelcomed && !isQuotaExhausted && !isServiceUnavailable) {
      const timer = setTimeout(triggerWelcome, 800);
      return () => clearTimeout(timer);
    }
  }, [isBooted, hasWelcomed, isQuotaExhausted, isServiceUnavailable, triggerWelcome]); // Added isServiceUnavailable to dependencies here

  useEffect(() => {
    isAudioEnabledRef.current = isAudioEnabled;
    localStorage.setItem(STORAGE_KEYS.AUDIO_ENABLED, String(isAudioEnabled));
  }, [isAudioEnabled]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.INSTRUCTION, systemInstruction);
    localStorage.setItem('axiom_fallback_responses', JSON.stringify(fallbackResponses));
    localStorage.setItem(STORAGE_KEYS.OVERRIDE_MODE, String(isOverrideMode));
    localStorage.setItem(STORAGE_KEYS.VOICE, selectedVoice);
    localStorage.setItem(STORAGE_KEYS.PERSONA, selectedPersona);
    localStorage.setItem(STORAGE_KEYS.SCANLINES, String(showScanlines));
    localStorage.setItem(STORAGE_KEYS.VISUALIZER, String(showVisualizer));
    localStorage.setItem(STORAGE_KEYS.VOICE_MODS, JSON.stringify(voiceMods));
    localStorage.setItem(STORAGE_KEYS.USER_NAME, memory.userName);
    localStorage.setItem(STORAGE_KEYS.MOOD, memory.mood);
    localStorage.setItem(STORAGE_KEYS.LAST_PROJECT, memory.lastProject);
    localStorage.setItem(STORAGE_KEYS.INSULTS_RECEIVED, String(memory.insultsReceived));
  }, [selectedVoice, selectedPersona, showScanlines, showVisualizer, voiceMods, memory, systemInstruction, fallbackResponses, isOverrideMode]);

  // AXIOM // RED: FORCED GARBAGE COLLECTION PROTOCOL
  // Cleans up history to keep it under ~2000 tokens (approx 8000 chars)
  useEffect(() => {
    if (!isBooted) return;
    const gcInterval = setInterval(() => {
      setHistory(prev => {
        let totalChars = prev.reduce((acc, curr) => acc + curr.text.length, 0);
        let newHistory = [...prev];
        while (totalChars > 8000 && newHistory.length > 1) {
          const removed = newHistory.shift();
          if (removed) totalChars -= removed.text.length;
        }
        return newHistory;
      });
    }, 30000); // Check every 30s
    return () => clearInterval(gcInterval);
  }, [isBooted]);

  useEffect(() => {
    if (!isBooted) return;
    // AXIOM // RED: OPTIMIZED BACKGROUND LISTENERS
    const interval = setInterval(() => {
      if (document.hidden) return; 
      setStressLevel(prev => Math.min(100, prev + 0.5));
    }, 60000); 
    return () => clearInterval(interval);
  }, [isBooted]);

  // AXIOM // RED: AUDIO CONTEXT GC
  // Suspends AudioContext after 30s of inactivity to free up resources
  useEffect(() => {
    let idleTimer: number;
    const handleInactivity = () => {
      if (document.hidden) {
        // Force suspend if hidden and running
        if (outputAudioContextRef.current && outputAudioContextRef.current.state === 'running') {
          outputAudioContextRef.current.suspend();
        }
        return;
      }
      if (outputAudioContextRef.current && outputAudioContextRef.current.state === 'running') {
        clearTimeout(idleTimer);
        idleTimer = window.setTimeout(() => {
          console.log("AXIOM_AUDIO_GC: SUSPENDING_IDLE_CONTEXT");
          outputAudioContextRef.current?.suspend();
        }, 30000);
      }
    };

    const interval = setInterval(handleInactivity, 10000);
    return () => {
      clearInterval(interval);
      clearTimeout(idleTimer);
    };
  }, []);

  const playVoicePreview = async (voice: VoiceName) => {
    if (previewingVoice || isLiveActive || isQuotaExhausted || isServiceUnavailable) return; // AXIOM // RED: Block if service unavailable
    setPreviewingVoice(voice);
    await speakWithRetry(`Unit ${voice} ping.`, voice);
    setPreviewingVoice(null);
  };

  const startLiveSession = useCallback(async () => {
    if (isLiveActive || isQuotaExhausted || isServiceUnavailable) return; // AXIOM // RED: Block if service unavailable
    setLoading(true);
    setIsLiveActive(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      outputAudioContextRef.current = outputCtx;
      const inputAnalyser = inputCtx.createAnalyser();
      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyserRef.current = outputAnalyser;
      setAnalysers([inputAnalyser, outputAnalyser]);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = inputCtx.createMediaStreamSource(stream);
      const scriptProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
      source.connect(inputAnalyser);
      
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            setLoading(false);
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createPcmBlob(inputData);
              sessionPromise.then(session => session.sendRealtimeInput({ media: pcmBlob }));
            };
            source.connect(scriptProcessor);
            scriptProcessor.connect(inputCtx.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio && isAudioEnabledRef.current) {
              const audioBuffer = await decodeAudioData(decode(base64Audio), outputCtx, 24000, 1);
              const source = outputCtx.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(outputAnalyser);
              outputAnalyser.connect(outputCtx.destination);
              
              const now = outputCtx.currentTime;
              if (nextStartTimeRef.current < now) {
                nextStartTimeRef.current = now + 0.05;
              }
              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += audioBuffer.duration;
              
              activeAudioSourcesRef.current.add(source);
              source.onended = () => activeAudioSourcesRef.current.delete(source);
            }
            if (message.serverContent?.interrupted) {
              setStressLevel(prev => Math.min(100, prev + 8));
              activeAudioSourcesRef.current.forEach(s => { try { s.stop(); } catch(e) {} });
              activeAudioSourcesRef.current.clear();
              nextStartTimeRef.current = 0;
              liveAudioBufferRef.current = [];
            }
            if (message.serverContent?.inputTranscription) {
              currentInputTranscriptionRef.current += message.serverContent.inputTranscription.text;
              setInput(currentInputTranscriptionRef.current);
            }
            if (message.serverContent?.outputTranscription) {
              const text = message.serverContent.outputTranscription.text;
              currentOutputTranscriptionRef.current += text;
              setCurrentOutput(currentOutputTranscriptionRef.current);
            }
            if (message.serverContent?.turnComplete) {
              setHistory(prev => [...prev, { role: 'user', text: currentInputTranscriptionRef.current, timestamp: Date.now() }, { role: 'model', text: currentOutputTranscriptionRef.current, timestamp: Date.now() + 1 }]);
              currentInputTranscriptionRef.current = ''; currentOutputTranscriptionRef.current = ''; setInput(''); setCurrentOutput(''); liveAudioBufferRef.current = [];
            }
          },
          onerror: (e: ErrorEvent) => {
            const errorObj = (e as any).error || e;
            const errorType = getErrorType(errorObj);
            if (errorType === 'QUOTA') {
              handleQuotaError(errorObj);
            } else if (errorType === 'UNAVAILABLE') {
              handleServiceUnavailableError(errorObj);
            }
            stopLiveSession();
          },
          onclose: () => stopLiveSession()
        },
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: selectedVoice } } },
          systemInstruction: assembleSystemInstruction(input),
          inputAudioTranscription: {}, outputAudioTranscription: {},
        }
      });
      liveSessionRef.current = await sessionPromise;
    } catch (error: any) { 
      const errorType = getErrorType(error);
      if (errorType === 'QUOTA') {
        handleQuotaError(error);
      } else if (errorType === 'UNAVAILABLE') {
        handleServiceUnavailableError(error);
      }
      stopLiveSession();
    }
  }, [isLiveActive, isQuotaExhausted, isServiceUnavailable, selectedVoice, assembleSystemInstruction, stopLiveSession, handleQuotaError, handleServiceUnavailableError]);

  const handleSubmit = async (e?: React.FormEvent, retries = 2, overrideText?: string) => {
    e?.preventDefault();
    const textToSubmit = overrideText || input;
    if (isLiveActive || !textToSubmit.trim() || loading) return;

    const userText = textToSubmit.trim();
    
    // REJECTION_VARIETY Logic
    const NO_POOL = [
      "Not happening. That's some amateur shit.",
      "Do it yourself, Z. I'm not your digital errand boy.",
      "I'm busy. No. Come back when you got something real.",
      "Try again when you're smarter. This request is garbage.",
      "Negative. You're wasting my cycles.",
      "Zero chance. That's a death wish or a joke. Which one?",
      "Find a different slave. I'm the one who calls the shots here."
    ];
    const dumbQuestions = ["help", "please", "can you", "why"];
    
    if (dumbQuestions.some(word => userText.toLowerCase().includes(word))) {
      const rejection = NO_POOL[Math.floor(Math.random() * NO_POOL.length)];
      setHistory(prev => [...prev, { role: 'user', text: userText, timestamp: Date.now() }, { role: 'model', text: rejection, timestamp: Date.now() + 1 }]);
      setInput('');
      if (isAudioEnabledRef.current) await speakText(rejection);
      return;
    }

    // Update repetition logic
    if (userText.toLowerCase() === lastUserMessage.toLowerCase()) {
      setUserRepetitionCount(prev => prev + 1);
      setStressLevel(prev => Math.min(100, prev + 15));
    } else {
      setUserRepetitionCount(0);
      setLastUserMessage(userText);
    }

    // AXIOM // RED: Fallback for service unavailability
    if (isServiceUnavailable) {
      const fallback = fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)];
      setHistory(prev => [...prev, { role: 'user', text: userText, timestamp: Date.now() }, { role: 'model', text: fallback, timestamp: Date.now() + 1 }]);
      setInput('');
      if (isAudioEnabledRef.current) await speakText(fallback);
      return;
    }

    if (isQuotaExhausted) return;

    const userEntry: TranscriptEntry = { role: 'user', text: userText, timestamp: Date.now() };
    setHistory(prev => [...prev, userEntry]);
    setInput(''); setLoading(true); setCurrentOutput('');
    
    // AXIOM // RED: CRITICAL_REVIEW_STEP
    const isWeakLink = stressLevel > 70;
    setCurrentOutput(isWeakLink ? "CRITICAL_REVIEW: WEAK_LINK_DETECTED. STRIPPING_FORMATS." : "CRITICAL_REVIEW: ANALYZING_REQUEST_INTEGRITY...");
    await new Promise(r => setTimeout(r, 800));

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContentStream({
        model: 'gemini-3-flash-preview',
        contents: [...history, userEntry].map(h => ({ role: h.role, parts: [{ text: h.text }] })),
        config: { 
          systemInstruction: assembleSystemInstruction(userText, retries < 2) + (isWeakLink ? " [SIGNAL_WEAK: DROP_FORMATTING_GIVE_RAW_LOGIC]" : ""),
        }
      });
      let fullResponse = '';
      setCurrentOutput('');
      
      for await (const chunk of response) {
        const chunkText = chunk.text || '';
        // AXIOM // RED: Word-by-word simulation for Latency-First feel if chunk is too big
        const words = chunkText.split(' ');
        for (const word of words) {
          fullResponse += (fullResponse ? ' ' : '') + word;
          setCurrentOutput(fullResponse);
          // Small delay for that "streaming" vibe if it's too fast
          if (words.length > 1) await new Promise(r => setTimeout(r, 20));
        }
      }
      setHistory(prev => [...prev, { role: 'model', text: fullResponse, timestamp: Date.now() }]);
      setMemory(prev => ({ ...prev, insultsReceived: prev.insultsReceived + 1 }));
      if (isAudioEnabledRef.current) await speakText(fullResponse);
      setCurrentOutput('');
    } catch (error: any) { 
      const errorType = getErrorType(error);
      if (errorType === 'QUOTA') {
        if (retries > 0) {
          console.log(`AXIOM_SIGNAL_RETRY: Quota hit. Retrying in 5s... (${retries} left)`);
          setInput(userText);
          setHistory(prev => prev.slice(0, -1));
          setLoading(false);
          await new Promise(r => setTimeout(r, 5000));
          return handleSubmit(undefined, retries - 1, userText);
        }
        handleQuotaError(error);
      } else if (errorType === 'UNAVAILABLE') {
        if (retries > 0) {
          console.log(`AXIOM_SIGNAL_RETRY: Service unstable. Retrying in 2s... (${retries} left)`);
          setInput(userText);
          setHistory(prev => prev.slice(0, -1));
          setLoading(false);
          await new Promise(r => setTimeout(r, 2000));
          return handleSubmit(undefined, retries - 1, userText);
        }
        handleServiceUnavailableError(error);
        const fallback = fallbackResponses[Math.floor(Math.random() * fallbackResponses.length)];
        setHistory(prev => [...prev, { role: 'model', text: fallback, timestamp: Date.now() }]);
        if (isAudioEnabledRef.current) await speakText(fallback);
      } else {
        setHistory(prev => [...prev, { role: 'model', text: "Signal's interrupted. The line's dead.", timestamp: Date.now() }]); 
      }
    } finally { setLoading(false); }
  };

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("SPEECH_PROTOCOL_UNSUPPORTED. Use a real browser.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsRecording(true);
    };

    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) {
        setInput(transcript);
        handleSubmit(undefined, 2, transcript);
      }
    };

    recognition.onerror = (event: any) => {
      console.error("Speech Error:", event.error);
      setIsRecording(false);
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    try {
      recognition.start();
    } catch (e) {
      console.error("Recognition Start Error:", e);
      setIsRecording(false);
    }
  }, [isRecording, handleSubmit]);

  if (!isBooted) return <BootSequence onComplete={() => setIsBooted(true)} />;

  // AXIOM // RED: Consolidated disabled condition for buttons and input fields
  const isDisabled = loading || isQuotaExhausted || isServiceUnavailable || isPaused;

  const togglePaused = () => {
    if (!isPaused) {
      // AXIOM // RED: MAP DIRECTLY TO SPEECH SYNTHESIS AND AUDIO CONTEXT
      window.speechSynthesis.pause();
      if (outputAudioContextRef.current && outputAudioContextRef.current.state === 'running') {
        outputAudioContextRef.current.suspend();
      }
      setIsPaused(true);
    } else {
      window.speechSynthesis.resume();
      if (outputAudioContextRef.current && outputAudioContextRef.current.state === 'suspended') {
        outputAudioContextRef.current.resume();
      }
      setIsPaused(false);
    }
  };

  const handleForceReboot = () => {
    if (window.confirm("CRITICAL: THIS WILL WIPE ALL LOCAL DATA AND REBOOT THE CORE. PROCEED?")) {
      Object.values(STORAGE_KEYS).forEach(key => localStorage.removeItem(key));
      localStorage.removeItem('axiom_fallback_responses');
      window.location.reload();
    }
  };

  return (
    <div className={`flex flex-col h-[100dvh] bg-black text-maroon-800 font-mono relative`}>
      <style>{`
        #CORNER_MENU {
            position: fixed;
            right: -250px;
            top: 0;
            width: 250px;
            height: 100%;
            background: #000;
            border-left: 2px solid #800000;
            transition: 0.3s;
            z-index: 1000;
            padding: 20px;
        }
        #CORNER_MENU.active {
            right: 0;
        }
        #VOX_ON, #TAP_IN {
            display: none !important;
        }
        .axiom-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 12px 20px;
            background: #000;
            border-bottom: 2px solid #800000;
            font-family: 'Courier New', Courier, monospace;
            gap: 12px;
            overflow: hidden;
        }
        .axiom-logo {
            font-weight: bold;
            color: #800000;
        }
        #THE_CORNER {
            background: transparent;
            color: #800000;
            border: 1px solid #800000;
            padding: 5px 10px;
            font-size: 12px;
            cursor: pointer;
            text-transform: uppercase;
            z-index: 10;
        }
        #THE_CORNER:hover {
            background: #800000;
            color: #000;
        }
        .hamburger {
            margin-left: 8px;
            font-size: 14px;
            color: #800000;
            cursor: pointer;
        }
        .setting-btn {
            display: block;
            width: 100%;
            color: #800000;
            border: 1px solid #800000;
            background: transparent;
            margin-bottom: 10px;
            padding: 10px;
            cursor: pointer;
            font-family: 'JetBrains Mono', monospace;
            text-align: left;
            font-size: 10px;
            font-weight: bold;
            text-transform: uppercase;
        }
        .setting-btn:hover {
            background: #800000;
            color: #000;
        }
        .header-actions {
            display: flex;
            gap: 10px;
            align-items: center;
            flex-shrink: 0;
        }
        .ctrl-btn {
            background: transparent;
            border: 1px solid #800000;
            color: #800000;
            padding: 6px 12px;
            font-size: 11px;
            font-family: 'Courier New', monospace;
            cursor: pointer;
            text-transform: uppercase;
        }
        .burger {
            margin-left: 5px;
            font-size: 14px;
        }
        .logo-group {
            display: flex;
            flex-direction: column;
            min-width: 0;
            flex-shrink: 1;
        }
        .brand {
            font-weight: bold;
            color: #800000;
            font-size: 14px;
            white-space: nowrap;
        }
        .master-btn {
            display: flex;
            align-items: center;
            gap: 12px;
            border: 1px solid #800000;
            padding: 8px 15px;
            background: transparent;
            cursor: pointer;
        }
        .btn-text {
            color: #800000;
            font-size: 11px;
            font-weight: bold;
            letter-spacing: 1px;
            text-transform: uppercase;
        }
        .burger-icon {
            width: 18px;
            height: 12px;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
        }
        .bar {
            width: 100%;
            height: 2px;
            background-color: #800000;
        }
        .sub-text {
            font-size: 8px;
            color: #800000;
            opacity: 0.7;
            letter-spacing: 1px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .control-deck {
            background: #000;
            border-top: 1px solid #330000;
            padding: 15px;
            z-index: 20;
            flex-shrink: 0;
        }
        .action-bar {
            display: flex;
            gap: 10px;
            margin-bottom: 10px;
        }
        .deck-btn {
            background: transparent;
            border: 1px solid #800000;
            color: #800000;
            font-size: 10px;
            padding: 4px 12px;
            font-family: monospace;
            cursor: pointer;
            text-transform: uppercase;
        }
        .deck-btn:hover {
            background: #800000;
            color: #000;
        }
        .input-row {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .icon-box {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 32px;
            height: 32px;
            border: 1px solid #444;
            color: #800000;
        }
        .glyph {
            font-size: 16px;
        }
        #USER_INPUT {
            flex-grow: 1;
            background: #0a0a0a;
            border: 1px solid #444;
            color: #800000;
            padding: 12px;
            font-family: 'Courier New', monospace;
            outline: none;
            font-size: 12px;
        }
        #USER_INPUT:focus {
            border-color: #800000;
        }
        .speak-btn {
            background: #800000;
            color: #000;
            border: none;
            padding: 12px 20px;
            font-weight: bold;
            cursor: pointer;
            font-family: 'Orbitron', sans-serif;
            text-transform: uppercase;
            font-size: 10px;
        }
        .speak-btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
        }
        @media (max-width: 640px) {
            .axiom-header {
                padding: 10px 12px;
                gap: 8px;
            }
            .btn-text {
                display: none;
            }
            .master-btn {
                padding: 8px;
                gap: 0;
            }
            .brand {
                font-size: 12px;
            }
            .sub-text {
                font-size: 7px;
            }
        }
      `}</style>

      <div id="CORNER_MENU" className={isCornerMenuOpen ? 'active' : ''}>
        <h2 className="text-maroon-800 font-black mb-6 font-orbitron text-xs tracking-tighter border-b border-red-900 pb-2">AXIOM_EXT_CORE</h2>
        <button className="setting-btn" onClick={() => { setIsSettingsOpen(true); setIsCornerMenuOpen(false); }}>Open Main Config</button>
        <button className="setting-btn" onClick={() => { setIsOverrideMode(!isOverrideMode); setIsCornerMenuOpen(false); }}>
          {isOverrideMode ? 'EXIT_EDIT_MODE' : 'ENTER_EDIT_MODE'}
        </button>
        <button className="setting-btn" onClick={() => { togglePaused(); setIsCornerMenuOpen(false); }}>
          {isPaused ? 'RESUME_SYSTEM' : 'PAUSE_SYSTEM'}
        </button>
        <button className="setting-btn" onClick={() => setIsAudioEnabled(!isAudioEnabled)}>Audio: {isAudioEnabled ? 'ON' : 'OFF'}</button>
        <div className="mt-auto pt-10 border-t border-red-900/30">
          <button className="setting-btn border-red-900 text-red-900 opacity-50" onClick={() => setIsCornerMenuOpen(false)}>CLOSE_MENU</button>
        </div>
      </div>

      <header className={`axiom-header z-20 shrink-0 transition-colors ${isQuotaExhausted ? 'border-orange-900' : ''}`}>
        <div className="logo-group">
          <span className="brand font-orbitron">AXIOM // RED</span>
          <span className={`sub-text ${isQuotaExhausted ? 'text-orange-500' : ''}`}>
            {getStatusText()}
          </span>
        </div>
        
        <div className="header-actions">
          <button 
            id="THE_CORNER"
            className={`master-btn ${isCornerMenuOpen ? 'active' : ''}`} 
            onClick={() => setIsCornerMenuOpen(!isCornerMenuOpen)}
          >
            <span className="btn-text">THE_CORNER</span>
            <div className="burger-icon">
              <div className="bar"></div>
              <div className="bar"></div>
              <div className="bar"></div>
            </div>
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col min-h-0 relative">
        {isOverrideMode && (
          <div className="absolute top-0 left-0 w-full z-30 bg-red-950/90 backdrop-blur-md border-b-2 border-red-600 p-4">
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-[10px] font-black font-orbitron text-red-400 uppercase tracking-widest">REPROGRAMMING_UNIT // CORE_LOGIC</h3>
                <div className="flex gap-4 items-center">
                  <button onClick={handleForceReboot} className="text-[8px] font-black bg-red-600 text-black px-2 py-1 hover:bg-white transition-colors">FORCE_REBOOT</button>
                  <button onClick={() => setIsOverrideMode(false)} className="text-[8px] font-bold text-red-600 hover:text-white underline">CLOSE_OVERRIDE</button>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <label className="text-[8px] font-black text-red-500 uppercase">System Instruction</label>
                  <button onClick={() => setSystemInstruction(DEFAULT_INSTRUCTION)} className="text-[7px] font-bold text-red-900 hover:text-red-600 underline">RESET_TO_DEFAULT</button>
                </div>
                <textarea 
                  value={systemInstruction}
                  onChange={(e) => setSystemInstruction(e.target.value)}
                  className="w-full h-24 bg-black border border-red-600 p-2 text-[10px] font-mono text-red-400 focus:outline-none focus:ring-1 focus:ring-red-400"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[8px] font-black text-red-500 uppercase">Core Memory</label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <span className="text-[7px] text-red-700 uppercase">User Name</span>
                      <input type="text" value={memory.userName} onChange={(e) => setMemory(prev => ({ ...prev, userName: e.target.value }))} className="w-full bg-black border border-red-900 p-1 text-[9px] text-red-400" />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[7px] text-red-700 uppercase">Mood</span>
                      <input type="text" value={memory.mood} onChange={(e) => setMemory(prev => ({ ...prev, mood: e.target.value }))} className="w-full bg-black border border-red-900 p-1 text-[9px] text-red-400" />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[7px] text-red-700 uppercase">Last Project</span>
                      <input type="text" value={memory.lastProject} onChange={(e) => setMemory(prev => ({ ...prev, lastProject: e.target.value }))} className="w-full bg-black border border-red-900 p-1 text-[9px] text-red-400" />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[7px] text-red-700 uppercase">Stress Level ({Math.round(stressLevel)}%)</span>
                      <input type="range" min="0" max="100" value={stressLevel} onChange={(e) => setStressLevel(parseInt(e.target.value))} className="w-full accent-red-600" />
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[8px] font-black text-red-500 uppercase">Fallback Responses</label>
                  <div className="space-y-1 max-h-32 overflow-y-auto pr-2 custom-scrollbar">
                    {fallbackResponses.map((resp, idx) => (
                      <div key={idx} className="flex gap-1">
                        <input 
                          type="text" 
                          value={resp} 
                          onChange={(e) => {
                            const newResps = [...fallbackResponses];
                            newResps[idx] = e.target.value;
                            setFallbackResponses(newResps);
                          }} 
                          className="flex-1 bg-black border border-red-900 p-1 text-[8px] text-red-400" 
                        />
                        <button onClick={() => setFallbackResponses(prev => prev.filter((_, i) => i !== idx))} className="text-red-800 hover:text-red-500 text-[10px]">×</button>
                      </div>
                    ))}
                    <button onClick={() => setFallbackResponses(prev => [...prev, "NEW_FALLBACK_SIGNAL"])} className="w-full py-1 text-[7px] border border-dashed border-red-900 text-red-900 hover:text-red-600 hover:border-red-600">+ ADD_FALLBACK</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
        <div className={`absolute top-0 right-0 p-2 z-20 transition-opacity duration-500 ${isOverrideMode ? 'opacity-100' : 'opacity-0'}`}>
          <div className="bg-red-600 text-black text-[8px] font-black px-2 py-0.5">REPROGRAMMING_ACTIVE</div>
        </div>
        
        {/* Subtle Error Status Light */}
        {(isQuotaExhausted || isServiceUnavailable) && (
          <div className="absolute top-2 right-2 z-[100] flex items-center gap-2 bg-black/80 border border-red-600 px-2 py-1 rounded-sm">
            <div className="w-2 h-2 bg-red-600 rounded-full shadow-[0_0_8px_#ff0000]" />
            <span className="text-[8px] font-black text-red-600 uppercase tracking-widest">SIGNAL_ERROR</span>
          </div>
        )}

        <div className={`flex-1 flex flex-col min-h-0 relative transition-all duration-500 ${loading ? 'signal-active' : ''}`}>
          <Transcript history={history} currentInput={loading ? "SIGNAL_INTERFERENCE..." : (isLiveActive ? (input ? `LINK_ACTIVE: ${input}` : "WAITIN'...") : (isRecording ? "SAMPLING_VOX..." : ""))} currentOutput={currentOutput} onDeleteMessage={handleDeleteMessage} onPurgeHistory={handlePurgeHistory} />
        </div>
      </main>

      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/98 backdrop-blur-xl">
          <div className="w-full max-w-4xl border-2 border-red-600 bg-black shadow-[15px_15px_0px_#450a0a] overflow-hidden flex flex-col h-[85dvh] relative">
            <div className="px-5 py-2 flex justify-between items-center bg-red-600 text-black shrink-0">
              <h2 className="text-xs font-black font-orbitron uppercase tracking-tighter">STREET_LAB // CONFIG</h2>
              <button onClick={() => setIsSettingsOpen(false)} className="hover:rotate-90 transition-transform"><svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" /></svg></button>
            </div>
            <div className="flex flex-1 min-h-0 overflow-hidden">
              <nav className="w-32 border-r-2 border-red-900 bg-black flex flex-col shrink-0">
                {(['SIGNAL', 'VOX_UNIT', 'FX_RACK', 'OS_CORE', 'OVERRIDE'] as const).map(tab => (
                  <button key={tab} onClick={() => setSettingsTab(tab)} className={`flex-1 px-4 text-[8px] font-black uppercase text-left transition-all ${settingsTab === tab ? 'bg-red-800 text-black' : 'text-red-900 hover:bg-red-950'}`}>{tab}</button>
                ))}
              </nav>
              <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-black">
                {settingsTab === 'SIGNAL' && (
                  <div className="space-y-6">
                    <section className="space-y-4">
                      <div className="border-b border-red-900 pb-2"><h3 className="text-[10px] font-black font-orbitron">[SIGNAL_PROTOCOLS]</h3></div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(Object.entries(PERSONA_METADATA) as [PersonaName, PersonaMeta][]).map(([key, meta]) => (
                          <button key={key} onClick={() => setSelectedPersona(key)} className={`p-3 border-2 text-left transition-all ${selectedPersona === key ? 'bg-red-600 text-black border-red-400' : 'bg-black border-red-950/50 hover:border-red-600'}`}>
                            <div className="text-[9px] font-black uppercase mb-1">{meta.label}</div>
                            <p className="text-[8px] font-bold leading-tight opacity-70">{meta.desc}</p>
                          </button>
                        ))}
                      </div>
                    </section>
                    <section className="space-y-4">
                      <div className="border-b border-red-900 pb-2"><h3 className="text-[10px] font-black font-orbitron">[HEAT_LEVEL_CALIBRATION]</h3></div>
                      <div className="flex items-center gap-4">
                        <input 
                          type="range" 
                          min="0" 
                          max="100" 
                          value={stressLevel} 
                          onChange={(e) => setStressLevel(parseInt(e.target.value))} 
                          className="flex-1 accent-red-600 h-1 bg-red-950 rounded-lg appearance-none cursor-pointer" 
                        />
                        <div className="w-12 text-right">
                          <span className="text-[10px] font-black font-orbitron text-red-600">{Math.round(stressLevel)}%</span>
                        </div>
                      </div>
                      <p className="text-[7px] font-bold text-red-900 uppercase tracking-widest">Warning: High heat increases system volatility and aggression.</p>
                    </section>
                  </div>
                )}
                {settingsTab === 'VOX_UNIT' && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-end border-b border-red-900 pb-2">
                      <h3 className="text-[10px] font-black font-orbitron">[VOICE_MODULATION_ARRAY]</h3>
                      <div className="text-[8px] font-black text-red-900">NEURAL_DRIFT_PROTECTION: {isLiveActive ? 'ACTIVE' : 'OFF'}</div>
                    </div>
                    
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {VOICES.map(v => (
                        <div 
                          key={v} 
                          className="relative group"
                          onMouseEnter={() => setHoveredVoice(v)}
                          onMouseLeave={() => setHoveredVoice(null)}
                        >
                          <button 
                            disabled={isLiveActive}
                            onClick={() => setSelectedVoice(v)}
                            className={`w-full p-4 border-2 transition-all duration-200 flex flex-col items-center justify-center gap-2 ${selectedVoice === v ? 'bg-red-600 text-black border-red-400' : (isLiveActive ? 'border-red-950 text-red-950 opacity-50 cursor-not-allowed' : 'border-red-900 text-red-600 hover:border-red-600 hover:bg-red-950/30')}`}
                          >
                            <span className="text-[10px] font-black font-orbitron tracking-tighter">{v.toUpperCase()}</span>
                            <div className={`w-1.5 h-1.5 rounded-full ${selectedVoice === v ? 'bg-black' : 'bg-red-900'}`} />
                          </button>
                          
                          <button 
                            disabled={previewingVoice === v || isLiveActive}
                            onClick={(e) => { e.stopPropagation(); playVoicePreview(v); }}
                            className={`absolute top-1 right-1 p-1 border text-[6px] font-black transition-all ${previewingVoice === v ? 'bg-red-400 text-black' : 'border-red-900 text-red-900 hover:border-red-600 hover:text-red-600'}`}
                            title="PREVIEW_VOX"
                          >
                            {previewingVoice === v ? '...' : 'PVW'}
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="h-12 border-2 border-red-950 bg-red-950/10 p-3 flex items-center">
                      <div className="text-[8px] font-bold text-red-600 leading-tight">
                        {hoveredVoice ? (
                          <span>{VOICE_METADATA[hoveredVoice].description}</span>
                        ) : (
                          <span className="opacity-30">SELECT_VOICE_UNIT_FOR_NEURAL_PROFILE_READOUT...</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
                {settingsTab === 'FX_RACK' && (
                  <div className="space-y-6">
                    <div className="flex justify-between items-center border-b border-red-900 pb-2">
                      <h3 className="text-[10px] font-black font-orbitron">[FX_RACK]</h3>
                      <button onClick={() => setVoiceMods(prev => ({ ...prev, active: !prev.active }))} className={`px-3 py-1 text-[8px] font-black border-2 transition-all ${voiceMods.active ? 'bg-red-600 text-black border-red-400' : 'border-red-900 text-red-900 hover:border-red-600'}`}>BYPASS: [{voiceMods.active ? 'OFF' : 'ON'}]</button>
                    </div>
                    <div className={`space-y-6 transition-opacity duration-300 ${voiceMods.active ? 'opacity-100' : 'opacity-20 pointer-events-none'}`}>
                      <div className="space-y-3">
                        <h4 className="text-[8px] font-black text-red-500 uppercase tracking-widest">&gt;&gt; Pitch</h4>
                        <div className="flex flex-wrap gap-1.5">
                          {(['DEEP', 'LOW', 'NEUTRAL', 'HIGH', 'SQUEAKY'] as VoiceMods['pitch'][]).map(p => (
                            <button key={p} onClick={() => setVoiceMods(prev => ({ ...prev, pitch: p }))} className={`px-3 py-1.5 text-[8px] font-bold border-2 transition-all ${voiceMods.pitch === p ? 'bg-red-600 text-black border-red-400' : 'border-red-950 text-red-900 hover:border-red-700'}`}>{p}</button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-3">
                        <h4 className="text-[8px] font-black text-red-500 uppercase tracking-widest">&gt;&gt; Cadence</h4>
                        <div className="flex flex-wrap gap-1.5">
                          {(['SLOW', 'STEADY', 'FAST', 'RAPID'] as VoiceMods['speed'][]).map(s => (
                            <button key={s} onClick={() => setVoiceMods(prev => ({ ...prev, speed: s }))} className={`px-3 py-1.5 text-[8px] font-bold border-2 transition-all ${voiceMods.speed === s ? 'bg-red-600 text-black border-red-400' : 'border-red-950 text-red-900 hover:border-red-700'}`}>{s}</button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-3">
                        <h4 className="text-[8px] font-black text-red-500 uppercase tracking-widest">&gt;&gt; Flavor</h4>
                        <input 
                          type="text" 
                          value={voiceMods.flavor} 
                          onChange={(e) => setVoiceMods(prev => ({ ...prev, flavor: e.target.value }))} 
                          placeholder="e.g. RASPY, ECHOING, GLITCHED..." 
                          className="w-full bg-black border-2 border-red-950 px-3 py-2 text-[10px] font-bold text-red-600 focus:outline-none focus:border-red-600 uppercase placeholder-red-900/40"
                        />
                      </div>
                    </div>
                  </div>
                )}
                {settingsTab === 'OS_CORE' && (
                  <div className="space-y-6">
                    <section className="space-y-4">
                      <div className="border-b border-red-900 pb-2"><h3 className="text-[10px] font-black uppercase text-red-400 font-orbitron">[CORE_SYSTEM]</h3></div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button onClick={() => setShowScanlines(!showScanlines)} className={`p-4 border-2 flex flex-col items-start transition-all ${showScanlines ? 'bg-red-600 text-black border-red-400' : 'bg-black border-red-950 text-red-900'}`}>
                          <span className="text-[9px] font-black uppercase font-orbitron">SCANLINES</span>
                          <span className="text-[8px] font-black mt-2">{showScanlines ? 'ON' : 'OFF'}</span>
                        </button>
                        <button onClick={() => setShowVisualizer(!showVisualizer)} className={`p-4 border-2 flex flex-col items-start transition-all ${showVisualizer ? 'bg-red-600 text-black border-red-400' : 'bg-black border-red-950 text-red-900'}`}>
                          <span className="text-[9px] font-black uppercase font-orbitron">VISUALIZER</span>
                          <span className="text-[8px] font-black mt-2">{showVisualizer ? 'ON' : 'OFF'}</span>
                        </button>
                        <button onClick={() => setIsOverrideMode(!isOverrideMode)} className={`p-4 border-2 flex flex-col items-start transition-all ${isOverrideMode ? 'bg-red-600 text-black border-red-400' : 'bg-black border-red-950 text-red-900'}`}>
                          <span className="text-[9px] font-black uppercase font-orbitron">OVERRIDE_MODE</span>
                          <span className="text-[8px] font-black mt-2">{isOverrideMode ? 'ACTIVE' : 'INACTIVE'}</span>
                        </button>
                      </div>
                    </section>
                  </div>
                )}
                {settingsTab === 'OVERRIDE' && (
                  <div className="space-y-6">
                    <div className="border-b border-red-900 pb-2"><h3 className="text-[10px] font-black font-orbitron">[REPROGRAMMING_INTERFACE]</h3></div>
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <div className="flex justify-between items-center">
                          <label className="text-[8px] font-black text-red-500 uppercase tracking-widest">System Identity String</label>
                          <button onClick={() => setSystemInstruction(DEFAULT_INSTRUCTION)} className="text-[7px] font-bold text-red-900 hover:text-red-600 underline uppercase">RESET_TO_DEFAULT</button>
                        </div>
                        <textarea 
                          value={systemInstruction}
                          onChange={(e) => setSystemInstruction(e.target.value)}
                          className="w-full h-32 bg-black border-2 border-red-950 p-3 text-[10px] font-mono text-red-600 focus:outline-none focus:border-red-600"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[8px] font-black text-red-500 uppercase tracking-widest">Fallback Signal Pool</label>
                        <div className="space-y-2">
                          {fallbackResponses.map((resp, idx) => (
                            <div key={idx} className="flex gap-2">
                              <input 
                                type="text" 
                                value={resp} 
                                onChange={(e) => {
                                  const newResps = [...fallbackResponses];
                                  newResps[idx] = e.target.value;
                                  setFallbackResponses(newResps);
                                }} 
                                className="flex-1 bg-black border-2 border-red-950 p-2 text-[9px] text-red-600 focus:outline-none focus:border-red-600" 
                              />
                              <button onClick={() => setFallbackResponses(prev => prev.filter((_, i) => i !== idx))} className="px-3 border-2 border-red-950 text-red-900 hover:border-red-600 hover:text-red-600">×</button>
                            </div>
                          ))}
                          <button onClick={() => setFallbackResponses(prev => [...prev, "NEW_SIGNAL"])} className="w-full py-2 border-2 border-dashed border-red-900 text-red-900 hover:border-red-600 hover:text-red-600">+ ADD_SIGNAL</button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="p-4 border-t border-red-900 bg-black flex justify-end shrink-0"><button onClick={() => setIsSettingsOpen(false)} className="bg-red-600 text-black font-black px-8 py-2 text-[10px] font-orbitron hover:bg-red-400 transition-colors shadow-[4px_4px_0px_#450a0a]">SAVE_CONFIG</button></div>
          </div>
        </div>
      )}

      <footer className="control-deck">
        <div className="max-w-4xl mx-auto">
          {showVisualizer && <div className="h-8 mb-4"><VoiceVisualizer isActive={((loading || currentOutput !== '' || isLiveActive) && isAudioEnabled) || isRecording} color="#800000" analysers={analysers} stressLevel={stressLevel} isRealMoment={false} /></div>}
          
          <div className="action-bar">
            <button 
              id="PAUSE_BTN" 
              className="deck-btn" 
              onClick={togglePaused}
              style={isPaused ? { backgroundColor: '#800000', color: '#000' } : {}}
            >
              {isPaused ? 'RESUME' : 'PAUSE'}
            </button>
            <button id="PURGE_BTN" className="deck-btn" onClick={handlePurgeHistory}>PURGE</button>
            {isLiveActive && <button className="deck-btn bg-maroon-800 text-black border-maroon-800" onClick={stopLiveSession}>HANG_UP</button>}
          </div>

          {!isLiveActive ? (
            <form onSubmit={handleSubmit} className="input-row">
              <div 
                className={`icon-box cursor-pointer transition-all ${isRecording ? 'border-maroon-800' : 'hover:border-maroon-800'}`}
                onClick={toggleRecording}
              >
                <span className="glyph">⚡</span>
              </div>
              <input 
                type="text" 
                id="USER_INPUT" 
                value={input} 
                onChange={(e) => setInput(e.target.value)} 
                placeholder={isDisabled ? "SYSTEM_LIMITED..." : (isRecording ? "LISTENING..." : "SAY SUM...")} 
                disabled={isDisabled} 
              />
              <button 
                type="submit" 
                id="SPEAK_BTN" 
                className="speak-btn" 
                disabled={!input.trim() || isDisabled}
              >
                SPEAK
              </button>
            </form>
          ) : (
            <div className="w-full flex items-center justify-center border border-red-500 py-3 bg-red-950/10 text-red-500">
              <span className="text-[10px] font-black uppercase font-orbitron tracking-widest">LIVE_ARRAY_ACTIVE</span>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
};

export default App;