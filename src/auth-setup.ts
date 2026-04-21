/**
 * One-time OAuth2 setup script.
 * Run: npm run auth-setup
 *
 * Starts a local server on port 3099, opens the Google authorization URL,
 * exchanges the auth code for tokens, and prints the refresh_token.
 * Add the printed value as GMAIL_REFRESH_TOKEN in your .env file.
 *
 * Prerequisites:
 * 1. Create a Google Cloud project at https://console.cloud.google.com
 * 2. Enable the Gmail API
 * 3. Create OAuth2 credentials (Desktop app or Web app)
 * 4. Add http://localhost:3099/oauth2callback as an authorized redirect URI
 * 5. Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in your .env file
 */

import dotenv from 'dotenv';
dotenv.config();

import http from 'http';
import { URL } from 'url';
import { google } from 'googleapis';

const CLIENT_ID = process.env['GMAIL_CLIENT_ID'];
const CLIENT_SECRET = process.env['GMAIL_CLIENT_SECRET'];
const REDIRECT_URI = 'http://localhost:3099/oauth2callback';
const SCOPES = ['https://www.googleapis.com/auth/gmail.readonly'];

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Error: GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET must be set in your .env file.');
  process.exit(1);
}

async function runAuthSetup(): Promise<void> {
  const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // forces refresh_token to be returned even if previously authorized
    scope: SCOPES,
  });

  console.log('\n=== Gmail OAuth2 Setup ===\n');
  console.log('Open this URL in your browser to authorize access:\n');
  console.log(authUrl);
  console.log('\nWaiting for authorization...\n');

  const code = await waitForAuthCode();

  const { tokens } = await oauth2Client.getToken(code);

  if (!tokens.refresh_token) {
    console.error(
      '\nError: No refresh_token received. This can happen if the account was already authorized.\n' +
      'To force a new refresh_token:\n' +
      '1. Visit https://myaccount.google.com/permissions\n' +
      '2. Revoke access for your application\n' +
      '3. Run this script again\n'
    );
    process.exit(1);
  }

  console.log('\n=== Success! ===\n');
  console.log('Add this to your .env file:\n');
  console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}\n`);
}

function waitForAuthCode(): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (!req.url) return;

      try {
        const url = new URL(req.url, `http://localhost:3099`);
        if (url.pathname !== '/oauth2callback') return;

        const code = url.searchParams.get('code');
        const error = url.searchParams.get('error');

        if (error) {
          res.writeHead(400);
          res.end(`Authorization denied: ${error}`);
          server.close();
          reject(new Error(`Authorization denied: ${error}`));
          return;
        }

        if (!code) {
          res.writeHead(400);
          res.end('Missing authorization code');
          server.close();
          reject(new Error('Missing authorization code'));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<h2>Authorization successful!</h2><p>You can close this tab and return to the terminal.</p>');
        server.close();
        resolve(code);
      } catch (err) {
        server.close();
        reject(err);
      }
    });

    server.listen(3099, () => {
      // server is ready
    });

    server.on('error', reject);
  });
}

runAuthSetup().catch(err => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
