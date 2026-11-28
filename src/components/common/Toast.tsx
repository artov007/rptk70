import { createPortal } from 'react-dom';
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
export type ToastMessage = { id: number; type: 'success' | 'error' | 'info'; text: string };
export function Toast({ message, onClose }: { message: ToastMessage | null; onClose: () => void }) {
  if (!message) return null;
  const Icon = message.type === 'success' ? CheckCircle2 : message.type === 'error' ? CircleAlert : Info;
  return createPortal(<div role="status" className="fixed bottom-5 right-5 z-[70] max-w-sm w-[calc(100%-40px)] panel px-4 py-3 shadow-lg flex gap-3 items-start animate-pop-in">
    <Icon className={message.type === 'error' ? 'text-rose-600' : 'text-[#1756a9]'} size={20} />
    <span className="text-sm flex-1">{message.text}</span><button className="text-slate-500" aria-label="Закрыть уведомление" onClick={onClose}><X size={18}/></button>
  </div>, document.body);
}
