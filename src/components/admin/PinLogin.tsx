import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Settings2, ArrowRight, Database, CircleAlert } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { api } from '../../services/api';
import { DEMO_PIN, getGasUrl, setGasUrl, isGasConfigured, isManagedConnection } from '../../services/storage';

export default function PinLogin({ onLogin }: { onLogin: (pin: string) => void }) {
  const managed = isManagedConnection();
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [url, setUrl] = useState(managed ? '' : getGasUrl());
  const [showSetup, setShowSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const configured = isGasConfigured();

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      if (await api.verifyPin(pin.trim())) onLogin(pin.trim());
      else setError('Неверный PIN-код. Проверьте ввод и попробуйте ещё раз.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Не удалось проверить PIN-код.'); }
    finally { setBusy(false); }
  }

  function saveUrl() {
    try {
      setGasUrl(url.trim());
      setShowSetup(false); setError('');
      window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Неверный URL Google Apps Script.');
    }
  }

  return <main className="min-h-screen grid lg:grid-cols-[1fr_1fr] bg-white">
    <section className="order-2 lg:order-1 bg-[#f4f6f8] circuit px-6 sm:px-12 lg:px-16 py-12 flex flex-col justify-between min-h-[360px] lg:min-h-screen">
      <div><span className="eyebrow">Платформа для преподавателя</span><h2 className="mt-5 text-3xl sm:text-4xl font-bold tracking-tight text-black max-w-[580px] leading-tight">Рефлексия, которая помогает увидеть, что поняли студенты</h2><p className="mt-5 text-[#475569] max-w-[530px] leading-relaxed">Запустите вопрос за минуту, покажите QR-код на экране и наблюдайте ответы группы в реальном времени.</p></div>
      <div className="grid sm:grid-cols-3 gap-4 mt-10 max-w-[620px]">
        {[['01','Выберите форму'],['02','Покажите QR-код'],['03','Обсудите ответы']].map(([n,t]) => <div key={n} className="border-t border-[#cad5e2] pt-3"><span className="text-[#1756a9] text-xs font-bold">{n}</span><div className="mt-2 font-semibold text-sm text-[#123a70]">{t}</div></div>)}
      </div>
    </section>
    <section className="order-1 lg:order-2 px-6 py-12 sm:px-12 lg:px-20 flex items-center justify-center">
      <div className="w-full max-w-[430px] animate-fade-slide">
        <BrandLogo variant="lg" className="mb-4" />
        <h1 className="page-title">Reflect_Codex</h1>
        <p className="mt-2 text-[#64748b]">Панель преподавателя</p>
        <div className="mt-9 flex items-center gap-2 text-xs font-bold text-[#123a70] bg-[#eaf2ff] border border-[#c6d9f4] rounded-full px-3 py-2 w-fit"><Database size={15}/>{configured ? 'Режим Google Sheets' : 'Локальный демо-режим'}</div>
        <form className="mt-7" onSubmit={submit}>
          <label className="field-label" htmlFor="pin">PIN-код администратора</label>
          <div className="relative"><input id="pin" className="input pr-12" type={showPin ? 'text' : 'password'} value={pin} onChange={e=>setPin(e.target.value)} autoComplete="current-password" placeholder="Введите PIN-код" minLength={4} maxLength={12} required /><button type="button" aria-label={showPin?'Скрыть PIN':'Показать PIN'} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#475569]" onClick={()=>setShowPin(v=>!v)}>{showPin?<EyeOff size={20}/>:<Eye size={20}/>}</button></div>
          {!configured && <p className="text-xs text-[#64748b] mt-2">Начальный тестовый PIN: <strong className="text-[#123a70]">{DEMO_PIN}</strong> (если меняли его в настройках, введите новый)</p>}
          {error && <div role="alert" className="mt-4 flex gap-2 text-sm text-rose-700"><CircleAlert size={18} className="shrink-0"/>{error}</div>}
          <button className="btn btn-primary w-full mt-6 min-h-12" disabled={busy}><LockKeyhole size={18}/>{busy?'Проверка…':'Войти в панель'}<ArrowRight size={17}/></button>
        </form>
        <div className="mt-7 border-t border-[#d7dee7] pt-5">{managed && <p className="text-sm muted">Адрес Google Apps Script задан при публикации сайта для всех устройств.</p>}{!managed && <button type="button" className="btn btn-ghost px-0" onClick={()=>setShowSetup(v=>!v)}><Settings2 size={17}/>Настроить Google Sheets</button>}
          {!managed && showSetup && <div className="mt-3 soft-panel p-4"><label className="field-label" htmlFor="gas-url">URL опубликованного Google Apps Script</label><input id="gas-url" className="input" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" /><p className="text-xs text-[#64748b] mt-2">Оставьте поле пустым для демонстрации на этом компьютере.</p><button type="button" className="btn btn-secondary mt-3" onClick={saveUrl} disabled={busy}>Сохранить настройку</button></div>}
        </div>
      </div>
    </section>
  </main>;
}
