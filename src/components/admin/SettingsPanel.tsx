import { useState } from 'react';
import { CircleCheck, Database, Eye, EyeOff, Link2, LockKeyhole, PlugZap, Save } from 'lucide-react';
import { api } from '../../services/api';
import { DEMO_PIN, GAS_URL_STORAGE_KEY, clearAdminPin, getGasUrl, isGasConfigured, isManagedConnection, setDemoMode, setGasUrl } from '../../services/storage';
import type { ToastMessage } from '../common/Toast';

export default function SettingsPanel({pin,notify}:{pin:string;notify:(type:ToastMessage['type'],text:string)=>void}){
  const managed=isManagedConnection();
  const [url,setUrl]=useState(managed?'':localStorage.getItem(GAS_URL_STORAGE_KEY)||getGasUrl());const [demo,setDemo]=useState(!isGasConfigured());const [busy,setBusy]=useState(false);const [ping,setPing]=useState('');const [newPin,setNewPin]=useState('');const [showPin,setShowPin]=useState(false);
  function applyMode(nextDemo:boolean){
    try {
      if (nextDemo) {
        setDemoMode(true);
      } else if (managed) {
        setDemoMode(false);
      } else if (url.trim()) {
        setGasUrl(url.trim());
      } else {
        setDemoMode(false);
        if (!isGasConfigured()) {
          setDemoMode(true);
          throw new Error('Сначала укажите и сохраните URL Google Apps Script.');
        }
      }
      clearAdminPin();
      setDemo(nextDemo);
      notify('info',nextDemo?'Демо-режим включён. Войдите снова.':'Режим Google Sheets включён. Войдите снова.');
      window.setTimeout(()=>window.location.reload(),500);
    } catch(e) {
      notify('error',e instanceof Error?e.message:'Не удалось переключить режим.');
    }
  }
  function saveUrl(){
    try {
      setGasUrl(url.trim());
      clearAdminPin();
      const configured = isGasConfigured();
      setDemo(!configured);
      notify('success',configured?'Адрес сохранён. Войдите с PIN от Google Sheets.':'Демо-режим включён. Войдите с его PIN.');
      window.setTimeout(()=>window.location.reload(),500);
    } catch(e) {
      notify('error',e instanceof Error?e.message:'Неверный URL Google Apps Script.');
    }
  }
  async function test(){setBusy(true);setPing('');try{const r=await api.ping();setPing(`Подключено: ${r.spreadsheetName||r.service}`);notify('success','Соединение работает')}catch(e){notify('error',e instanceof Error?e.message:'Подключение не удалось')}finally{setBusy(false)}}
  async function changePin(){if(newPin.length<4||newPin.length>12){notify('error','Новый PIN должен содержать от 4 до 12 символов');return}setBusy(true);try{await api.updatePin(pin,newPin);setNewPin('');clearAdminPin();notify('success','PIN изменён. Войдите с новым кодом.');window.setTimeout(()=>window.location.reload(),500)}catch(e){notify('error',e instanceof Error?e.message:'Не удалось изменить PIN')}finally{setBusy(false)}}
  return <div className="space-y-6 max-w-[900px] animate-fade-slide"><div><span className="eyebrow">Конфигурация</span><h1 className="page-title mt-2">Настройки</h1><p className="muted mt-2">Подключите таблицу и управляйте доступом к панели.</p></div><section className="panel panel-pad"><div className="flex gap-3 items-start"><div className="w-11 h-11 bg-[#eaf2ff] text-[#1756a9] rounded-xl grid place-items-center"><Database size={24}/></div><div><h2 className="section-title">Хранилище данных</h2><p className="muted text-sm mt-1">Сейчас: {demo?'локальный демо-режим':'Google Sheets'}</p></div></div>{!managed && <div className="grid sm:grid-cols-2 gap-3 mt-6"><button className="choice-card p-4" aria-pressed={demo} onClick={()=>{if(!demo)applyMode(true)}}><strong className="block text-[#123a70]">Демо-режим</strong><span className="text-sm muted block mt-1">Все ответы в одном браузере. Для тестирования интерфейса.</span></button><button className="choice-card p-4" aria-pressed={!demo} onClick={()=>{if(demo)applyMode(false)}}><strong className="block text-[#123a70]">Google Sheets</strong><span className="text-sm muted block mt-1">Общие ответы с телефонов студентов.</span></button></div>}{managed ? <div className="mt-6 soft-panel p-4"><p className="text-sm muted">Адрес Google Apps Script задан при публикации сайта и одинаков для всех устройств.</p></div> : <div className="mt-6"><label className="field-label" htmlFor="settings-url">URL Google Apps Script Web App</label><div className="flex flex-col sm:flex-row gap-2"><input id="settings-url" className="input flex-1" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec"/><button className="btn btn-primary shrink-0" onClick={saveUrl}><Save size={17}/>Сохранить</button></div><p className="text-xs muted mt-2">Опубликованный адрес заканчивается на /exec. Не вставляйте PIN в URL.</p></div>}<div className="flex flex-wrap items-center gap-3 mt-5"><button className="btn btn-outline" disabled={busy||demo} onClick={()=>void test()}><PlugZap size={17}/>{busy?'Проверка…':'Проверить подключение'}</button>{ping&&<span className="text-sm text-emerald-700 flex gap-1 items-center"><CircleCheck size={16}/>{ping}</span>}</div></section><section className="panel panel-pad"><div className="flex gap-3 items-center"><div className="w-11 h-11 bg-[#eaf2ff] text-[#1756a9] rounded-xl grid place-items-center"><LockKeyhole size={23}/></div><h2 className="section-title">PIN-код</h2></div><p className="muted text-sm mt-4">{!managed && <>Начальный тестовый PIN демо-режима: {DEMO_PIN}. После смены введите новый PIN. </>}Для Google Sheets задайте ADMIN_PIN в Script Properties после установки скрипта.</p><div className="mt-5 max-w-[430px]"><label className="field-label" htmlFor="new-pin">Новый PIN-код (4–12 символов)</label><div className="relative"><input id="new-pin" className="input pr-12" value={newPin} onChange={e=>setNewPin(e.target.value)} maxLength={12} minLength={4} type={showPin?'text':'password'} autoComplete="new-password"/><button type="button" aria-label={showPin?'Скрыть PIN':'Показать PIN'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#475569]" onClick={()=>setShowPin(v=>!v)}>{showPin?<EyeOff size={19}/>:<Eye size={19}/>}</button></div><button className="btn btn-secondary mt-3" disabled={busy||newPin.length<4} onClick={()=>void changePin()}><Link2 size={17}/>Сменить PIN</button></div></section></div>;
}
