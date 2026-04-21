import dotenv from 'dotenv';
dotenv.config();

function require(name: string, fallback?: string): string {
  const val = process.env[name] ?? fallback;
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
}

export type Confidence = 'high' | 'medium' | 'low';

export const config = Object.freeze({
  ATTIO_API_KEY: require('ATTIO_API_KEY'),
  ANTHROPIC_API_KEY: require('ANTHROPIC_API_KEY'),
  GMAIL_CLIENT_ID: require('GMAIL_CLIENT_ID'),
  GMAIL_CLIENT_SECRET: require('GMAIL_CLIENT_SECRET'),
  GMAIL_REFRESH_TOKEN: require('GMAIL_REFRESH_TOKEN'),
  GMAIL_USER_EMAIL: require('GMAIL_USER_EMAIL'),
  INTERNAL_DOMAINS: (process.env['INTERNAL_DOMAINS'] ?? '')
    .split(',')
    .map(d => d.trim().toLowerCase())
    .filter(Boolean),
  ATTIO_DEAL_OBJECT: process.env['ATTIO_DEAL_OBJECT'] ?? 'deals',
  ATTIO_STAGE_ATTRIBUTE: process.env['ATTIO_STAGE_ATTRIBUTE'] ?? 'stage',
  PORT: parseInt(process.env['PORT'] ?? '3001', 10),
  CRON_SCHEDULE: process.env['CRON_SCHEDULE'] ?? '*/5 * * * *',
  MIN_CONFIDENCE: (process.env['MIN_CONFIDENCE'] ?? 'medium') as Confidence,
});
