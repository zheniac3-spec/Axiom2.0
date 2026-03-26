
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { TranscriptEntry } from '../types';

interface TranscriptProps {
  history: TranscriptEntry[];
  currentInput: string;
  currentOutput: string;
  onDeleteMessage?: (timestamp: number) => void;
  onPurgeHistory?: () => void;
}

const Transcript: React.FC<TranscriptProps> = ({ history, currentInput, currentOutput, onDeleteMessage, onPurgeHistory }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(new Set());
  const [deletingIds, setDeletingIds] = useState<Set<number>>(new Set());
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
  const [isAtBottom, setIsAtBottom] = useState(true);

  const SCROLL_THRESHOLD = 50;

  const handleScroll = useCallback(() => {
    if (!scrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollRef.current;
    const distanceToBottom = scrollHeight - scrollTop - clientHeight;
    const atBottom = distanceToBottom <= SCROLL_THRESHOLD;
    setIsAtBottom(atBottom);
    if (atBottom && !autoScrollEnabled) setAutoScrollEnabled(true);
    else if (!atBottom && autoScrollEnabled) setAutoScrollEnabled(false);
  }, [autoScrollEnabled]);

  useEffect(() => {
    if (autoScrollEnabled && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [history, currentInput, currentOutput, autoScrollEnabled]);

  const toggleCollapse = (timestamp: number) => {
    setCollapsedIds(prev => {
      const next = new Set(prev);
      if (next.has(timestamp)) next.delete(timestamp);
      else next.add(timestamp);
      return next;
    });
  };

  const handleDeleteClick = (timestamp: number) => {
    if (deletingIds.has(timestamp)) return;
    setDeletingIds(prev => new Set(prev).add(timestamp));
    setTimeout(() => {
      onDeleteMessage?.(timestamp);
      setDeletingIds(prev => {
        const next = new Set(prev);
        next.delete(timestamp);
        return next;
      });
    }, 500);
  };

  const handlePurgeClick = () => {
    if (history.length === 0) return;
    setDeletingIds(new Set(history.map(h => h.timestamp)));
    setTimeout(() => {
      onPurgeHistory?.();
      setDeletingIds(new Set());
    }, 500);
  };

  const toggleAutoScroll = () => {
    const nextState = !autoScrollEnabled;
    setAutoScrollEnabled(nextState);
    if (nextState && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-black">
      <div className="flex justify-center items-center space-x-2 py-2 border-b border-red-950 bg-black z-10 shrink-0">
        {history.length > 1 && (
          <button onClick={handlePurgeClick} className="text-[8px] font-black border border-red-900 px-2 py-1 bg-red-950/20 text-red-700 hover:bg-red-600 hover:text-black transition-colors">PURGE_ALL</button>
        )}
        <button onClick={toggleAutoScroll} className={`text-[8px] font-black border px-2 py-1 transition-all flex items-center gap-2 ${autoScrollEnabled ? 'border-red-600 text-red-600 bg-red-900/10' : 'border-red-950 text-red-950'}`}>
          {autoScrollEnabled && <span className="w-1 h-1 bg-red-600 rounded-full" />}
          AUTOSCROLL: [{autoScrollEnabled ? 'ACTIVE' : 'LOCKED'}]
        </button>
      </div>

      <div ref={scrollRef} onScroll={handleScroll} className="flex-1 w-full max-w-3xl mx-auto overflow-y-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 border-x-2 border-red-950 relative scrollbar-hide">
        {history.map((entry, idx) => {
          const isCollapsed = collapsedIds.has(entry.timestamp);
          const isDeleting = deletingIds.has(entry.timestamp);
          return (
            <div key={`${entry.timestamp}-${idx}`} className={`flex ${entry.role === 'user' ? 'justify-end' : 'justify-start'} ${isDeleting ? 'animate-crumble' : ''}`}>
              <div className={`relative max-w-[85%] px-4 py-3 text-xs font-bold border-2 transition-all ${entry.role === 'user' ? 'bg-red-950/20 text-red-400 border-red-900' : 'bg-black text-red-600 border-red-600 shadow-[4px_4px_0px_#450a0a]'}`}>
                <div className="absolute -top-2 -right-2 flex gap-1 z-20">
                  <button onClick={() => toggleCollapse(entry.timestamp)} className="w-5 h-5 bg-black border border-red-600 flex items-center justify-center text-[10px] hover:bg-red-600 hover:text-black">{isCollapsed ? '+' : '-'}</button>
                  <button onClick={() => handleDeleteClick(entry.timestamp)} className="w-5 h-5 bg-black border border-red-900 flex items-center justify-center text-[10px] text-red-900 hover:bg-red-900 hover:text-black">×</button>
                </div>
                <div className="flex items-center justify-between mb-1 opacity-50 text-[9px] uppercase tracking-tighter">{entry.role === 'user' ? 'SIGNAL_IN' : 'AXIOM_REPLY'}</div>
                <div className={isCollapsed ? 'opacity-30 italic line-clamp-1' : ''}>{entry.text}</div>
              </div>
            </div>
          );
        })}
        
        {currentInput && (
          <div className="flex justify-end">
            <div className="max-w-[85%] px-4 py-3 text-xs bg-black border-2 border-red-900 text-red-900 italic">SAMPLING_SIGNAL: {currentInput}</div>
          </div>
        )}
        
        {currentOutput && (
          <div className="flex justify-start">
            <div className="max-w-[85%] px-4 py-3 text-xs bg-red-900/40 text-red-500 font-black italic border-2 border-red-600">AXIOM_LIVE: {currentOutput}</div>
          </div>
        )}
        
        {history.length === 0 && !currentInput && !currentOutput && (
          <div className="h-full flex flex-col items-center justify-center text-red-950 opacity-10 py-20 select-none">
            <div className="text-8xl font-black mb-4 tracking-tighter">VOID</div>
            <p className="text-[10px] font-bold tracking-[0.5em]">LISTENING_FOR_STREET_SIGS</p>
          </div>
        )}
        <div ref={bottomRef} className="h-1" />
      </div>
    </div>
  );
};

export default Transcript;