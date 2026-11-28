import { useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, RotateCcw, UserRound, ArrowRight, WifiOff, LockKeyhole } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import StudentFormRenderer from './StudentFormRenderer';
import { api } from '../../services/api';
import { getStudentName, getStudentSessionState, setStudentName, setStudentSessionState } from '../../services/storage';
import { ReflectionApiError } from '../../services/gasApi';
import type { ReflectionSession, ReflectionTemplate, Participant, ResponseAnswers } from '../../types/reflection';

type Flow = 'loading'|'join'|'form'|'done'|'closed'|'not_found'|'error';
const joinsInFlight = new Map<string, Promise<Participant>>();

function isClosedError(error: unknown): boolean {
  return (error instanceof ReflectionApiError && error.code === 'SESSION_CLOSED') ||
    (error instanceof Error && /закрыт|завершен|истек|время|expired/iu.test(error.message));
}

function storedState(sessionId: string) {
  const current = getStudentSessionState(sessionId);
  if (current) return current;
  // Migrate the key used by the first version of the student screen.
  try {
    const legacy = JSON.parse(localStorage.getItem(`Reflect_Codex_student_${sessionId}`) || 'null') as { participant_id?: string; submitted?: boolean } | null;
    if (legacy?.participant_id) return setStudentSessionState(sessionId, legacy);
  } catch { /* Invalid legacy data is ignored. */ }
  return null;
}

function newCandidateId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function candidateFor(sessionId: string): string {
  const existing = storedState(sessionId)?.participant_id;
  if (existing) return existing;
  const candidate = newCandidateId();
  setStudentSessionState(sessionId, { participant_id: candidate, submitted: false });
  return candidate;
}

function joinOnce(sessionId: string, displayName: string, candidateId: string): Promise<Participant> {
  const key = `${sessionId}:${candidateId}`;
  const existing = joinsInFlight.get(key);
  if (existing) return existing;
  const request = api.joinSession(sessionId, displayName, candidateId);
  joinsInFlight.set(key, request);
  void request.finally(() => { if (joinsInFlight.get(key) === request) joinsInFlight.delete(key); }).catch(() => undefined);
  return request;
}

