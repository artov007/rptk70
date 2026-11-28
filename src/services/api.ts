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
import { demoApi, simulateStudentActivity as simulateDemoStudent } from './demoApi';
import { gasApi } from './gasApi';
import { isGasConfigured } from './storage';

export interface ReflectionApi {
  ping(): Promise<PingInfo>;
  verifyPin(pin: string): Promise<boolean>;
  updatePin(pin: string, newPin: string): Promise<void>;
  getTemplates(pin: string): Promise<ReflectionTemplate[]>;
  saveTemplate(pin: string, template: TemplateInput): Promise<ReflectionTemplate>;
  deleteTemplate(pin: string, templateId: string): Promise<void>;
  createSession(pin: string, input: CreateSessionInput): Promise<SessionBundle>;
  getSession(sessionId: string): Promise<SessionBundle | null>;
  getSessionLive(pin: string, sessionId: string): Promise<SessionLive>;
  getSessions(pin: string): Promise<SessionSummary[]>;
  joinSession(sessionId: string, displayName: string, existingId?: string): Promise<Participant>;
  submitResponse(sessionId: string, participantId: string, answers: ResponseAnswers): Promise<ReflectionResponse>;
  closeSession(pin: string, sessionId: string): Promise<ReflectionSession>;
  reopenSession(pin: string, sessionId: string): Promise<ReflectionSession>;
  pauseSession(pin: string, sessionId: string): Promise<ReflectionSession>;
  extendSession(pin: string, sessionId: string): Promise<ReflectionSession>;
  toggleResponseCheck(pin: string, responseId: string, checked: boolean): Promise<ReflectionResponse>;
}

function backend(): ReflectionApi {
  return isGasConfigured() ? gasApi : demoApi;
}

export const api: ReflectionApi = {
  ping: () => backend().ping(),
  verifyPin: (pin) => backend().verifyPin(pin),
  updatePin: (pin, newPin) => backend().updatePin(pin, newPin),
  getTemplates: (pin) => backend().getTemplates(pin),
  saveTemplate: (pin, template) => backend().saveTemplate(pin, template),
  deleteTemplate: (pin, templateId) => backend().deleteTemplate(pin, templateId),
  createSession: (pin, input) => backend().createSession(pin, input),
  getSession: (sessionId) => backend().getSession(sessionId),
  getSessionLive: (pin, sessionId) => backend().getSessionLive(pin, sessionId),
  getSessions: (pin) => backend().getSessions(pin),
  joinSession: (sessionId, displayName, existingId) => backend().joinSession(sessionId, displayName, existingId),
  submitResponse: (sessionId, participantId, answers) => backend().submitResponse(sessionId, participantId, answers),
  closeSession: (pin, sessionId) => backend().closeSession(pin, sessionId),
  reopenSession: (pin, sessionId) => backend().reopenSession(pin, sessionId),
  pauseSession: (pin, sessionId) => backend().pauseSession(pin, sessionId),
  extendSession: (pin, sessionId) => backend().extendSession(pin, sessionId),
  toggleResponseCheck: (pin, responseId, checked) => backend().toggleResponseCheck(pin, responseId, checked),
};

export async function simulateStudentActivity(sessionId: string): Promise<Participant> {
  if (isGasConfigured()) throw new Error('Тестовый студент доступен только в демо-режиме.');
  return simulateDemoStudent(sessionId);
}
