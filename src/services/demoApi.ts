import { DEFAULT_TEMPLATES } from '../data/defaultTemplates';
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
import { parseAnswers, parseTemplateFields, safeParseJson } from '../types/reflection';
import { DEMO_DB_STORAGE_KEY, DEMO_PIN } from './storage';

interface DemoDb {
  version: 1;
  pin: string;
  templates: ReflectionTemplate[];
  sessions: ReflectionSession[];
  participants: Participant[];
  responses: ReflectionResponse[];
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let memoryDb: DemoDb | null = null;

function randomBytes(length: number): Uint8Array {
  if (!globalThis.crypto?.getRandomValues) throw new Error('Браузер не поддерживает безопасную генерацию идентификаторов.');
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

function randomId(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = randomBytes(16);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function participantIdFromCandidate(value?: string): string | null {
  if (!value) return null;
  const uuid = value.toLowerCase().match(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  if (uuid) return `p_${value.replaceAll('-', '').toLowerCase()}`;
  return /^p_[0-9a-f]{32}$/.test(value) ? value : null;
}

function randomCode(db: DemoDb): string {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const code = Array.from(randomBytes(6), (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
    if (!db.sessions.some((session) => session.session_id === code)) return code;
  }
  throw new Error('Не удалось создать уникальный код сессии. Попробуйте ещё раз.');
}

function cloneTemplate(template: ReflectionTemplate): ReflectionTemplate {
  const fields = parseTemplateFields(template.fields);
  return { ...template, fields, fields_json: JSON.stringify(fields) };
}

function makeSeed(): DemoDb {
  const created = new Date(Date.now() - 86_400_000).toISOString();
  const archiveSession: ReflectionSession = {
    session_id: 'DEMO01',
    template_id: 'tpl_exit_ticket',
    lesson_name: 'ИС-21 · Права доступа NTFS',
    lesson_stage: 'after_practice',
    goal: 'result',
    is_anonymous: false,
    timer_minutes: 3,
    status: 'closed',
    created_at: created,
    custom_prompt_text: '',
    custom_fields_json: '',
    deadline_at: new Date(Date.parse(created) + 180_000).toISOString(),
    paused_remaining_seconds: null,
  };
  const names = ['Айдана Садыкова', 'Данияр Ермеков', 'Алина Ким', 'Руслан Касымов'];
  const samples: ResponseAnswers[] = [
    { fields: { can_do: 'Могу настроить чтение и запись для группы пользователей.', difficulty: 'Путался в различии между «Изменение» и «Полный доступ».' } },
    { fields: { can_do: 'Могу открыть свойства папки и назначить права NTFS.', difficulty: 'Не сразу нашёл вкладку «Безопасность».' } },
    { fields: { can_do: 'Могу проверить наследование разрешений для вложенной папки.', difficulty: 'Хочу ещё потренироваться отключать наследование.' } },
    { fields: { can_do: 'Могу выдать группе только право чтения.', difficulty: 'Трудностей не возникло.' } },
  ];
  const participants: Participant[] = names.map((name, index) => ({
    participant_id: `demo-participant-${index + 1}`,
    session_id: 'DEMO01',
    display_name: name,
    status: 'answered',
    joined_at: new Date(Date.parse(created) + (index + 1) * 15_000).toISOString(),
  }));
  const responses: ReflectionResponse[] = participants.map((person, index) => ({
    response_id: `demo-response-${index + 1}`,
    session_id: 'DEMO01',
    participant_id: person.participant_id,
    display_name: person.display_name,
    answers: samples[index],
    answers_json: JSON.stringify(samples[index]),
    submitted_at: new Date(Date.parse(created) + (index + 1) * 27_000).toISOString(),
  }));
  return { version: 1, pin: DEMO_PIN, templates: DEFAULT_TEMPLATES.map(cloneTemplate), sessions: [archiveSession], participants, responses };
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function writeDb(db: DemoDb): void {
  memoryDb = db;
  storage()?.setItem(DEMO_DB_STORAGE_KEY, JSON.stringify(db));
}

function readDb(): DemoDb {
  const raw = storage()?.getItem(DEMO_DB_STORAGE_KEY);
  const parsed = safeParseJson<Partial<DemoDb> | null>(raw, null);
  if (
    parsed?.version === 1 &&
    Array.isArray(parsed.templates) &&
    Array.isArray(parsed.sessions) &&
    Array.isArray(parsed.participants) &&
    Array.isArray(parsed.responses)
  ) {
    const db = parsed as DemoDb;
    db.pin ||= DEMO_PIN;
    memoryDb = db;
    return db;
  }
  if (memoryDb) return memoryDb;
  const db = makeSeed();
  writeDb(db);
  return db;
}

function requirePin(db: DemoDb, pin: string): void {
  if (pin !== db.pin) throw new Error('Неверный PIN-код.');
}

function updateExpiry(db: DemoDb): void {
  const now = Date.now();
  let changed = false;
  for (const item of db.sessions) {
    if (item.status !== 'active' || item.paused_remaining_seconds !== null) continue;
    if (item.deadline_at && Date.parse(item.deadline_at) <= now) {
      item.status = 'closed';
      changed = true;
    }
  }
  if (changed) writeDb(db);
}

function decorateSession(session: ReflectionSession): ReflectionSession {
  const remaining = session.status === 'closed'
    ? 0
    : session.paused_remaining_seconds !== null
      ? session.paused_remaining_seconds
      : Math.max(0, Math.ceil((Date.parse(session.deadline_at ?? '') - Date.now()) / 1000) || 0);
  return { ...session, is_paused: session.paused_remaining_seconds !== null, remaining_seconds: remaining };
}

function findSession(db: DemoDb, sessionId: string): ReflectionSession {
  updateExpiry(db);
  const session = db.sessions.find((item) => item.session_id === sessionId);
  if (!session) throw new Error('Сессия не найдена.');
  return session;
}

function effectiveTemplate(db: DemoDb, session: ReflectionSession): ReflectionTemplate {
  const source = db.templates.find((item) => item.template_id === session.template_id);
  if (!source) throw new Error('Шаблон сессии не найден.');
  const fields = session.custom_fields_json ? parseTemplateFields(session.custom_fields_json) : parseTemplateFields(source.fields);
  return {
    ...source,
    prompt_text: session.custom_prompt_text || source.prompt_text,
    fields,
    fields_json: JSON.stringify(fields),
  };
}

function bundle(db: DemoDb, session: ReflectionSession): SessionBundle {
  return { session: decorateSession(session), template: effectiveTemplate(db, session) };
}

function cleanText(value: unknown, max = 2000): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function cleanAnswers(input: ResponseAnswers, template: ReflectionTemplate): ResponseAnswers {
  const answers = parseAnswers(input);
  const clean: ResponseAnswers = {};
  if (answers.choice) clean.choice = answers.choice;
  if (typeof answers.rating === 'number' && Number.isInteger(answers.rating) && answers.rating >= 1 && answers.rating <= 5) {
    clean.rating = answers.rating;
  }
  if (answers.comment) clean.comment = cleanText(answers.comment);
  if (answers.reason) clean.reason = cleanText(answers.reason);
  if (answers.prefix) clean.prefix = cleanText(answers.prefix, 300);
  if (answers.text) clean.text = cleanText(answers.text);
  if (answers.fields) {
    clean.fields = {};
    for (const [key, value] of Object.entries(answers.fields)) clean.fields[key.slice(0, 80)] = cleanText(value);
  }
  if (template.form_type === 'mini_demo') clean.ready = true;
  const fields = clean.fields ?? {};
  const requiredTextFieldMissing = template.fields
    .filter((field) => field.required)
    .some((field) => !fields[field.key]);
  const missing =
    (template.form_type === 'traffic_light' && !clean.choice) ||
    (template.form_type === 'scale_with_reason' && !clean.rating) ||
    ((template.form_type === 'sentence_completion' || template.form_type === 'mini_demo') && !clean.text) ||
    ((template.form_type === 'multi_field' || template.form_type === 'exit_ticket') && requiredTextFieldMissing) ||
    (template.form_type === 'pmi' && !Object.values(fields).some(Boolean));
  if (missing) throw new Error('Заполните обязательные поля перед отправкой.');
  return clean;
}

function sampleAnswers(template: ReflectionTemplate): ResponseAnswers {
  switch (template.form_type) {
    case 'traffic_light': return { choice: 'yellow', comment: 'Основное понял, но на одном шаге нужна подсказка.' };
    case 'sentence_completion': return { prefix: template.prompt_text, text: 'разобраться в новой теме и применить знания на практике.' };
    case 'multi_field': return { fields: { facts: 'Запомнил три ключевых шага выполнения задания.', questions: 'Как проверить результат и исправить ошибку?', skill: 'Хочу потренировать самостоятельную проверку.' } };
    case 'exit_ticket': return { fields: { can_do: 'Теперь могу выполнить основное задание самостоятельно.', difficulty: 'Сложность возникла на этапе проверки результата.' } };
    case 'scale_with_reason': return { rating: 4, reason: 'Уверен в основных шагах, но хочу ещё немного практики.' };
    case 'pmi': return { fields: { plus: 'Полезно было попробовать самому.', minus: 'Не сразу нашёл нужную настройку.', interesting: 'Хочу узнать, как ускорить этот процесс.' } };
    case 'mini_demo': return { text: 'Покажу порядок действий и назову ключевой параметр.', ready: true };
  }
}

export const demoApi = {
  async ping(): Promise<PingInfo> {
    readDb();
    return { service: 'Reflect_Codex', version: '1.0.0', spreadsheetName: 'Локальный демо-режим', serverTime: new Date().toISOString() };
  },

  async verifyPin(pin: string): Promise<boolean> {
    return readDb().pin === pin;
  },

  async updatePin(pin: string, newPin: string): Promise<void> {
    const db = readDb();
    requirePin(db, pin);
    if (newPin.length < 4 || newPin.length > 12) throw new Error('Новый PIN должен содержать от 4 до 12 символов.');
    db.pin = newPin;
    writeDb(db);
  },

  async getTemplates(pin: string): Promise<ReflectionTemplate[]> {
    const db = readDb();
    requirePin(db, pin);
    return db.templates.map(cloneTemplate);
  },

  async saveTemplate(pin: string, input: TemplateInput): Promise<ReflectionTemplate> {
    const db = readDb();
    requirePin(db, pin);
    const template: ReflectionTemplate = {
      ...input,
      template_id: input.template_id || `tpl_custom_${randomId().slice(0, 8)}`,
      title: cleanText(input.title, 100),
      prompt_text: cleanText(input.prompt_text, 500),
      fields: parseTemplateFields(input.fields),
      fields_json: JSON.stringify(parseTemplateFields(input.fields)),
    };
    if (!template.title || !template.prompt_text) throw new Error('Укажите название и вопрос шаблона.');
    const existing = db.templates.findIndex((item) => item.template_id === template.template_id);
    if (existing >= 0) db.templates[existing] = template;
    else db.templates.push(template);
    writeDb(db);
    return cloneTemplate(template);
  },

  async deleteTemplate(pin: string, templateId: string): Promise<void> {
    const db = readDb();
    requirePin(db, pin);
    if (DEFAULT_TEMPLATES.some((item) => item.template_id === templateId)) {
      throw new Error('Встроенный шаблон можно изменить, но нельзя удалить.');
    }
    if (db.sessions.some((item) => item.template_id === templateId)) {
      throw new Error('Шаблон используется в истории сессий.');
    }
    db.templates = db.templates.filter((item) => item.template_id !== templateId);
    writeDb(db);
  },

  async createSession(pin: string, input: CreateSessionInput): Promise<SessionBundle> {
    const db = readDb();
    requirePin(db, pin);
    const template = db.templates.find((item) => item.template_id === input.template_id);
    if (!template) throw new Error('Выбранный шаблон не найден.');
    if (!Number.isInteger(input.timer_minutes) || input.timer_minutes < 2 || input.timer_minutes > 5) {
      throw new Error('Выберите таймер от 2 до 5 минут.');
    }
    const lessonName = cleanText(input.lesson_name, 120);
    if (!lessonName) throw new Error('Укажите группу и тему занятия.');
    const now = Date.now();
    const customFields = input.custom_fields ? JSON.stringify(input.custom_fields) : input.custom_fields_json || '';
    const session: ReflectionSession = {
      session_id: randomCode(db),
      template_id: template.template_id,
      lesson_name: lessonName,
      lesson_stage: input.lesson_stage,
      goal: input.goal,
      is_anonymous: input.is_anonymous,
      timer_minutes: input.timer_minutes,
      status: 'active',
      created_at: new Date(now).toISOString(),
      custom_prompt_text: cleanText(input.custom_prompt_text, 500),
      custom_fields_json: customFields,
      deadline_at: new Date(now + input.timer_minutes * 60_000).toISOString(),
      paused_remaining_seconds: null,
    };
    db.sessions.push(session);
    writeDb(db);
    return bundle(db, session);
  },

  async getSession(sessionId: string): Promise<SessionBundle | null> {
    const db = readDb();
    updateExpiry(db);
    const session = db.sessions.find((item) => item.session_id === sessionId);
    return session ? bundle(db, session) : null;
  },

  async getSessionLive(pin: string, sessionId: string): Promise<SessionLive> {
    const db = readDb();
    requirePin(db, pin);
    const session = findSession(db, sessionId);
    return {
      ...bundle(db, session),
      participants: db.participants.filter((item) => item.session_id === sessionId).map((item) => ({ ...item })),
      responses: db.responses.filter((item) => item.session_id === sessionId).map((item) => ({ ...item, answers: parseAnswers(item.answers_json) })),
      serverTime: new Date().toISOString(),
    };
  },

  async getSessions(pin: string): Promise<SessionSummary[]> {
    const db = readDb();
    requirePin(db, pin);
    updateExpiry(db);
    return [...db.sessions]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((session) => {
        const template = db.templates.find((item) => item.template_id === session.template_id);
        return {
          ...decorateSession(session),
          template_title: template?.title ?? 'Удалённый шаблон',
          form_type: template?.form_type ?? 'sentence_completion',
          participants_count: db.participants.filter((item) => item.session_id === session.session_id).length,
          responses_count: db.responses.filter((item) => item.session_id === session.session_id).length,
        };
      });
  },

  async joinSession(sessionId: string, displayName: string, existingId?: string): Promise<Participant> {
    const db = readDb();
    const session = findSession(db, sessionId);
    if (session.status !== 'active') throw new Error('Рефлексия завершена.');
    const candidateId = participantIdFromCandidate(existingId);
    if (existingId) {
      const existing = db.participants.find((item) => item.participant_id === (candidateId ?? existingId));
      if (existing && existing.session_id !== sessionId) throw new Error('Участник не принадлежит этой сессии.');
      if (existing) return { ...existing };
    }
    const name = session.is_anonymous
      ? `Участник #${db.participants.filter((item) => item.session_id === sessionId).length + 1}`
      : cleanText(displayName, 80);
    if (!name) throw new Error('Введите имя и фамилию.');
    const person: Participant = {
      participant_id: candidateId ?? `p_${randomId().replaceAll('-', '')}`,
      session_id: sessionId,
      display_name: name,
      status: 'connected',
      joined_at: new Date().toISOString(),
    };
    db.participants.push(person);
    writeDb(db);
    return { ...person };
  },

  async submitResponse(sessionId: string, participantId: string, input: ResponseAnswers): Promise<ReflectionResponse> {
    const db = readDb();
    const person = db.participants.find((item) => item.session_id === sessionId && item.participant_id === participantId);
    if (!person) throw new Error('Участник не найден в этой сессии.');
    const previous = db.responses.find((item) => item.session_id === sessionId && item.participant_id === participantId);
    if (previous) return { ...previous, answers: parseAnswers(previous.answers_json) };
    const session = findSession(db, sessionId);
    if (session.status !== 'active') throw new Error('Рефлексия завершена.');
    const answers = cleanAnswers(input, effectiveTemplate(db, session));
    const response: ReflectionResponse = {
      response_id: randomId(),
      session_id: sessionId,
      participant_id: participantId,
      display_name: person.display_name,
      answers_json: JSON.stringify(answers),
      answers,
      submitted_at: new Date().toISOString(),
    };
    db.responses.push(response);
    person.status = 'answered';
    writeDb(db);
    return { ...response };
  },

  async closeSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    const db = readDb();
    requirePin(db, pin);
    const session = findSession(db, sessionId);
    session.status = 'closed';
    session.paused_remaining_seconds = null;
    writeDb(db);
    return decorateSession(session);
  },

  async reopenSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    const db = readDb();
    requirePin(db, pin);
    const session = findSession(db, sessionId);
    session.status = 'active';
    session.paused_remaining_seconds = null;
    session.deadline_at = new Date(Date.now() + session.timer_minutes * 60_000).toISOString();
    writeDb(db);
    return decorateSession(session);
  },

  async pauseSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    const db = readDb();
    requirePin(db, pin);
    const session = findSession(db, sessionId);
    if (session.status !== 'active') throw new Error('Завершённую сессию нельзя поставить на паузу.');
    if (session.paused_remaining_seconds === null) {
      session.paused_remaining_seconds = Math.max(0, Math.ceil((Date.parse(session.deadline_at ?? '') - Date.now()) / 1000) || 0);
    } else {
      session.deadline_at = new Date(Date.now() + session.paused_remaining_seconds * 1000).toISOString();
      session.paused_remaining_seconds = null;
    }
    writeDb(db);
    return decorateSession(session);
  },

  async extendSession(pin: string, sessionId: string): Promise<ReflectionSession> {
    const db = readDb();
    requirePin(db, pin);
    const session = findSession(db, sessionId);
    if (session.status !== 'active') throw new Error('Завершённую сессию нельзя продлить.');
    if (session.paused_remaining_seconds !== null) session.paused_remaining_seconds += 60;
    else session.deadline_at = new Date(Date.parse(session.deadline_at ?? '') + 60_000).toISOString();
    writeDb(db);
    return decorateSession(session);
  },

  async toggleResponseCheck(pin: string, responseId: string, checked: boolean): Promise<ReflectionResponse> {
    const db = readDb();
    requirePin(db, pin);
    const response = db.responses.find((item) => item.response_id === responseId);
    if (!response) throw new Error('Ответ не найден.');
    const session = db.sessions.find((item) => item.session_id === response.session_id);
    const template = db.templates.find((item) => item.template_id === session?.template_id);
    if (template?.form_type !== 'mini_demo') throw new Error('Отметка «Проверено» доступна только для мини-демонстрации.');
    response.answers = { ...parseAnswers(response.answers_json), checked };
    response.answers_json = JSON.stringify(response.answers);
    writeDb(db);
    return { ...response };
  },
};

/** Adds a connected student now and submits an answer after 1.8 seconds. */
export async function simulateStudentActivity(sessionId: string): Promise<Participant> {
  const bundle = await demoApi.getSession(sessionId);
  if (!bundle) throw new Error('Сессия не найдена.');
  const count = readDb().participants.filter((item) => item.session_id === sessionId).length + 1;
  const person = await demoApi.joinSession(sessionId, `Тестовый студент ${count}`);
  globalThis.setTimeout(() => {
    void demoApi.submitResponse(sessionId, person.participant_id, sampleAnswers(bundle.template)).catch(() => undefined);
  }, 1800);
  return person;
}
