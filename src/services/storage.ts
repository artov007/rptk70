import { safeParseJson } from '../types/reflection';

export const DEMO_PIN = '1234';
export const DEMO_DB_STORAGE_KEY = 'Reflect_Codex_demo_db_v1';
export const STUDENT_NAME_STORAGE_KEY = 'Reflect_Codex_student_name';
export const GAS_URL_STORAGE_KEY = 'Reflect_Codex_gas_url';

const DEMO_MODE_STORAGE_KEY = 'Reflect_Codex_demo_mode';
const ADMIN_PIN_SESSION_KEY = 'Reflect_Codex_admin_pin';
const RECENT_LESSONS_STORAGE_KEY = 'Reflect_Codex_recent_lessons';
const STUDENT_SESSION_PREFIX = 'Reflect_Codex_student_session_';

export interface StudentSessionState {
  participant_id: string;
  submitted: boolean;
}

function local(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function session(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function queryDeploymentId(): string {
  if (typeof window === 'undefined') return '';
  return new URLSearchParams(window.location.search).get('g')?.trim() ?? '';
}

function removeQueryDeploymentId(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('g')) return;
  url.searchParams.delete('g');
  window.history.replaceState(window.history.state, '', url.toString());
}

function getEnvGasUrl(): string {
  return (import.meta.env.VITE_GAS_URL ?? '').trim();
}

function getManagedProxyUrl(): string {
  const configured = (import.meta.env.VITE_API_URL ?? '').trim();
  if (configured === '/api/gas') return configured;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'https:' && parsed.pathname === '/api/gas' &&
        !parsed.username && !parsed.password && !parsed.search && !parsed.hash) {
      return parsed.toString();
    }
  } catch { /* No managed endpoint configured. */ }
  return '';
}

export function isManagedProxy(): boolean {
  return (import.meta.env.VITE_API_URL ?? '').trim() !== '';
}

export function getGasDeploymentId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'script.google.com' || parsed.search || parsed.hash) return null;
    const match = parsed.pathname.match(/^\/macros\/s\/([A-Za-z0-9_-]+)\/exec\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function getGasUrl(): string {
  if (isManagedProxy()) return getManagedProxyUrl();
  const queryId = queryDeploymentId();
  if (queryId && /^[A-Za-z0-9_-]+$/.test(queryId)) {
    return `https://script.google.com/macros/s/${queryId}/exec`;
  }
  if (local()?.getItem(DEMO_MODE_STORAGE_KEY) === 'true') return '';
  const saved = local()?.getItem(GAS_URL_STORAGE_KEY)?.trim();
  return saved || getEnvGasUrl();
}

export function isGasConfigured(): boolean {
  return isManagedProxy() || getGasUrl() !== '';
}

export function setGasUrl(url: string): void {
  if (isManagedProxy()) {
    throw new Error('Адрес сервера задаётся при публикации сайта и одинаков для всех устройств.');
  }
  const clean = url.trim();
  if (!clean) {
    clearGasUrl();
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('Введите полный URL веб-приложения Google Apps Script.');
  }
  const deploymentId = getGasDeploymentId(parsed.toString());
  if (!deploymentId) {
    throw new Error('Нужен опубликованный URL вида https://script.google.com/macros/s/ID/exec — его можно взять в меню «Развернуть» Google Apps Script.');
  }
  local()?.setItem(GAS_URL_STORAGE_KEY, `https://script.google.com/macros/s/${deploymentId}/exec`);
  local()?.removeItem(DEMO_MODE_STORAGE_KEY);
  removeQueryDeploymentId();
}

export function clearGasUrl(): void {
  if (isManagedProxy()) {
    throw new Error('Демо-режим недоступен на опубликованном сайте.');
  }
  local()?.removeItem(GAS_URL_STORAGE_KEY);
  local()?.setItem(DEMO_MODE_STORAGE_KEY, 'true');
  removeQueryDeploymentId();
}

export function setDemoMode(enabled: boolean): void {
  if (isManagedProxy()) {
    throw new Error('Демо-режим недоступен на опубликованном сайте.');
  }
  if (enabled) {
    local()?.setItem(DEMO_MODE_STORAGE_KEY, 'true');
    removeQueryDeploymentId();
  }
  else local()?.removeItem(DEMO_MODE_STORAGE_KEY);
}

export function isDemoMode(): boolean {
  return !isGasConfigured();
}

export function buildStudentSessionUrl(sessionId: string): string {
  if (typeof window === 'undefined') throw new Error('QR-ссылку можно создать только в браузере.');
  const target = new URL(window.location.origin + window.location.pathname);
  target.searchParams.set('session', sessionId);
  if (isManagedProxy()) return target.toString();
  const activeUrl = getGasUrl();
  const envUrl = getEnvGasUrl();
  const queryId = queryDeploymentId();
  if (activeUrl && (queryId || activeUrl !== envUrl)) {
    const deploymentId = getGasDeploymentId(activeUrl);
    if (!deploymentId) {
      throw new Error('Для QR-ссылки нужен стандартный URL Google Apps Script вида https://script.google.com/macros/s/ID/exec.');
    }
    target.searchParams.set('g', deploymentId);
  }
  return target.toString();
}

export function getAdminPin(): string {
  return session()?.getItem(ADMIN_PIN_SESSION_KEY) ?? '';
}

export function setAdminPin(pin: string): void {
  session()?.setItem(ADMIN_PIN_SESSION_KEY, pin);
}

export function clearAdminPin(): void {
  session()?.removeItem(ADMIN_PIN_SESSION_KEY);
}

export function getStudentName(): string {
  return local()?.getItem(STUDENT_NAME_STORAGE_KEY) ?? '';
}

export function setStudentName(name: string): void {
  local()?.setItem(STUDENT_NAME_STORAGE_KEY, name.trim().slice(0, 80));
}

export function getStudentSessionState(sessionId: string): StudentSessionState | null {
  const raw = local()?.getItem(STUDENT_SESSION_PREFIX + sessionId);
  if (!raw) return null;
  const state = safeParseJson<Partial<StudentSessionState>>(raw, {});
  if (typeof state.participant_id !== 'string' || !state.participant_id) return null;
  return { participant_id: state.participant_id, submitted: state.submitted === true };
}

export function setStudentSessionState(sessionId: string, state: Partial<StudentSessionState>): StudentSessionState {
  const existing = getStudentSessionState(sessionId);
  const merged: StudentSessionState = {
    participant_id: state.participant_id ?? existing?.participant_id ?? '',
    submitted: state.submitted ?? existing?.submitted ?? false,
  };
  if (!merged.participant_id) throw new Error('Не задан идентификатор участника.');
  local()?.setItem(STUDENT_SESSION_PREFIX + sessionId, JSON.stringify(merged));
  return merged;
}

export function clearStudentSessionState(sessionId: string): void {
  local()?.removeItem(STUDENT_SESSION_PREFIX + sessionId);
}

export function getRecentLessonNames(): string[] {
  const parsed = safeParseJson<unknown>(local()?.getItem(RECENT_LESSONS_STORAGE_KEY), []);
  return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string').slice(0, 6) : [];
}

export function addRecentLessonName(lessonName: string): string[] {
  const clean = lessonName.trim().slice(0, 120);
  if (!clean) return getRecentLessonNames();
  const values = [clean, ...getRecentLessonNames().filter((item) => item !== clean)].slice(0, 6);
  local()?.setItem(RECENT_LESSONS_STORAGE_KEY, JSON.stringify(values));
  return values;
}
