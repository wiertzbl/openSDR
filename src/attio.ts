import axios, { AxiosError } from 'axios';
import { config } from './config.js';

const ATTIO_BASE = 'https://api.attio.com/v2';

const client = axios.create({
  baseURL: ATTIO_BASE,
  headers: {
    Authorization: `Bearer ${config.ATTIO_API_KEY}`,
    'Content-Type': 'application/json',
  },
});

// Retry once on 429
client.interceptors.response.use(undefined, async (err: AxiosError) => {
  if (err.response?.status === 429 && err.config) {
    await new Promise(r => setTimeout(r, 1000));
    return client.request(err.config);
  }
  return Promise.reject(err);
});

export interface AttioPerson {
  record_id: string;
}

export interface AttioDeal {
  record_id: string;
  name: string;
  currentStage: string;   // title, e.g. "Discovery"
  currentStageId: string; // UUID
}

type AttioRecord = {
  id: { record_id: string };
  values: Record<string, unknown>;
};

// Loaded once at startup by loadDealStages()
let stageMap: Map<string, string> = new Map(); // title → status_id
let stageIdToTitle: Map<string, string> = new Map(); // status_id → title

export async function loadDealStages(): Promise<Map<string, string>> {
  const res = await client.get<{
    data: { config: { statuses: { title: string; id: { status_id: string } }[] } };
  }>(`/objects/${config.ATTIO_DEAL_OBJECT}/attributes/${config.ATTIO_STAGE_ATTRIBUTE}`);

  const statuses = res.data.data.config.statuses;
  stageMap = new Map(statuses.map(s => [s.title, s.id.status_id]));
  stageIdToTitle = new Map(statuses.map(s => [s.id.status_id, s.title]));

  return stageMap;
}

export function getStageTitles(): string[] {
  return Array.from(stageMap.keys());
}

export async function findPersonByEmail(email: string): Promise<AttioPerson | null> {
  const res = await client.post<{ data: AttioRecord[] }>(
    '/objects/people/records/query',
    { filter: { email_addresses: { '$eq': email } }, limit: 1 }
  );
  const record = res.data.data[0];
  if (!record) return null;
  return { record_id: record.id.record_id };
}

export async function findDealsByPerson(personRecordId: string): Promise<AttioDeal[]> {
  const res = await client.post<{ data: AttioRecord[] }>(
    `/objects/${config.ATTIO_DEAL_OBJECT}/records/query`,
    {
      filter: {
        associated_people: {
          '$record_reference': {
            target_object: 'people',
            target_record_id: personRecordId,
          },
        },
      },
    }
  );

  return res.data.data.map(record => {
    const stageValue = record.values[config.ATTIO_STAGE_ATTRIBUTE] as { status_id?: string; title?: string }[] | null;
    const statusId = stageValue?.[0]?.status_id ?? '';
    const title = stageIdToTitle.get(statusId) ?? stageValue?.[0]?.title ?? '';
    const nameValue = record.values['name'] as { value?: string }[] | null;
    const name = nameValue?.[0]?.value ?? 'Unknown deal';
    return {
      record_id: record.id.record_id,
      name,
      currentStage: title,
      currentStageId: statusId,
    };
  });
}

export async function updateDealStage(dealRecordId: string, stageTitle: string): Promise<void> {
  const statusId = stageMap.get(stageTitle);
  if (!statusId) throw new Error(`Unknown stage title: "${stageTitle}"`);

  await client.patch(`/objects/${config.ATTIO_DEAL_OBJECT}/records/${dealRecordId}`, {
    data: {
      values: {
        [config.ATTIO_STAGE_ATTRIBUTE]: { status_id: statusId },
      },
    },
  });
}

export async function addDealNote(dealRecordId: string, title: string, body: string): Promise<void> {
  await client.post('/notes', {
    data: {
      parent_object: config.ATTIO_DEAL_OBJECT,
      parent_record_id: dealRecordId,
      title,
      content_plaintext: body,
    },
  });
}
