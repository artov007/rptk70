export type LessonStage = 'after_explanation' | 'after_practice' | 'end_of_lesson';

export type ReflectionGoal = 'emotional' | 'content' | 'process' | 'result' | 'difficulty';

export type FormType =
  | 'traffic_light'
  | 'sentence_completion'
  | 'multi_field'
  | 'exit_ticket'
  | 'scale_with_reason'
  | 'pmi'
  | 'mini_demo';

export type SessionStatus = 'active' | 'closed';
export type ParticipantStatus = 'connected' | 'answered';
export type TrafficChoice = 'green' | 'yellow' | 'red';

export interface TemplateField {
  key: string;
  label: string;
  required?: boolean;
  isDifficulty?: boolean;
  placeholder?: string;
  badge?: string;
  tone?: 'blue' | 'emerald' | 'rose' | 'amber' | 'slate' | string;
}

export interface ReflectionTemplate {
  template_id: string;
  title: string;
  form_type: FormType;
  goal: ReflectionGoal;
  prompt_text: string;
  fields_json: string;
  fields: TemplateField[];
}

export type TemplateInput = Omit<ReflectionTemplate, 'fields_json'> & {
  fields_json?: string;
};

export interface ReflectionSession {
  session_id: string;
  template_id: string;
  lesson_name: string;
  lesson_stage: LessonStage;
  goal: ReflectionGoal;
  is_anonymous: boolean;
  timer_minutes: number;
  status: SessionStatus;
  created_at: string;
  custom_prompt_text: string;
  custom_fields_json: string;
  deadline_at: string | null;
  paused_remaining_seconds: number | null;
  is_paused?: boolean;
  remaining_seconds?: number;
}

export interface CreateSessionInput {
  template_id: string;
  lesson_name: string;
  lesson_stage: LessonStage;
  goal: ReflectionGoal;
  is_anonymous: boolean;
  timer_minutes: number;
  custom_prompt_text?: string;
  custom_fields_json?: string;
  custom_fields?: TemplateField[];
}

export interface Participant {
  participant_id: string;
  session_id: string;
  display_name: string;
  status: ParticipantStatus;
  joined_at: string;
}

export interface ResponseAnswers {
  choice?: TrafficChoice;
  comment?: string;
  rating?: number;
  reason?: string;
  prefix?: string;
  text?: string;
  fields?: Record<string, string>;
  ready?: boolean;
  checked?: boolean;
}

export interface ReflectionResponse {
  response_id: string;
  session_id: string;
  participant_id: string;
  display_name: string;
  answers_json: string;
  answers: ResponseAnswers;
  submitted_at: string;
}

export interface SessionBundle {
  session: ReflectionSession;
  template: ReflectionTemplate;
}

export interface SessionLive extends SessionBundle {
  participants: Participant[];
  responses: ReflectionResponse[];
  serverTime: string;
}

export interface SessionSummary extends ReflectionSession {
  template_title: string;
  form_type: FormType;
  participants_count: number;
  responses_count: number;
}

export interface PingInfo {
  service: string;
  version: string;
  spreadsheetName: string;
  serverTime: string;
}

/** Parse Sheet JSON values and tolerate already-parsed values from the demo backend. */
export function safeParseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  if (typeof value === 'object') return value as T;
  return fallback;
}

export function parseTemplateFields(value: unknown): TemplateField[] {
  const parsed = safeParseJson<unknown>(value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (field): field is TemplateField =>
      typeof field === 'object' &&
      field !== null &&
      typeof field.key === 'string' &&
      typeof field.label === 'string',
  );
}

export function parseAnswers(value: unknown): ResponseAnswers {
  const parsed = safeParseJson<unknown>(value, {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const data = parsed as Record<string, unknown>;
  const result: ResponseAnswers = {};
  if (data.choice === 'green' || data.choice === 'yellow' || data.choice === 'red') result.choice = data.choice;
  if (typeof data.comment === 'string') result.comment = data.comment;
  if (typeof data.rating === 'number' && Number.isFinite(data.rating)) result.rating = data.rating;
  if (typeof data.reason === 'string') result.reason = data.reason;
  if (typeof data.prefix === 'string') result.prefix = data.prefix;
  if (typeof data.text === 'string') result.text = data.text;
  if (typeof data.ready === 'boolean') result.ready = data.ready;
  if (typeof data.checked === 'boolean') result.checked = data.checked;
  if (data.fields && typeof data.fields === 'object' && !Array.isArray(data.fields)) {
    result.fields = Object.fromEntries(
      Object.entries(data.fields).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    );
  }
  return result;
}
