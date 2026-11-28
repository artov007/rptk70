import { useState } from 'react';
import { ArrowRight, Check, CircleHelp, Gauge, ListOrdered, MessageSquareText, Presentation, Ticket, TrafficCone } from 'lucide-react';
import type { ReflectionTemplate, ResponseAnswers, TemplateField } from '../../types/reflection';

type Props = { template: ReflectionTemplate; onSubmit: (answers: ResponseAnswers) => Promise<void>; busy: boolean };
const colorOptions = [
  { value:'green', title:'Понимаю', desc:'Могу выполнить задание сам', cls:'border-emerald-300 bg-emerald-50 text-emerald-900', dot:'bg-emerald-600' },
  { value:'yellow', title:'Нужна подсказка', desc:'Есть вопросы или затруднения', cls:'border-amber-300 bg-amber-50 text-amber-900', dot:'bg-amber-500' },
  { value:'red', title:'Пока не понимаю', desc:'Нужно объяснить ещё раз', cls:'border-rose-300 bg-rose-50 text-rose-900', dot:'bg-rose-600' },
] as const;
const scaleColors = ['#be123c','#ea580c','#ca8a04','#65a30d','#15803d'];
const formIcons = {traffic_light:TrafficCone,sentence_completion:MessageSquareText,multi_field:ListOrdered,exit_ticket:Ticket,scale_with_reason:Gauge,pmi:CircleHelp,mini_demo:Presentation};

export default function StudentFormRenderer({ template, onSubmit, busy }: Props) {
  const [choice, setChoice] = useState<'green'|'yellow'|'red' | ''>('');
  const [rating, setRating] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [comment, setComment] = useState('');
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState<Record<string,string>>({});
  const Icon = formIcons[template.form_type] || MessageSquareText;
  const formFields = template.fields || [];
  const field = (key:string) => formFields.find(f=>f.key===key);
  const isFieldForm = ['multi_field','exit_ticket','pmi'].includes(template.form_type);

  function validate() {
    if (template.form_type === 'traffic_light') return !!choice;
    if (template.form_type === 'scale_with_reason') return rating !== null;
    if (template.form_type === 'sentence_completion' || template.form_type === 'mini_demo') return !!text.trim();
    if (isFieldForm) return Object.values(fields).some(v=>!!v.trim()) && formFields.filter(f=>f.required).every(f=>!!fields[f.key]?.trim());
    return false;
  }
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault(); if (!validate() || busy) return;
    let answers: ResponseAnswers = {};
    if (template.form_type === 'traffic_light') answers = { choice: choice as 'green'|'yellow'|'red', comment: comment.trim().slice(0,1200) };
    else if (template.form_type === 'scale_with_reason') answers = { rating: rating!, reason: reason.trim().slice(0,1200) };
    else if (template.form_type === 'sentence_completion') answers = { prefix: template.prompt_text, text: text.trim().slice(0,1200) };
    else if (template.form_type === 'mini_demo') answers = { text: text.trim().slice(0,1200), ready: true };
    else answers = { fields: Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.trim().slice(0,1200)])) };
    await onSubmit(answers);
  }
  return <form onSubmit={handleSubmit} className="space-y-6">
    <div><div className="flex gap-3 items-center mb-3"><div className="w-11 h-11 rounded-xl bg-[#eaf2ff] text-[#1756a9] grid place-items-center"><Icon size={24} strokeWidth={1.8}/></div><span className="eyebrow">{template.title}</span></div><h2 className="text-2xl font-bold text-black leading-tight">{template.prompt_text || template.title}</h2></div>
    {template.form_type === 'traffic_light' && <div role="group" aria-label={field('choice')?.label||'Выберите ответ'} className="grid gap-3"><p className="field-label">{field('choice')?.label||'Выберите ответ'}</p>{colorOptions.map(o=><button type="button" key={o.value} aria-pressed={choice===o.value} onClick={()=>setChoice(o.value)} className={`w-full min-h-[72px] rounded-xl border-2 px-4 py-3 text-left flex items-center gap-4 ${o.cls} ${choice===o.value?'ring-2 ring-[#1756a9] ring-offset-1':''}`}><span className={`w-5 h-5 rounded-full shrink-0 ${o.dot}`} aria-hidden/><span className="flex-1"><strong className="block">{o.title}</strong><span className="text-sm">{o.desc}</span></span>{choice===o.value&&<Check size={22}/>}</button>)}<div><label htmlFor="student-comment" className="field-label">{field('comment')?.label||'Комментарий, если хотите'}</label><textarea id="student-comment" className="textarea" maxLength={1200} value={comment} onChange={e=>setComment(e.target.value)} placeholder={field('comment')?.placeholder||'Напишите, что особенно важно…'}/></div></div>}
    {template.form_type === 'scale_with_reason' && <div><p className="field-label">{field('rating')?.label||'Оцените уверенность от 1 до 5'}</p><div className="grid grid-cols-5 gap-2">{[1,2,3,4,5].map((n,i)=><button type="button" key={n} aria-pressed={rating===n} aria-label={`Оценка ${n} из 5`} onClick={()=>setRating(n)} className={`min-h-[60px] rounded-xl border-2 text-xl font-bold ${rating===n?'ring-2 ring-offset-1 ring-[#1756a9]':''}`} style={{color:scaleColors[i],borderColor:scaleColors[i],background:rating===n?'#f0f6ff':'#fff'}}>{n}</button>)}</div><div className="flex justify-between text-xs text-[#64748b] mt-2"><span>Пока не уверен</span><span>Полностью уверен</span></div><label htmlFor="scale-reason" className="field-label mt-6">{field('reason')?.label||'Поясни свою оценку'}</label><textarea id="scale-reason" className="textarea" maxLength={1200} value={reason} onChange={e=>setReason(e.target.value)} placeholder={field('reason')?.placeholder||'Что помогает или мешает быть уверенным?'}/></div>}
    {(template.form_type === 'sentence_completion' || template.form_type === 'mini_demo') && <div><label htmlFor="student-text" className="field-label">{field('text')?.label||(template.form_type==='mini_demo'?'Ключевой параметр или короткий ответ':'Продолжите фразу')}</label><textarea id="student-text" className="textarea min-h-[140px]" maxLength={1200} required value={text} onChange={e=>setText(e.target.value)} placeholder={field('text')?.placeholder||(template.form_type==='mini_demo'?'Что вы покажете?':'Напишите свой ответ…')}/></div>}
    {isFieldForm && <div className="space-y-5">{formFields.map((f:TemplateField)=><div key={f.key}><label className="field-label" htmlFor={`field-${f.key}`}><span className="inline-flex items-center gap-2">{f.badge&&<span className="badge badge-blue">{f.badge}</span>}{f.label}{f.required&&<span className="text-rose-600">*</span>}</span></label><textarea id={`field-${f.key}`} className="textarea" maxLength={1200} required={!!f.required} value={fields[f.key]||''} onChange={e=>setFields(v=>({...v,[f.key]:e.target.value}))} placeholder={f.placeholder||'Напишите ответ…'}/></div>)}</div>}
    <button className="btn btn-primary w-full min-h-[56px] text-base" disabled={!validate()||busy}>{busy?'Отправка…':template.form_type==='mini_demo'?'Готов показать':'Отправить ответ'}<ArrowRight size={20}/></button>
  </form>;
}
