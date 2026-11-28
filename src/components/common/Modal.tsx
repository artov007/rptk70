import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
export function Modal({title,onClose,children,width='760px'}:{title:string;onClose:()=>void;children:ReactNode;width?:string}) {
  useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose()};document.addEventListener('keydown',onKey);const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',onKey);document.body.style.overflow=old}},[onClose]);
  return createPortal(<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><div role="dialog" aria-modal="true" aria-label={title} className="modal animate-pop-in" style={{maxWidth:width}}><div className="flex items-center justify-between gap-3 mb-5"><h2 className="section-title">{title}</h2><button className="btn btn-ghost px-2" aria-label="Закрыть окно" onClick={onClose}><X size={20}/></button></div>{children}</div></div>,document.body);
}
