import type {
  CreateSessionInput,
  Participant,
  PingInfo,
  ReflectionResponse,
  ReflectionSession,
  ReflectionTemplate,
  ResponseAnswers,
  SessionBundle,
  SessionLive,
  SessionSummary,
  TemplateInput,
} from '../types/reflection';
import { parseAnswers, parseTemplateFields } from '../types/reflection';
import { getGasUrl } from './storage';

type JsonRecord = Record<string, unknown>;

export class ReflectionApiError extends Error {
  readonly code: string;
  readonly notFound: boolean;

  constructor(message: string, code = 'api_error', notFound = false) {
    super(message);
    this.name = 'ReflectionApiError';
    this.code = code;
    this.notFound = notFound;
  }
}

function endpoint(): string {
  const url = getGasUrl();
  if (!url) throw new ReflectionApiError('Адрес Google Apps Script не настроен.', 'not_configured');
  return url;
}

async function readJson(response: Response): Promise<JsonRecord> {
  const raw = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ReflectionApiError(
      response.ok
        ? 'Сервер вернул неожиданный ответ. Проверьте URL и доступ к веб-приложению.'
        : `Ошибка HTTP ${response.status}. Проверьте публикацию Google Apps Script.`,
      'invalid_response',
    );
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ReflectionApiError('Сервер вернул неожиданный формат данных.', 'invalid_response');
  }
  const result = data as JsonRecord;
  if (!response.ok || result.ok === false) {
    throw new ReflectionApiError(
      typeof result.message === 'string'
        ? result.message
        : typeof result.error === 'string'
          ? result.error
          : 'Не удалось выполнить запрос. Попробуйте ещё раз.',
      typeof result.code === 'string'
        ? result.code
        : typeof result.error === 'string'
          ? result.error
          : 'api_error',
      result.notFound === true,
    );
  }
  return result;
}

async function getAction(action: string, params: Record<string, string> = {}): Promise<JsonRecord> {
  const url = new URL(endpoint(), window.location.origin);
  url.searchParams.set('action', action);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.searchParams.set('_t', String(Date.now()));
  try {
    // No custom GET headers: Apps Script cannot answer an OPTIONS preflight.
    return await readJson(await fetch(url.toString(), { method: 'GET', redirect: 'follow', cache: 'no-store' }));
  } catch (error) {
    if (error instanceof ReflectionApiError) throw error;
    throw new ReflectionApiError('Нет соединения с сервером. Проверьте интернет и настройки публикации.', 'network');
  }
}

async function postAction(action: string, pin: string, payload: JsonRecord = {}): Promise<JsonRecord> {
  try {
    const response = await fetch(endpoint(), {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, pin, payload }),
    });
    return await readJson(response);
  } catch (error) {
    if (error instanceof ReflectionApiError) throw error;
    throw new ReflectionApiError('Нет соединения с сервером. Проверьте интернет и настройки публикации.', 'network');
  }
}

function record(value: unknown): JsonRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new ReflectionApiError('Сервер вернул неполные данные.', 'invalid_response');
  }
  return value as JsonRecord;
}

