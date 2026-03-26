
export interface Message {
  role: 'user' | 'model';
  content: string;
}

/**
 * Interface for the high-tech transcript entries used in the Transcript component.
 * Includes properties for role, text content, and a unique timestamp.
 */
export interface TranscriptEntry {
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}