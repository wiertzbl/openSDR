import Anthropic from '@anthropic-ai/sdk';
import { config, type Confidence } from './config.js';

export interface StageRecommendation {
  suggested_stage: string | null;
  confidence: Confidence;
  reasoning: string;
}

const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are a CRM assistant. Your job is to analyze business emails and determine whether a sales deal's stage should be updated in the CRM.

When analyzing an email, consider:
- Does the email signal a meaningful change in the deal's progress?
- Does it confirm a next step, agreement, rejection, or stall?
- Routine check-ins, forwards, or ambiguous messages should return no change.

Stage progression (typical flow):
Not Contacted → Discovery → Proposal → Negotiations → Verbal Commit → Closed Won
Side paths: On Hold (paused), Closed Lost (rejected), Done (post-sale completed)

Be conservative: only recommend a stage change when the email clearly signals a transition.
You must call the record_stage_recommendation tool with your analysis.`;

export async function analyzeEmailForStageUpdate(params: {
  emailSubject: string;
  emailBody: string;
  senderEmail: string;
  currentStage: string;
  allStages: string[];
}): Promise<StageRecommendation> {
  const { emailSubject, emailBody, senderEmail, currentStage, allStages } = params;

  const tool: Anthropic.Tool = {
    name: 'record_stage_recommendation',
    description: 'Record your stage change recommendation for this deal',
    input_schema: {
      type: 'object' as const,
      properties: {
        suggested_stage: {
          type: 'string',
          description: 'The recommended new stage title, or "NO_CHANGE" if no change is needed',
          enum: [...allStages, 'NO_CHANGE'],
        },
        confidence: {
          type: 'string',
          enum: ['high', 'medium', 'low'],
          description: 'Confidence level in this recommendation',
        },
        reasoning: {
          type: 'string',
          description: 'Brief explanation of why you recommend this stage (or why no change)',
        },
      },
      required: ['suggested_stage', 'confidence', 'reasoning'],
    },
  };

  const response = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 512,
    system: [
      {
        type: 'text',
        text: SYSTEM_PROMPT,
        cache_control: { type: 'ephemeral' },
      },
    ],
    tools: [tool],
    tool_choice: { type: 'any' },
    messages: [
      {
        role: 'user',
        content: `Analyze this email and determine if the deal stage should be updated.

Current deal stage: ${currentStage}
Available stages: ${allStages.join(', ')}

--- Email ---
From: ${senderEmail}
Subject: ${emailSubject}

${emailBody}
--- End Email ---

Call record_stage_recommendation with your analysis.`,
      },
    ],
  });

  const toolUse = response.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');

  if (!toolUse) {
    return { suggested_stage: null, confidence: 'low', reasoning: 'No tool call returned by model' };
  }

  const input = toolUse.input as { suggested_stage: string; confidence: Confidence; reasoning: string };

  return {
    suggested_stage: input.suggested_stage === 'NO_CHANGE' ? null : input.suggested_stage,
    confidence: input.confidence,
    reasoning: input.reasoning,
  };
}
