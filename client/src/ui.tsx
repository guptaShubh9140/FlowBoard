import { useEffect, useRef, type ReactNode } from 'react'
import { X, LayoutGrid } from 'lucide-react'

export function Brand() {
  return <strong className="brand"><span className="brand-mark"><LayoutGrid size={20} strokeWidth={2.6}/></span>FlowBoard<span className="brand-period">.</span></strong>
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name.trim().split(/ +/).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?'
  return <span className="avatar" title={name} style={{ width: size, height: size }}>{initials}</span>
}

export function Dialog({ title, children, onClose, wide = false }: {
  title: string; children: ReactNode; onClose: () => void; wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className={'modal' + (wide ? ' modal-wide' : '')}
    onCancel={event => { event.preventDefault(); onClose() }} aria-label={title}>
    <div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>
    <div className="modal-body">{children}</div>
  </dialog>
}

export function ErrorNotice({ message }: { message: string }) {
  return message ? <p className="error-notice" role="alert">{message}</p> : null
}

