import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const STATE_FILE = resolve(process.cwd(), '.sync-state.json');
const DEFAULT_LOOKBACK_MS = 24 * 60 * 60 * 1000; // 24 hours

interface ScreenerState {
  lastProcessedAt: string; // ISO timestamp
}

export function readLastProcessedAt(): Date {
  try {
    const raw = readFileSync(STATE_FILE, 'utf-8');
    const state = JSON.parse(raw) as ScreenerState;
    if (state.lastProcessedAt) return new Date(state.lastProcessedAt);
  } catch {
    // first run or corrupt file
  }
  return new Date(Date.now() - DEFAULT_LOOKBACK_MS);
}

export function writeLastProcessedAt(date: Date): void {
  const state: ScreenerState = { lastProcessedAt: date.toISOString() };
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}
