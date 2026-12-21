import { useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { Bell, Check, MessageCircle, UserRound } from 'lucide-react'
import { origin, request } from './api'
import { ErrorNotice } from './ui'

type Inbox = { notifications: { id: string; kind: string; task: { title: string }; readAt: string | null; createdAt: string }[]; unreadCount: number; hasMore: boolean }

export default function Notifications({ token }: { token: string }) {
  const [inbox, setInbox] = useState<Inbox>()
  const [open, setOpen] = useState(false)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  useEffect(() => {
    const socket = io(origin, { auth: { token } })
    const refresh = () => setRevision(n => n + 1)
    socket.on('connect', refresh)
    socket.on('notifications:changed', refresh)
    // Restore counts after missed events or a temporary Redis outage.
    const timer = setInterval(refresh, 30000)
    return () => { clearInterval(timer); socket.disconnect() }
  }, [token])
  useEffect(() => {
    let active = true
    request<Inbox>('/notifications?page=' + page, token).then(data => {
      if (active) { setInbox(data); setError('') }
    }).catch(err => { if (active) setError(err.message) })
    return () => { active = false }
  }, [token, page, revision])
  async function mark(path: string) {
    try {
      await request('/notifications/' + path, token, 'PATCH')
      setRevision(n => n + 1)
    } catch (err) { setError((err as Error).message) }
  }
  return <div className="inbox">
    <button className="inbox-button" onClick={() => { setOpen(!open); setRevision(n => n + 1) }}
      aria-label={'Notifications' + (inbox ? ', ' + inbox.unreadCount + ' unread' : '')} aria-expanded={open} title="Notifications">
      <Bell size={21}/>{!!inbox?.unreadCount && <span className="badge">{inbox.unreadCount > 99 ? '99+' : inbox.unreadCount}</span>}
    </button>
    {open && <section className="inbox-panel" aria-label="Notifications">
      <div className="inbox-title"><h2>Notifications</h2>
        <button className="text" disabled={!inbox?.unreadCount} onClick={() => void mark('read-all')}>Mark all read</button></div>
      <ErrorNotice message={error}/>
      {!inbox && !error && <p className="muted">Loading notifications...</p>}
      {inbox?.notifications.length === 0 && <p className="muted">You're all caught up.</p>}
      {inbox?.notifications.map(n => <div className={'notification-row' + (!n.readAt ? ' unread' : '')} key={n.id}>
        <span className="stat-icon violet">{n.kind === 'ASSIGNMENT' ? <UserRound size={18}/> : <MessageCircle size={18}/>}</span>
        <div><p>{n.kind === 'ASSIGNMENT' ? 'Assigned to you' : 'New comment'} on <b>{n.task.title}</b></p><small>{new Date(n.createdAt).toLocaleDateString()}</small></div>
        {!n.readAt && <button className="icon-button" title="Mark read" aria-label="Mark notification read" onClick={() => void mark(n.id + '/read')}><Check size={17}/></button>}
      </div>)}
      <div className="inbox-pagination">
        <button className="secondary" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</button>
        <span>Page {page}</span>
        <button className="secondary" disabled={!inbox?.hasMore} onClick={() => setPage(p => p + 1)}>Next</button>
      </div>
    </section>}
  </div>
}