export default function StudentPage({ sessionId }: { sessionId:string }) {
  const [flow,setFlow] = useState<Flow>('loading');
  const [session,setSession] = useState<ReflectionSession|null>(null);
  const [template,setTemplate] = useState<ReflectionTemplate|null>(null);
  const [participant,setParticipant] = useState<Participant|null>(null);
  const [first,setFirst] = useState(''); const [last,setLast] = useState('');
  const [busy,setBusy] = useState(false); const [error,setError] = useState('');
  useEffect(()=>{ const parts=getStudentName().split(' '); setFirst(parts[0]||''); setLast(parts.slice(1).join(' ')); },[]);
  useEffect(()=>{
    let active = true;
    (async () => {
      try {
        const data = await api.getSession(sessionId);
        if (!active) return;
        if (!data) { setFlow('not_found'); return; }
        setSession(data.session);
        setTemplate(data.template);
        const old = storedState(sessionId);
        if (old?.submitted) { setFlow('done'); return; }
        if (data.session.status === 'closed') { setFlow('closed'); return; }
        if (!data.session.is_anonymous && !old?.participant_id) { setFlow('join'); return; }
        const name = data.session.is_anonymous ? '' : getStudentName();
        if (!data.session.is_anonymous && !name) { setFlow('join'); return; }
        const person = await joinOnce(sessionId, name, candidateFor(sessionId));
        if (!active) return;
        setStudentSessionState(sessionId, { participant_id: person.participant_id, submitted: person.status === 'answered' });
        setParticipant(person);
        setFlow(person.status === 'answered' ? 'done' : 'form');
      } catch (err) {
        if (!active) return;
        if (isClosedError(err)) setFlow('closed');
        else { setError(err instanceof Error ? err.message : 'Нет соединения с сервером.'); setFlow('error'); }
      }
    })();
    return () => { active = false; };
  },[sessionId]);
  async function join(e:React.FormEvent){
    e.preventDefault();
    if (!first.trim() || !last.trim()) return;
    setBusy(true); setError('');
    try {
      const name = `${first.trim()} ${last.trim()}`.slice(0,80);
      setStudentName(name);
      const person = await joinOnce(sessionId, name, candidateFor(sessionId));
      setParticipant(person);
      setStudentSessionState(sessionId, { participant_id: person.participant_id, submitted: person.status === 'answered' });
      setFlow(person.status === 'answered' ? 'done' : 'form');
    } catch (err) {
      if (isClosedError(err)) setFlow('closed');
      else setError(err instanceof Error ? err.message : 'Не удалось подключиться.');
    } finally { setBusy(false); }
  }
  async function submit(answers:ResponseAnswers){
    if (!participant) return;
    setBusy(true); setError('');
    try {
      await api.submitResponse(sessionId,participant.participant_id,answers);
      setStudentSessionState(sessionId, { participant_id: participant.participant_id, submitted: true });
      setFlow('done');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Не удалось отправить ответ.';
      if (isClosedError(err)) setFlow('closed');
      else if (/повтор|уже|duplicate/iu.test(message)) {
        setStudentSessionState(sessionId, { participant_id: participant.participant_id, submitted: true });
        setFlow('done');
      } else setError(message);
    } finally { setBusy(false); }
  }
  const retry=()=>window.location.reload();
  return <div className="min-h-screen bg-[#f4f6f8] px-4 py-5 sm:py-8"><div className="max-w-[580px] mx-auto"><header className="flex items-center justify-between gap-3 mb-5"><BrandLogo variant="sm" showName/><span className="badge badge-blue">Код {sessionId}</span></header><main className="panel panel-pad sm:p-8 animate-fade-slide">
    {flow==='loading'&&<div className="py-14 text-center text-[#475569]">Загружаем форму рефлексии…</div>}
    {flow==='join'&&<><span className="eyebrow">Подключение к сессии</span><h1 className="section-title mt-3">Как вас зовут?</h1><p className="muted text-sm mt-2">{session?.lesson_name}</p><form onSubmit={join} className="space-y-5 mt-7"><div><label className="field-label" htmlFor="first">Имя</label><input id="first" className="input min-h-[52px]" value={first} maxLength={50} onChange={e=>setFirst(e.target.value)} autoComplete="given-name" required/></div><div><label className="field-label" htmlFor="last">Фамилия</label><input id="last" className="input min-h-[52px]" value={last} maxLength={50} onChange={e=>setLast(e.target.value)} autoComplete="family-name" required/></div>{error&&<p role="alert" className="text-rose-700 text-sm">{error}</p>}<button className="btn btn-primary w-full min-h-[56px] text-base" disabled={busy}><UserRound size={20}/>{busy?'Подключаем…':'Подключиться'}<ArrowRight size={18}/></button></form></>}
    {flow==='form'&&template&&<><div className="flex items-center gap-2 mb-6 text-xs text-[#64748b]"><span className="badge badge-green"><CheckCircle2 size={13}/>Подключено</span><span className="truncate">{session?.lesson_name}</span></div><StudentFormRenderer template={template} busy={busy} onSubmit={submit}/>{error&&<p role="alert" className="text-rose-700 text-sm mt-4">{error}</p>}</>}
    {flow==='done'&&<StateIcon icon={<CheckCircle2 size={32}/>} title={template?.form_type==='mini_demo'?'Вы в очереди на демонстрацию!':'Спасибо, ответ принят!'} text="Ваш ответ сохранён. Эту страницу можно закрыть." tone="green"/>}
    {flow==='closed'&&<StateIcon icon={<LockKeyhole size={32}/>} title="Рефлексия завершена" text="Преподаватель закрыл приём ответов."/>}
    {flow==='not_found'&&<StateIcon icon={<CircleAlert size={32}/>} title="Сессия не найдена" text="Проверьте ссылку или попросите преподавателя показать новый QR-код."/>}
    {flow==='error'&&<StateIcon icon={<WifiOff size={32}/>} title="Нет соединения" text={error||'Проверьте интернет и попробуйте ещё раз.'} action={<button className="btn btn-secondary mt-5" onClick={retry}><RotateCcw size={17}/>Повторить</button>}/>}
  </main><p className="text-center text-xs text-[#94a3b8] mt-5">Reflect_Codex · Быстрая рефлексия</p></div></div>;
}
function StateIcon({icon,title,text,tone='blue',action}:{icon:React.ReactNode;title:string;text:string;tone?:'blue'|'green';action?:React.ReactNode}){return <div className="text-center py-10"><div className={`w-16 h-16 rounded-2xl mx-auto grid place-items-center ${tone==='green'?'bg-emerald-50 text-emerald-700':'bg-[#eaf2ff] text-[#1756a9]'}`}>{icon}</div><h1 className="section-title mt-5">{title}</h1><p className="muted mt-3 max-w-sm mx-auto">{text}</p>{action}</div>}
