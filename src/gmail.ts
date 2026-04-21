import { google } from 'googleapis';
import { config } from './config.js';

export interface EmailMessage {
  id: string;
  subject: string;
  fromAddresses: string[];
  toAddresses: string[];
  ccAddresses: string[];
  allAddresses: string[]; // union of from + to + cc, deduped, lowercased
  bodyText: string;       // plain text, max 2000 chars
  receivedAt: Date;
}

type GmailClient = ReturnType<typeof google.gmail>;

export function createGmailClient(): GmailClient {
  const auth = new google.auth.OAuth2(
    config.GMAIL_CLIENT_ID,
    config.GMAIL_CLIENT_SECRET
  );
  auth.setCredentials({ refresh_token: config.GMAIL_REFRESH_TOKEN });
  return google.gmail({ version: 'v1', auth });
}

export async function listNewMessageIds(gmail: GmailClient, since: Date): Promise<string[]> {
  const afterSeconds = Math.floor(since.getTime() / 1000);
  const ids: string[] = [];
  let pageToken: string | undefined;

  do {
    const res = await gmail.users.messages.list({
      userId: 'me',
      q: `after:${afterSeconds}`,
      maxResults: 50,
      ...(pageToken && { pageToken }),
    });

    const messages = res.data.messages ?? [];
    for (const m of messages) {
      if (m.id) ids.push(m.id);
    }

    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return ids;
}

export async function fetchMessage(gmail: GmailClient, messageId: string): Promise<EmailMessage> {
  const res = await gmail.users.messages.get({
    userId: 'me',
    id: messageId,
    format: 'full',
  });

  const payload = res.data.payload ?? {};
  const headers = payload.headers ?? [];

  const getHeader = (name: string) =>
    headers.find(h => h.name?.toLowerCase() === name.toLowerCase())?.value ?? '';

  const subject = getHeader('Subject');
  const fromRaw = getHeader('From');
  const toRaw = getHeader('To');
  const ccRaw = getHeader('Cc');

  const fromAddresses = extractEmails(fromRaw);
  const toAddresses = extractEmails(toRaw);
  const ccAddresses = extractEmails(ccRaw);

  const allAddresses = Array.from(
    new Set([...fromAddresses, ...toAddresses, ...ccAddresses].map(e => e.toLowerCase()))
  );

  const internalDate = res.data.internalDate ?? '0';
  const receivedAt = new Date(parseInt(internalDate, 10));

  const bodyText = extractBody(payload).slice(0, 2000);

  return { id: messageId, subject, fromAddresses, toAddresses, ccAddresses, allAddresses, bodyText, receivedAt };
}

function extractEmails(header: string): string[] {
  const matches = header.match(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g);
  return matches ?? [];
}

type GmailPart = NonNullable<ReturnType<typeof google.gmail>['users']['messages']> extends { get: (...args: unknown[]) => Promise<{ data: infer T }> } ? T : never;

function extractBody(payload: { mimeType?: string | null; body?: { data?: string | null } | null; parts?: unknown[] | null }): string {
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64(payload.body.data);
  }

  if (payload.mimeType === 'text/html' && payload.body?.data) {
    return stripHtml(decodeBase64(payload.body.data));
  }

  if (payload.parts && Array.isArray(payload.parts)) {
    // Prefer text/plain parts first
    for (const part of payload.parts) {
      const p = part as typeof payload;
      if (p.mimeType === 'text/plain') {
        const text = extractBody(p);
        if (text) return text;
      }
    }
    // Fall back to html or recurse into multipart
    for (const part of payload.parts) {
      const text = extractBody(part as typeof payload);
      if (text) return text;
    }
  }

  return '';
}

function decodeBase64(data: string): string {
  return Buffer.from(data, 'base64').toString('utf-8');
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
