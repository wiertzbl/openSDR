import { config, type Confidence } from './config.js';
import { readLastProcessedAt, writeLastProcessedAt } from './state.js';
import { createGmailClient, listNewMessageIds, fetchMessage } from './gmail.js';
import {
  loadDealStages,
  getStageTitles,
  findPersonByEmail,
  findDealsByPerson,
  updateDealStage,
  addDealNote,
  type AttioDeal,
} from './attio.js';
import { analyzeEmailForStageUpdate } from './claude.js';

const CONFIDENCE_RANK: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };

function meetsThreshold(confidence: Confidence, min: Confidence): boolean {
  return CONFIDENCE_RANK[confidence] >= CONFIDENCE_RANK[min];
}

function isInternalAddress(email: string): boolean {
  if (email.toLowerCase() === config.GMAIL_USER_EMAIL.toLowerCase()) return true;
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  return config.INTERNAL_DOMAINS.includes(domain);
}

function log(obj: Record<string, unknown>): void {
  console.log(JSON.stringify({ ts: new Date().toISOString(), ...obj }));
}

export async function runScreener(): Promise<void> {
  const runStartedAt = new Date();

  // Load current deal stages from Attio at the start of each run
  await loadDealStages();
  const allStages = getStageTitles();

  const lastProcessedAt = readLastProcessedAt();
  log({ event: 'run_start', since: lastProcessedAt.toISOString() });

  const gmail = createGmailClient();
  const messageIds = await listNewMessageIds(gmail, lastProcessedAt);
  log({ event: 'fetch_complete', count: messageIds.length });

  let dealsEvaluated = 0;
  let updatesMade = 0;

  for (const messageId of messageIds) {
    try {
      const message = await fetchMessage(gmail, messageId);
      const externalAddresses = message.allAddresses.filter(addr => !isInternalAddress(addr));

      if (externalAddresses.length === 0) continue;

      // Collect all deal matches, deduplicating by record_id
      const dealMap = new Map<string, { deal: AttioDeal; senderEmail: string }>();

      for (const address of externalAddresses) {
        try {
          const person = await findPersonByEmail(address);
          if (!person) {
            log({ event: 'no_person', email: address });
            continue;
          }

          const deals = await findDealsByPerson(person.record_id);
          if (deals.length === 0) {
            log({ event: 'no_deals', email: address });
            continue;
          }

          for (const deal of deals) {
            if (!dealMap.has(deal.record_id)) {
              dealMap.set(deal.record_id, { deal, senderEmail: address });
            }
          }
        } catch (err) {
          log({ event: 'error', stage: 'attio_lookup', email: address, error: (err as Error).message });
        }
      }

      for (const { deal, senderEmail } of dealMap.values()) {
        dealsEvaluated++;

        let recommendation;
        try {
          recommendation = await analyzeEmailForStageUpdate({
            emailSubject: message.subject,
            emailBody: message.bodyText,
            senderEmail,
            currentStage: deal.currentStage,
            allStages,
          });
        } catch (err) {
          log({ event: 'error', stage: 'claude', deal: deal.name, error: (err as Error).message });
          continue;
        }

        log({
          event: 'recommendation',
          deal: deal.name,
          currentStage: deal.currentStage,
          suggestedStage: recommendation.suggested_stage,
          confidence: recommendation.confidence,
          reasoning: recommendation.reasoning,
        });

        if (!recommendation.suggested_stage) continue;
        if (recommendation.suggested_stage === deal.currentStage) continue;
        if (!meetsThreshold(recommendation.confidence, config.MIN_CONFIDENCE)) {
          log({ event: 'skipped_low_confidence', deal: deal.name, confidence: recommendation.confidence });
          continue;
        }

        try {
          await updateDealStage(deal.record_id, recommendation.suggested_stage);

          const noteTitle = `AI: ${deal.currentStage} → ${recommendation.suggested_stage} (${recommendation.confidence})`;
          const noteBody = [
            `AI Deal Stage Update — ${message.subject}`,
            '',
            `Email from: ${senderEmail}`,
            `Email received: ${message.receivedAt.toISOString()}`,
            '',
            `Previous stage: ${deal.currentStage}`,
            `New stage: ${recommendation.suggested_stage}`,
            `Confidence: ${recommendation.confidence}`,
            '',
            'Reasoning:',
            recommendation.reasoning,
            '',
            '---',
            'This change was made automatically by email-deal-screener.',
          ].join('\n');

          await addDealNote(deal.record_id, noteTitle, noteBody);

          updatesMade++;
          log({
            event: 'stage_updated',
            deal: deal.name,
            from: deal.currentStage,
            to: recommendation.suggested_stage,
            confidence: recommendation.confidence,
          });
        } catch (err) {
          log({ event: 'error', stage: 'attio_update', deal: deal.name, error: (err as Error).message });
        }
      }
    } catch (err) {
      log({ event: 'error', stage: 'gmail_fetch', messageId, error: (err as Error).message });
    }
  }

  writeLastProcessedAt(runStartedAt);
  log({ event: 'run_complete', emails: messageIds.length, dealsEvaluated, updatesMade });
}

const isMain = process.argv[1]?.endsWith('screener.ts') || process.argv[1]?.endsWith('screener.js');
if (isMain) {
  runScreener().catch(err => {
    console.error('Fatal:', err);
    process.exit(1);
  });
}