function asString(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

function asNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function normalizeTemplate(raw: unknown): ReflectionTemplate {
  const data = record(raw);
  const fields = parseTemplateFields(data.fields ?? data.fields_json);
  return {
    template_id: asString(data.template_id),
    title: asString(data.title),
    form_type: data.form_type as ReflectionTemplate['form_type'],
    goal: data.goal as ReflectionTemplate['goal'],
    prompt_text: asString(data.prompt_text),
    fields_json: typeof data.fields_json === 'string' ? data.fields_json : JSON.stringify(fields),
    fields,
  };
}

function normalizeSession(raw: unknown): ReflectionSession {
  const data = record(raw);
  const paused = data.paused_remaining_seconds === null || data.paused_remaining_seconds === '' || data.paused_remaining_seconds === undefined
    ? null
    : asNumber(data.paused_remaining_seconds);
  return {
    session_id: asString(data.session_id),
    template_id: asString(data.template_id),
    lesson_name: asString(data.lesson_name),
    lesson_stage: data.lesson_stage as ReflectionSession['lesson_stage'],
    goal: data.goal as ReflectionSession['goal'],
    is_anonymous: data.is_anonymous === true || data.is_anonymous === 'true' || data.is_anonymous === 'TRUE',
    timer_minutes: asNumber(data.timer_minutes),
    status: data.status as ReflectionSession['status'],
    created_at: asString(data.created_at),
    custom_prompt_text: asString(data.custom_prompt_text),
    custom_fields_json: asString(data.custom_fields_json),
    deadline_at: data.deadline_at ? asString(data.deadline_at) : null,
    paused_remaining_seconds: paused,
    is_paused: typeof data.is_paused === 'boolean' ? data.is_paused : paused !== null,
    remaining_seconds: asNumber(data.remaining_seconds),
  };
}

function normalizeParticipant(raw: unknown): Participant {
  const data = record(raw);
  return {
    participant_id: asString(data.participant_id),
    session_id: asString(data.session_id),
    display_name: asString(data.display_name),
    status: data.status as Participant['status'],
    joined_at: asString(data.joined_at),
  };
}

function normalizeResponse(raw: unknown): ReflectionResponse {
  const data = record(raw);
  const answers = parseAnswers(data.answers ?? data.answers_json);
  return {
    response_id: asString(data.response_id),
    session_id: asString(data.session_id),
    participant_id: asString(data.participant_id),
    display_name: asString(data.display_name),
    answers_json: typeof data.answers_json === 'string' ? data.answers_json : JSON.stringify(answers),
    answers,
    submitted_at: asString(data.submitted_at),
  };
}

function normalizeBundle(data: JsonRecord): SessionBundle {
  return { session: normalizeSession(data.session), template: normalizeTemplate(data.template) };
}

export const gasApi = {
  async ping(): Promise<PingInfo> {
    const data = await getAction('ping');
    return {
      service: asString(data.service),
      version: asString(data.version),
      spreadsheetName: asString(data.spreadsheetName),
      serverTime: asString(data.serverTime),
    };
  },

  async verifyPin(pin: string): Promise<boolean> {
    const data = await postAction('verifyPin', pin);
    return data.valid === true;
  },

  async updatePin(pin: string, newPin: string): Promise<void> {
    await postAction('updatePin', pin, { newPin });
  },

  async getTemplates(pin: string): Promise<ReflectionTemplate[]> {
    const data = await postAction('getTemplates', pin);
    return Array.isArray(data.templates) ? data.templates.map(normalizeTemplate) : [];
  },

  async saveTemplate(pin: string, template: TemplateInput): Promise<ReflectionTemplate> {
    const data = await postAction('saveTemplate', pin, {
      template: { ...template, fields_json: JSON.stringify(template.fields) },
    });
    return normalizeTemplate(data.template);
  },

  async deleteTemplate(pin: string, templateId: string): Promise<void> {
    await postAction('deleteTemplate', pin, { template_id: templateId });
  },

  async createSession(pin: string, input: CreateSessionInput): Promise<SessionBundle> {
    const { custom_fields, ...rest } = input;
    const payload: JsonRecord = { ...rest };
    if (custom_fields) payload.custom_fields_json = JSON.stringify(custom_fields);
    return normalizeBundle(await postAction('createSession', pin, payload));
  },

  async getSession(sessionId: string): Promise<SessionBundle | null> {
    try {
      return normalizeBundle(await getAction('getSession', { session_id: sessionId }));
    } catch (error) {
      if (error instanceof ReflectionApiError && error.notFound) return null;
      throw error;
    }
  },

  async getSessionLive(pin: string, sessionId: string): Promise<SessionLive> {
    const data = await postAction('getSessionLive', pin, { session_id: sessionId });
    return {
      ...normalizeBundle(data),
      participants: Array.isArray(data.participants) ? data.participants.map(normalizeParticipant) : [],
      responses: Array.isArray(data.responses) ? data.responses.map(normalizeResponse) : [],
      serverTime: asString(data.serverTime),
    };
  },

  async getSessions(pin: string): Promise<SessionSummary[]> {
    const data = await postAction('getSessions', pin);
    if (!Array.isArray(data.sessions)) return [];
    return data.sessions.map((raw) => {
      const source = record(raw);
      return {
        ...normalizeSession(source),
        template_title: asString(source.template_title),
        form_type: source.form_type as SessionSummary['form_type'],
        participants_count: asNumber(source.participants_count),
        responses_count: asNumber(source.responses_count),
      };
    });
  },

  async joinSession(sessionId: string, displayName: string, existingId?: string): Promise<Participant> {
    const data = await postAction('joinSession', '', {
      session_id: sessionId,
      display_name: displayName,
      participant_id: existingId ?? '',
    });
    return normalizeParticipant(data.participant);
  },

  async submitResponse(sessionId: string, participantId: string, answers: ResponseAnswers): Promise<ReflectionResponse> {
    const data = await postAction('submitResponse', '', {
      session_id: sessionId,
      participant_id: participantId,
      answers,
    });
    return normalizeResponse(data.response);
  },

  async closeSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    return normalizeSession((await postAction('closeSession', pin, { session_id: sessionId })).session);
  },

  async reopenSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    return normalizeSession((await postAction('reopenSession', pin, { session_id: sessionId })).session);
  },

  async pauseSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    return normalizeSession((await postAction('pauseSession', pin, { session_id: sessionId })).session);
  },

  async extendSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    return normalizeSession((await postAction('extendSession', pin, { session_id: sessionId, minutes: 1 })).session);
  },

  async toggleResponseCheck(pin: string, responseId: string, checked: boolean): Promise<ReflectionResponse> {
    const data = await postAction('toggleResponseCheck', pin, { response_id: responseId, checked });
    return normalizeResponse(data.response);
  },
};
