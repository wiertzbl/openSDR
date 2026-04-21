import { config } from './config.js';
import express from 'express';
import cron from 'node-cron';
import { runScreener } from './screener.js';

const app = express();

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'email-deal-screener', timestamp: new Date().toISOString() });
});

app.post('/run-now', (_req, res) => {
  res.json({ ok: true, message: 'Screener triggered' });
  runScreener().catch(err =>
    console.error(JSON.stringify({ event: 'manual_run_error', error: (err as Error).message }))
  );
});

app.listen(config.PORT, () => {
  console.log(JSON.stringify({ event: 'server_started', port: config.PORT, cron: config.CRON_SCHEDULE }));
});

cron.schedule(config.CRON_SCHEDULE, () => {
  console.log(JSON.stringify({ event: 'cron_fired', timestamp: new Date().toISOString() }));
  runScreener().catch(err =>
    console.error(JSON.stringify({ event: 'cron_error', error: (err as Error).message }))
  );
});
