import { useEffect, useState } from 'react';
import { Archive, CircleHelp, Database, LayoutDashboard, LogOut, Menu, PlusCircle, Settings, Shapes } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { Toast, type ToastMessage } from '../common/Toast';
import QuickLauncher from './QuickLauncher';
import LiveDashboard from './LiveDashboard';
import ArchiveView from './ArchiveView';
import TemplatesManager from './TemplatesManager';
import SettingsPanel from './SettingsPanel';
import { api } from '../../services/api';
import { isGasConfigured } from '../../services/storage';
import type { ReflectionTemplate } from '../../types/reflection';

type Tab = 'launch'|'live'|'archive'|'templates'|'settings';
const tabs = [
  {id:'launch',label:'Запуск',icon:PlusCircle},
  {id:'live',label:'Живая сессия',icon:LayoutDashboard},
  {id:'archive',label:'Архив',icon:Archive},
  {id:'templates',label:'Шаблоны',icon:Shapes},
  {id:'settings',label:'Настройки',icon:Settings},
] as const;
export default function AdminLayout({ pin, onLogout }:{pin:string;onLogout:()=>void}) {
  const [tab,setTab] = useState<Tab>('launch');
  const [templates,setTemplates] = useState<ReflectionTemplate[]>([]);
  const [activeId,setActiveId] = useState(localStorage.getItem('Reflect_Codex_active_session')||'');
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [toast,setToast] = useState<ToastMessage|null>(null);
  const [refreshKey,setRefreshKey] = useState(0);
  const [menuOpen,setMenuOpen] = useState(false);
  const configured = isGasConfigured();
  function notify(type:ToastMessage['type'],text:string){const id=Date.now();setToast({id,type,text});window.setTimeout(()=>setToast(t=>t?.id===id?null:t),4500)}
  useEffect(()=>{let alive=true;setLoading(true);api.getTemplates(pin).then(v=>{if(alive){setTemplates(v);setError('')}}).catch(e=>{if(alive)setError(e instanceof Error?e.message:'Не удалось загрузить шаблоны')}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false}},[pin,refreshKey]);
  function navigate(next:Tab){setTab(next);setMenuOpen(false)}
  function onCreated(id:string){setActiveId(id);localStorage.setItem('Reflect_Codex_active_session',id);setTab('live');notify('success',`Сессия ${id} запущена`)}
  function onSessionClosed(){setRefreshKey(v=>v+1);notify('info','Сессия завершена и сохранена в архиве')}
  return <div className="app-shell">
    <header className="sticky top-0 z-30 bg-white border-b border-[#d7dee7] no-print">
      <div className="max-w-[1500px] mx-auto px-4 sm:px-6 xl:px-8 min-h-[68px] flex items-center gap-4 justify-between">
        <div className="shrink-0"><BrandLogo variant="sm" showName/></div>
        <nav aria-label="Основная навигация" className="hidden lg:flex items-center gap-1 whitespace-nowrap">{tabs.map(({id,label,icon:Icon})=><button key={id} onClick={()=>navigate(id)} aria-current={tab===id?'page':undefined} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold ${tab===id?'bg-[#eaf2ff] text-[#123a70]':'text-[#475569] hover:bg-[#f4f6f8]'}`}><Icon size={18}/>{label}{id==='live'&&activeId&&<span className="w-2 h-2 rounded-full bg-emerald-500 animate-gentle-pulse"/>}</button>)}</nav>
        <div className="flex items-center gap-2 shrink-0"><button onClick={()=>navigate('settings')} title="Открыть настройки" className="badge badge-blue hide-until-sm"><Database size={15}/>{configured?'Google Sheets':'Демо'}</button><button className="btn btn-ghost hide-until-sm" onClick={onLogout}><LogOut size={17}/>Выход</button><button className="btn btn-ghost show-until-sm px-2" aria-label="Открыть меню" onClick={()=>setMenuOpen(v=>!v)}><Menu size={21}/></button></div>
      </div>
      <nav aria-label="Навигация по разделам" className={`lg:hidden max-w-[1500px] mx-auto px-3 sm:px-6 pb-2 flex flex-wrap items-center gap-1 ${menuOpen?'':'max-sm:hidden'}`}>{tabs.map(({id,label,icon:Icon})=><button key={id} onClick={()=>navigate(id)} aria-current={tab===id?'page':undefined} className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-semibold ${tab===id?'bg-[#eaf2ff] text-[#123a70]':'text-[#475569]'}`}><Icon size={16}/>{label}</button>)}<button className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-[#475569]" onClick={onLogout}><LogOut size={16}/>Выход</button></nav>
    </header>
    <main className="max-w-[1500px] mx-auto p-4 sm:p-6 xl:p-8">
      {error&&<div role="alert" className="panel px-5 py-4 mb-5 text-rose-700 flex gap-3 items-center"><CircleHelp size={19}/><span>{error}</span><button className="btn btn-outline ml-auto" onClick={()=>setRefreshKey(v=>v+1)}>Повторить</button></div>}
      {tab==='launch'&&<QuickLauncher pin={pin} templates={templates} loading={loading} onCreated={onCreated} notify={notify}/>}
      {tab==='live'&&(activeId?<LiveDashboard key={activeId} pin={pin} sessionId={activeId} onClosed={onSessionClosed} notify={notify}/>:<div className="panel panel-pad text-center py-16 circuit"><LayoutDashboard size={40} className="mx-auto text-[#1756a9]"/><h1 className="section-title mt-4">Пока нет активной сессии</h1><p className="muted mt-2">Выберите форму рефлексии и покажите студентам QR-код.</p><button className="btn btn-primary mt-6" onClick={()=>navigate('launch')}>Запустить рефлексию</button></div>)}
      {tab==='archive'&&<ArchiveView pin={pin} key={refreshKey} onOpenLive={id=>{setActiveId(id);localStorage.setItem('Reflect_Codex_active_session',id);navigate('live')}} notify={notify}/>}
      {tab==='templates'&&<TemplatesManager pin={pin} templates={templates} onChanged={()=>setRefreshKey(v=>v+1)} notify={notify}/>}
      {tab==='settings'&&<SettingsPanel pin={pin} notify={notify}/>}
    </main>
    <Toast message={toast} onClose={()=>setToast(null)}/>
  </div>;
}
