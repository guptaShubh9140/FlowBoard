import { errorText } from './format'
import { useEffect, useRef, useState, type FormEvent, type DragEvent } from 'react'
import { io } from 'socket.io-client'
import { CalendarDays, Check, ChevronDown, Circle, Flag, GripVertical, LayoutGrid, List, MessageCircle, Plus, Search, SlidersHorizontal, UserRound, Users, WifiOff, RefreshCw, Trash2, Send, Settings2 } from 'lucide-react'
import { origin, request, type Session } from './api'
import { Avatar, Dialog, ErrorNotice } from './ui'
import type { Board, Card, Column, Member, Priority } from './types'

type Props = { path: string; projectPath: string; boardId: string; session: Session; manager: boolean; onTeam: () => void }
type Comment = { id: string; author: { id: string; name: string }; content: string; createdAt: string }
type Detail = { taskId: string } | { columnId: string }
const priorities: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT']
const priorityLabel = (value: string) => value[0] + value.slice(1).toLowerCase()
const dateLabel = (value: string) => new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(value))

function Discussion({ url, session, revision, reload }: { url: string; session: Session; revision: number; reload: () => void }) {
  const [comments, setComments] = useState<Comment[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState('')
  useEffect(() => {
    let active = true
    request<{ comments: Comment[] }>(url, session.accessToken).then(data => {
      if (active) { setComments(data.comments); setError('') }
    }).catch(err => { if (active) setError(errorText(err)) })
    return () => { active = false }
  }, [url, session.accessToken, revision])
  async function submit(e: FormEvent<HTMLFormElement>, id?: string) {
    e.preventDefault()
    const form = e.currentTarget
    const content = String(new FormData(form).get('content')).trim()
    if (!content) return
    setBusy(true)
    setError('')
    try {
      await request(id ? url + '/' + id : url, session.accessToken, id ? 'PATCH' : 'POST', { content })
      form.reset()
      setEditing('')
      reload()
    } catch (err) { setError(errorText(err)) }
    finally { setBusy(false) }
  }
  async function remove(id: string) {
    if (!window.confirm('Delete this comment?')) return
    try { await request(url + '/' + id, session.accessToken, 'DELETE'); reload() }
    catch (err) { setError(errorText(err)) }
  }
  return <section className="discussion">
    <h3><MessageCircle size={17}/> Comments <span className="count">{comments.length}</span></h3>
    <ErrorNotice message={error}/>
    {!comments.length && <p className="muted">No comments yet. Start the conversation.</p>}
    <div className="comments">
      {comments.map(c => <div className="comment" key={c.id}><Avatar name={c.author.name} size={30}/><div className="comment-body"><strong>{c.author.name}</strong><small>{dateLabel(c.createdAt)}</small>
        {editing === c.id ? <form className="form-stack" onSubmit={e => void submit(e, c.id)}><textarea name="content" defaultValue={c.content} maxLength={5000} required/><div className="row"><button className="primary" disabled={busy}>Save</button><button type="button" className="text" onClick={() => setEditing('')}>Cancel</button></div></form>
          : <p>{c.content}</p>}
        {c.author.id === session.user.id && editing !== c.id && <div className="comment-actions"><button className="text" onClick={() => setEditing(c.id)}>Edit</button><button className="text" onClick={() => void remove(c.id)}>Delete</button></div>}
      </div></div>)}
    </div>
    <form className="comment-form" onSubmit={e => void submit(e)}><Avatar name={session.user.name} size={30}/><textarea name="content" aria-label="Add a comment" placeholder="Add a comment..." maxLength={5000} required/><button className="primary" aria-label="Send comment" disabled={busy}><Send size={17}/></button></form>
  </section>
}

function TaskDialog({ task, columnId, board, members, session, manager, path, revision, close, reload, move }: {
  task?: Card; columnId?: string; board: Board; members: Member[]; session: Session; manager: boolean; path: string; revision: number;
  close: () => void; reload: () => void; move: (task: Card, columnId: string, position: number) => Promise<void>
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const canMove = manager || task?.assigneeId === session.user.id
  const taskUrl = task ? path + '/tasks/' + task.id : path + '/tasks'
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const values = new FormData(e.currentTarget)
    const input = {
      title: String(values.get('title')).trim(),
      description: String(values.get('description')).trim() || null,
      priority: values.get('priority'),
      dueDate: values.get('dueDate') || null,
      assigneeId: values.get('assigneeId') || null,
    }
    setBusy(true)
    setError('')
    try {
      if (task) {
        await request(taskUrl, session.accessToken, 'PATCH', input)
        const nextColumn = String(values.get('columnId'))
        if (nextColumn !== task.columnId) await move(task, nextColumn, 0)
      } else await request(taskUrl, session.accessToken, 'POST', { ...input, columnId: values.get('columnId') })
      reload()
      close()
    } catch (err) { reload(); setError(errorText(err)) }
    finally { setBusy(false) }
  }
  async function deleteTask() {
    if (!task || !window.confirm('Delete this task and its comments?')) return
    setBusy(true)
    try { await request(taskUrl, session.accessToken, 'DELETE'); reload(); close() }
    catch (err) { setError(errorText(err)) }
    finally { setBusy(false) }
  }
  const assigned = members.find(m => m.userId === task?.assigneeId)
  return <Dialog title={task ? 'Task details' : 'Create task'} onClose={() => { if (!busy) close() }} wide>
    {task && <div className="task-reference"><span className="priority-label"><Circle size={12}/> {board.columns.find(c => c.id === task.columnId)?.name}</span><span>#{task.id.slice(0, 8).toUpperCase()}</span></div>}
    <ErrorNotice message={error}/>
    {manager ? <form className="form-stack" onSubmit={save}>
      <label>Title<input name="title" autoFocus required maxLength={200} defaultValue={task?.title} placeholder="What needs to be done?"/></label>
      <label>Description<textarea name="description" rows={3} maxLength={10000} defaultValue={task?.description || ''} placeholder="Add details or context"/></label>
      <div className="form-grid">
        <label>Status<select name="columnId" defaultValue={task?.columnId ?? columnId ?? board.columns[0]?.id} required>{board.columns.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
        <label>Priority<select name="priority" defaultValue={task?.priority ?? 'MEDIUM'}>{priorities.map(p => <option key={p} value={p}>{priorityLabel(p)}</option>)}</select></label>
        <label>Assignee<select name="assigneeId" defaultValue={task?.assigneeId ?? ''}><option value="">Unassigned</option>{task?.assigneeId && !assigned && <option value={task.assigneeId}>Current assignee</option>}{members.map(m => <option value={m.userId} key={m.userId}>{m.name}</option>)}</select></label>
        <label>Due date<input type="date" name="dueDate" defaultValue={task?.dueDate?.slice(0, 10) ?? ''}/></label>
      </div>
      <div className="modal-actions">{task && <button type="button" className="danger-text" onClick={() => void deleteTask()} disabled={busy}><Trash2 size={16}/> Delete task</button>}<button type="button" className="secondary" disabled={busy} onClick={close}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Saving...' : task ? 'Save changes' : 'Create task'}</button></div>
    </form> : task && <div className="form-stack">
      <h1 className="detail-title">{task.title}</h1>
      <p>{task.description || 'No description provided.'}</p>
      <div className="row"><span className={'priority ' + task.priority}>{priorityLabel(task.priority)}</span><span className="muted">{assigned?.name ?? 'Unassigned'}</span>{task.dueDate && <span className="muted">{dateLabel(task.dueDate)}</span>}</div>
      {canMove && <label>Move to column<select value={task.columnId} disabled={busy} onChange={async e => {
        setBusy(true)
        try { await move(task, e.target.value, 0); reload() } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
      }}>{board.columns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
    </div>}
    {task && <Discussion url={taskUrl + '/comments'} session={session} revision={revision} reload={reload}/>}
  </Dialog>
}

export default function LiveBoard({ path, projectPath, boardId, session, manager, onTeam }: Props) {
  const token = session.accessToken
  const [board, setBoard] = useState<Board>()
  const [members, setMembers] = useState<Member[]>([])
  const [status, setStatus] = useState('Connecting')
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<Detail>()
  const [revision, setRevision] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [priority, setPriority] = useState('')
  const [mine, setMine] = useState(false)
  const [view, setView] = useState<'board' | 'list'>('board')
  const [dragId, setDragId] = useState('')
  const [over, setOver] = useState('')
  const [columnDialog, setColumnDialog] = useState<Column | 'new'>()
  const [columnError, setColumnError] = useState('')
  const [columnBusy, setColumnBusy] = useState(false)
  const reload = useRef<() => void>(() => {})
  useEffect(() => {
    let active = true
    request<{ members: Member[] }>(projectPath + '/members', token).then(data => { if (active) setMembers(data.members) })
      .catch(() => {})
    return () => { active = false }
  }, [projectPath, token, revision])
  useEffect(() => {
    const socket = io(origin, { auth: { token }, autoConnect: false })
    let active = true
    let sequence = 0
    let scheduled: ReturnType<typeof setTimeout> | undefined
    function unavailable() {
      active = false
      clearTimeout(scheduled)
      socket.disconnect()
      setBoard(undefined)
      setStatus('Board unavailable')
      setError('The board was removed or your access changed.')
    }
    async function sync() {
      if (!active) return
      const id = ++sequence
      try {
        const data = await request<{ board: Board }>(path, token)
        if (active && id === sequence) { setBoard(data.board); setRevision(n => n + 1); setError('') }
      } catch (err) { if (active && id === sequence) { setBoard(undefined); setError(errorText(err)) } }
    }
    reload.current = () => {
      if (!active || scheduled) return
      scheduled = setTimeout(() => { scheduled = undefined; void sync() }, 40)
    }
    socket.on('connect', () => {
      setStatus('Joining')
      socket.timeout(5000).emit('board:join', { boardId }, (err: Error | null, result: { ok: boolean }) => {
        if (!active || !socket.connected) return
        if (err) { setStatus('Join timed out'); return }
        if (!result.ok) { unavailable(); return }
        setStatus('Live')
        void sync()
      })
    })
    socket.onAny((event: string, data: { boardId: string }) => {
      if (data?.boardId !== boardId) return
      if (event === 'board:unavailable') unavailable()
      else reload.current()
    })
    socket.on('connect_error', () => { if (active) setStatus('Offline') })
    socket.on('disconnect', reason => { if (active) setStatus(reason === 'io server disconnect' ? 'Session expired' : 'Reconnecting') })
    socket.connect()
    void sync()
    const poll = setInterval(() => reload.current(), 30000)
    return () => { active = false; clearTimeout(scheduled); clearInterval(poll); socket.disconnect() }
  }, [boardId, path, token, attempt])

  const allTasks = board?.columns.flatMap(column => column.tasks) ?? []
  function matches(task: Card) {
    const term = search.trim().toLowerCase()
    return (!term || task.title.toLowerCase().includes(term) || task.description?.toLowerCase().includes(term))
      && (!priority || task.priority === priority) && (!mine || task.assigneeId === session.user.id)
  }
  const visibleTasks = allTasks.filter(matches)
  const assignedCount = allTasks.filter(t => t.assigneeId === session.user.id).length
  const highCount = allTasks.filter(t => t.priority === 'HIGH' || t.priority === 'URGENT').length
  const selected = detail && 'taskId' in detail ? allTasks.find(t => t.id === detail.taskId) : undefined
  const canMove = (task: Card) => manager || task.assigneeId === session.user.id
  async function move(task: Card, columnId: string, position: number) {
    if (!canMove(task)) return
    await request(path + '/tasks/' + task.id + '/move', token, 'PATCH', { columnId, position })
    reload.current()
  }
  async function drop(event: DragEvent, column: Column, target?: Card) {
    event.preventDefault()
    event.stopPropagation()
    const task = allTasks.find(t => t.id === (dragId || event.dataTransfer.getData('text/plain')))
    setDragId('')
    setOver('')
    if (!task || !canMove(task) || task.id === target?.id) return
    const same = task.columnId === column.id
    const position = target ? target.position - (same && task.position < target.position ? 1 : 0) : column.tasks.length - (same ? 1 : 0)
    try { await move(task, column.id, position) } catch (err) { setError(errorText(err)); reload.current() }
  }
  async function saveColumn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!columnDialog) return
    const name = String(new FormData(event.currentTarget).get('name')).trim()
    setColumnBusy(true)
    setColumnError('')
    try {
      await request(path + '/columns' + (columnDialog === 'new' ? '' : '/' + columnDialog.id), token, columnDialog === 'new' ? 'POST' : 'PATCH', { name })
      setColumnDialog(undefined)
      reload.current()
    } catch (err) { setColumnError(errorText(err)) } finally { setColumnBusy(false) }
  }
  async function removeColumn() {
    if (!columnDialog || columnDialog === 'new' || !window.confirm('Delete this empty column?')) return
    setColumnBusy(true)
    try { await request(path + '/columns/' + columnDialog.id, token, 'DELETE'); setColumnDialog(undefined); reload.current() }
    catch (err) { setColumnError(errorText(err)) } finally { setColumnBusy(false) }
  }
  async function shiftColumn(direction: -1 | 1) {
    if (!board || !columnDialog || columnDialog === 'new') return
    const ids = board.columns.map(c => c.id)
    const from = ids.indexOf(columnDialog.id)
    const to = from + direction
    if (from < 0 || to < 0 || to >= ids.length) return
    ;[ids[from], ids[to]] = [ids[to], ids[from]]
    setColumnBusy(true)
    try {
      await request(path + '/columns/reorder', token, 'PATCH', { columnIds: ids })
      setColumnDialog(undefined)
      reload.current()
    } catch (err) { setColumnError(errorText(err)) } finally { setColumnBusy(false) }
  }
  function card(task: Card, column: Column) {
    const member = members.find(m => m.userId === task.assigneeId)
    const movable = canMove(task)
    return <article className={'task-card' + (dragId === task.id ? ' dragging' : '')} key={task.id} draggable={movable}
      onDragStart={e => { if (!movable) return; e.dataTransfer.setData('text/plain', task.id); e.dataTransfer.effectAllowed = 'move'; setDragId(task.id) }}
      onDragEnd={() => { setDragId(''); setOver('') }}
      onDragOver={e => { if (dragId) { e.preventDefault(); setOver(column.id) } }}
      onDrop={e => void drop(e, column, task)}>
      <div className="card-top"><span className={'priority ' + task.priority}><Flag size={11}/>{priorityLabel(task.priority)}</span>{movable && <span className="grip" title="Drag to move"><GripVertical size={17}/></span>}</div>
      <button className="task-title" onClick={() => setDetail({ taskId: task.id })}>{task.title}</button>
      {task.description && <p className="task-description">{task.description}</p>}
      <div className="card-foot">{member ? <Avatar name={member.name} size={26}/> : <span className="unassigned" title="Unassigned"><UserRound size={15}/></span>}{task.dueDate && <span className="task-date"><CalendarDays size={13}/>{dateLabel(task.dueDate)}</span>}<button className="icon-button comment-icon" aria-label={'Open comments for ' + task.title} title="Comments" onClick={() => setDetail({ taskId: task.id })}><MessageCircle size={16}/></button></div>
      {movable && <div className="card-move"><select aria-label={'Move ' + task.title} value={column.id} onChange={e => { void move(task, e.target.value, 0).catch(err => setError(errorText(err))) }}>{board?.columns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select><ChevronDown size={13}/></div>}
    </article>
  }
  return <section className="board-page">
    <div className="board-heading"><div><div className="board-kicker"><span className="board-square"><LayoutGrid size={18}/></span> Project board</div><h1>{board?.name ?? 'Board'}</h1><div className="board-subtitle"><span className={'connection ' + (status === 'Live' ? 'connected' : '')} role="status">{status === 'Live' ? <span className="live-dot"/> : <WifiOff size={13}/>} {status}</span><span className="divider-dot"/> <span>{allTasks.length} {allTasks.length === 1 ? 'task' : 'tasks'}</span></div></div>
      <div className="board-actions"><button className="secondary team-button" onClick={onTeam}><Users size={17}/><span>Members</span></button>{manager && board && <button className="primary" onClick={() => setDetail({ columnId: board.columns[0]?.id })}><Plus size={18}/> New task</button>}</div>
    </div>
    <div className="stats-row">
      <div className="stat"><span className="stat-icon violet"><LayoutGrid size={19}/></span><div><small>Total tasks</small><strong>{allTasks.length}</strong></div></div>
      <div className="stat"><span className="stat-icon blue"><UserRound size={19}/></span><div><small>Assigned to me</small><strong>{assignedCount}</strong></div></div>
      <div className="stat"><span className="stat-icon amber"><Flag size={19}/></span><div><small>High or urgent</small><strong>{highCount}</strong></div></div>
    </div>
    <div className="board-toolbar">
      <div className="view-switch"><button className={view === 'board' ? 'active' : ''} onClick={() => setView('board')}><LayoutGrid size={16}/> Board</button><button className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}><List size={17}/> List</button></div>
      <div className="filters"><label className="search-box"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search tasks..." aria-label="Search tasks"/></label><label className="priority-filter"><SlidersHorizontal size={15}/><select aria-label="Filter priority" value={priority} onChange={e => setPriority(e.target.value)}><option value="">All priorities</option>{priorities.map(p => <option key={p} value={p}>{priorityLabel(p)}</option>)}</select></label><button className={'secondary mine-filter' + (mine ? ' filter-active' : '')} aria-pressed={mine} onClick={() => setMine(!mine)}><UserRound size={15}/> My tasks</button>{manager && board && <button className="secondary column-toolbar" onClick={() => { setColumnDialog('new'); setColumnError('') }}><Plus size={15}/> Add column</button>}<button className="icon-button" aria-label="Refresh board" title="Refresh board" onClick={() => { reload.current(); setAttempt(n => n + 1) }}><RefreshCw size={17}/></button></div>
    </div>
    <ErrorNotice message={error}/>
    {!board && !error && <div className="empty-state"><div className="spinner"/><p>Loading board...</p></div>}
    {board && view === 'board' && <div className="lanes">
      {board.columns.map((column, index) => <section className={'lane' + (over === column.id ? ' drop-target' : '')} key={column.id}
        onDragOver={e => { if (dragId) { e.preventDefault(); setOver(column.id) } }} onDrop={e => void drop(e, column)}>
        <div className="lane-head"><span className={'lane-dot lane-color-' + index % 5}/><h2>{column.name}</h2><span className="count">{column.tasks.filter(matches).length}</span>{manager && <><button className="icon-button" aria-label={'Add task to ' + column.name} title="Add task" onClick={() => setDetail({ columnId: column.id })}><Plus size={17}/></button><button className="icon-button" aria-label={'Edit column ' + column.name} title="Column settings" onClick={() => { setColumnDialog(column); setColumnError('') }}><Settings2 size={15}/></button></>}</div>
        <div className="lane-body">
          {column.tasks.filter(matches).map(task => card(task, column))}
          {!column.tasks.filter(matches).length && <div className="lane-empty"><span>{column.tasks.length ? 'No matching tasks' : 'No tasks yet'}</span></div>}
          {manager && <button className="add-task" onClick={() => setDetail({ columnId: column.id })}><Plus size={16}/> Add task</button>}
        </div>
      </section>)}
    </div>}
    {board && view === 'list' && <div className="task-list">
      <div className="list-header"><span>Task</span><span>Status</span><span>Priority</span><span>Assignee</span><span>Due date</span></div>
      {visibleTasks.map(task => <button className="list-row" key={task.id} onClick={() => setDetail({ taskId: task.id })}><strong>{task.title}</strong><span>{board.columns.find(c => c.id === task.columnId)?.name}</span><span><span className={'priority ' + task.priority}>{priorityLabel(task.priority)}</span></span><span>{members.find(m => m.userId === task.assigneeId)?.name ?? 'Unassigned'}</span><span>{task.dueDate ? dateLabel(task.dueDate) : '—'}</span></button>)}
      {!visibleTasks.length && <p className="list-empty"><Check size={20}/> No tasks match this view.</p>}
    </div>}
    {board && detail && ('columnId' in detail || selected) && <TaskDialog key={selected?.id ?? ('columnId' in detail ? detail.columnId : 'new')} task={selected} columnId={'columnId' in detail ? detail.columnId : undefined} board={board} members={members} session={session} manager={manager} path={path} revision={revision} close={() => setDetail(undefined)} reload={() => reload.current()} move={move}/>}
    {columnDialog && <Dialog title={columnDialog === 'new' ? 'Add column' : 'Column settings'} onClose={() => { if (!columnBusy) setColumnDialog(undefined) }}>
      <form className="form-stack" onSubmit={saveColumn}><label>Column name<input name="name" defaultValue={columnDialog === 'new' ? '' : columnDialog.name} autoFocus required maxLength={120}/></label><ErrorNotice message={columnError}/><div className="modal-actions">{columnDialog !== 'new' && <button type="button" className="danger-text" disabled={columnBusy || columnDialog.tasks.length > 0} onClick={() => void removeColumn()}><Trash2 size={16}/> Delete</button>}<button className="primary" disabled={columnBusy}>Save column</button></div></form>
      {columnDialog !== 'new' && columnDialog.tasks.length > 0 && <p className="muted">Move all tasks out before deleting this column.</p>}
      {columnDialog !== 'new' && board && <div className="row"><button className="secondary" disabled={columnBusy || board.columns[0].id === columnDialog.id} onClick={() => void shiftColumn(-1)}>Move left</button><button className="secondary" disabled={columnBusy || board.columns.at(-1)?.id === columnDialog.id} onClick={() => void shiftColumn(1)}>Move right</button></div>}
    </Dialog>}
  </section>
}
