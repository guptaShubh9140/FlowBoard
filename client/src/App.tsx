import { errorText, roleName } from './format'
import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronRight, FolderKanban, LayoutGrid, LogOut, Plus, Users, Menu, X, Layers, PanelTop } from 'lucide-react'
import Notifications from './Notifications'
import { request, type Session } from './api'
import LiveBoard from './LiveBoard'
import Team from './Team'
import { Avatar, Brand, Dialog, ErrorNotice } from './ui'
import type { Item, Role } from './types'
import './App.css'

const profileKey = 'flowboard-profile'

function Login({ onLogin }: { onLogin: (session: Session) => void }) {
  const [register, setRegister] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const credentials = { email: form.get('email'), password: form.get('password') }
    setBusy(true)
    setError('')
    try {
      if (register) await request('/auth/register', undefined, 'POST', { ...credentials, name: form.get('name') })
      onLogin(await request<Session>('/auth/login', undefined, 'POST', credentials))
    } catch (err) { setError(errorText(err)) }
    finally { setBusy(false) }
  }
  return <main className="welcome">
    <section className="welcome-main">
      <Brand/>
      <div className="login-wrap">
        <div className="login-eyebrow"><span className="live-dot"/> Team workspace</div>
        <h1>{register ? 'Create your account' : 'Welcome back'}</h1>
        <p className="login-intro">{register ? 'Create a workspace and start organizing your team’s work.' : 'Sign in to pick up where your team left off.'}</p>
        <form className="login" onSubmit={submit}>
          {register && <label>Name<input name="name" placeholder="Your name" autoComplete="name" maxLength={100} required/></label>}
          <label>Email address<input type="email" name="email" placeholder="you@example.com" autoComplete="email" required/></label>
          <label>Password<input type="password" name="password" placeholder="Enter your password" minLength={register ? 8 : 1}
            autoComplete={register ? 'new-password' : 'current-password'} required/></label>
          <ErrorNotice message={error}/>
          <button className="primary login-submit" disabled={busy}>{busy ? 'Please wait...' : register ? 'Create account' : 'Sign in'}<ArrowRight size={18}/></button>
        </form>
        <p className="login-switch">{register ? 'Already have an account?' : 'New to FlowBoard?'} <button className="text" disabled={busy} onClick={() => { setRegister(!register); setError('') }}>{register ? 'Sign in' : 'Create an account'}</button></p>
      </div>
      <small className="welcome-footer">© {new Date().getFullYear()} FlowBoard</small>
    </section>
    <section className="welcome-visual" aria-hidden="true">
      <div className="visual-grid"/>
      <div className="visual-content">
        <div className="visual-caption"><LayoutGrid size={17}/> Plan together. Deliver together.</div>
        <h2>Make work<br/>flow.</h2>
        <p>Organize projects, track progress and collaborate in real time.</p>
        <div className="preview-board">
          <div className="preview-header"><span><span className="preview-project-icon"><Layers size={15}/></span> Product launch</span><span className="preview-live"><i/> Live</span></div>
          <div className="preview-columns">
            {['To Do', 'In Progress', 'Done'].map((name, i) => <div className="preview-column" key={name}><div className="preview-col-title"><i className={'preview-dot dot-' + i}/>{name}<span>{i === 0 ? 2 : 1}</span></div>
              {[[['HIGH', 'Update dashboard'], ['MEDIUM', 'Review designs']], [['MEDIUM', 'Build onboarding']], [['LOW', 'Project kickoff']]][i].map(([priority, title]) => <div className="preview-card" key={title}><span className={'priority ' + priority}>{priority}</span><strong>{title}</strong><div className="preview-card-bottom"><span className="preview-line"/>{i === 2 ? <Check size={16}/> : <span className="preview-avatar">S</span>}</div></div>)}
            </div>)}
          </div>
          <div className="preview-footer"><span className="preview-avatar-stack"><i>J</i><i>M</i><i>S</i></span> Changes sync instantly across your team.</div>
        </div>
      </div>
    </section>
  </main>
}

type Collection = { path: string; items: Item[] }
function useCollection(path: string | null, key: string, token: string) {
  const [data, setData] = useState<Collection>()
  const [selectedId, select] = useState('')
  const [error, setError] = useState<{path: string; message: string}>()
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    if (!path) return
    let active = true
    request<Record<string, Item[]>>(path, token).then(result => {
      if (active) { setData({ path, items: result[key] }); setError(undefined) }
    }).catch(err => { if (active) setError({ path, message: errorText(err) }) })
    return () => { active = false }
  }, [path, key, token, revision])
  const items = data?.path === path ? data.items : []
  const selected = items.find(item => item.id === selectedId) ?? items[0]
  return { items, selected, select, loading: !!path && data?.path !== path && error?.path !== path,
    error: error?.path === path ? error.message : '',
    refresh: () => setRevision(n => n + 1) }
}

function Dashboard({ session, signOut }: { session: Session; signOut: () => void }) {
  const token = session.accessToken
  const workspaces = useCollection('/workspaces', 'workspaces', token)
  const workspace = workspaces.selected
  const workspacePath = workspace ? '/workspaces/' + workspace.id : null
  const projects = useCollection(workspacePath ? workspacePath + '/projects' : null, 'projects', token)
  const project = projects.selected
  const projectPath = workspacePath && project ? workspacePath + '/projects/' + project.id : null
  const boards = useCollection(projectPath ? projectPath + '/boards' : null, 'boards', token)
  const board = boards.selected
  const role: Role = workspace?.members?.[0]?.role ?? 'DEVELOPER'
  const manager = role !== 'DEVELOPER'
  const [create, setCreate] = useState<'workspace' | 'project' | 'board' | ''>('')
  const [teamOpen, setTeamOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const collections = { workspace: workspaces, project: projects, board: boards }
  const createPaths = { workspace: '/workspaces', project: workspacePath && workspacePath + '/projects', board: projectPath && projectPath + '/boards' }
  function startCreate(kind: 'workspace' | 'project' | 'board') { setError(''); setCreate(kind) }
  async function createItem(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!create) return
    const path = createPaths[create]
    if (!path) return
    const collection = collections[create]
    setBusy(true)
    setError('')
    try {
      const values = new FormData(e.currentTarget)
      const data = await request<Record<string, Item>>(path, token, 'POST', { name: values.get('name') })
      collection.select(data[create].id)
      collection.refresh()
      setCreate('')
    } catch (err) { setError(errorText(err)) }
    finally { setBusy(false) }
  }
  const loading = workspaces.loading || projects.loading || boards.loading
  const loadError = workspaces.error || projects.error || boards.error
  const missing = !workspace ? 'workspace' : !project ? 'project' : 'board'
  const canCreateMissing = missing === 'workspace' || manager
  return <div className="app-shell">
    <aside className={'sidebar' + (sidebarOpen ? ' sidebar-open' : '')}>
      <div className="sidebar-top"><Brand/><button className="icon-button mobile-only" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}><X size={20}/></button></div>
      <div className="workspace-control">
        <div className="workspace-symbol">{workspace?.name.slice(0, 1).toUpperCase() || 'W'}</div>
        <label className="workspace-select"><small>Workspace</small>
          <select aria-label="Select workspace" value={workspace?.id ?? ''} onChange={e => workspaces.select(e.target.value)} disabled={!workspaces.items.length}>
            {!workspaces.items.length && <option value="">No workspace</option>}
            {workspaces.items.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
        <ChevronDown size={15}/>
      </div>
      <button className="nav-add" onClick={() => startCreate('workspace')}><Plus size={16}/> New workspace</button>
      <div className="nav-heading"><span>PROJECTS</span>{manager && workspace && <button className="icon-button" aria-label="Create project" title="Create project" onClick={() => startCreate('project')}><Plus size={17}/></button>}</div>
      <div className="nav-group">
        {projects.items.map(p => <div key={p.id}>
          <button className={'nav-item' + (p.id === project?.id ? ' nav-project-active' : '')} onClick={() => projects.select(p.id)}><FolderKanban size={17}/><span>{p.name}</span><ChevronRight size={14} className={p.id === project?.id ? 'chevron-open' : ''}/></button>
          {p.id === project?.id && <div className="nav-boards">
            {boards.items.map(b => <button key={b.id} className={'nav-item nav-board' + (b.id === board?.id ? ' nav-active' : '')} aria-current={b.id === board?.id ? 'page' : undefined} onClick={() => { boards.select(b.id); setSidebarOpen(false) }}><LayoutGrid size={15}/><span>{b.name}</span></button>)}
            {manager && <button className="nav-item nav-add-board" onClick={() => startCreate('board')}><Plus size={15}/><span>New board</span></button>}
          </div>}
        </div>)}
        {!projects.items.length && !loading && <p className="nav-empty">No projects yet</p>}
      </div>
      <div className="sidebar-bottom">
        {workspace && <button className="nav-item" onClick={() => { setTeamOpen(true); setSidebarOpen(false) }}><Users size={18}/><span>Team members</span></button>}
        <div className="sidebar-profile"><Avatar name={session.user.name} size={36}/><div><strong>{session.user.name}</strong><small>{workspace ? roleName(role) : 'Your account'}</small></div><button className="icon-button" title="Sign out" aria-label="Sign out" onClick={signOut}><LogOut size={18}/></button></div>
      </div>
    </aside>
    {sidebarOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}/>}
    <main className="main-area">
      <header className="topbar">
        <div className="breadcrumbs"><button className="icon-button mobile-only" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={22}/></button><span className="crumb-home"><Layers size={17}/></span><span>{workspace?.name ?? 'Workspace'}</span>{project && <><ChevronRight size={15}/><span>{project.name}</span></>}{board && <><ChevronRight size={15}/><strong>{board.name}</strong></>}</div>
        <div className="header-actions"><Notifications token={token}/><Avatar name={session.user.name} size={34}/></div>
      </header>
      {loadError ? <div className="empty-state"><ErrorNotice message={loadError}/><button className="secondary" onClick={() => { workspaces.refresh(); projects.refresh(); boards.refresh() }}>Try again</button></div>
        : loading ? <div className="empty-state"><div className="spinner"/><p>Loading workspace...</p></div>
        : board && projectPath ? <LiveBoard key={board.id} path={projectPath + '/boards/' + board.id} projectPath={projectPath} boardId={board.id} session={session} manager={manager} onTeam={() => setTeamOpen(true)}/>
        : <div className="empty-state"><span className="empty-symbol"><PanelTop size={36}/></span><h1>{missing === 'workspace' ? 'Start your workspace' : 'No ' + missing + 's yet'}</h1><p>{canCreateMissing ? 'Create a ' + missing + ' to organize your team’s work.' : 'Ask a project lead to grant access.'}</p>{canCreateMissing && <button className="primary" onClick={() => startCreate(missing)}><Plus size={18}/> Create {missing}</button>}</div>}
    </main>
    {create && <Dialog title={'Create ' + create} onClose={() => { if (!busy) setCreate('') }}>
      <form className="form-stack" onSubmit={createItem}>
        <label>{create[0].toUpperCase() + create.slice(1)} name<input name="name" placeholder={'Name your ' + create} autoFocus required maxLength={120}/></label>
        <ErrorNotice message={error}/>
        <div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={() => setCreate('')}>Cancel</button><button className="primary" disabled={busy}>{busy ? 'Creating...' : 'Create ' + create}</button></div>
      </form>
    </Dialog>}
    {teamOpen && workspacePath && <Team workspacePath={workspacePath} projectPath={projectPath} token={token} role={role} close={() => setTeamOpen(false)}/>}
  </div>
}

export default function App() {
  const [session, setSession] = useState<Session>()
  const [restoring, setRestoring] = useState(() => !!sessionStorage.getItem(profileKey))
  function login(value: Session) { sessionStorage.setItem(profileKey, JSON.stringify(value.user)); setSession(value) }
  useEffect(() => {
    const stored = sessionStorage.getItem(profileKey)
    if (!stored) return
    let active = true
    async function restore() {
      try {
        const user = JSON.parse(stored!) as Session['user']
        const { accessToken } = await request<{ accessToken: string }>('/auth/refresh', undefined, 'POST')
        const me = await request<{ userId: string }>('/auth/me', accessToken)
        if (active && me.userId === user.id) setSession({ accessToken, user })
        else if (active) sessionStorage.removeItem(profileKey)
      } catch { if (active) sessionStorage.removeItem(profileKey) }
      finally { if (active) setRestoring(false) }
    }
    void restore()
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!session) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const { accessToken } = await request<{ accessToken: string }>('/auth/refresh', undefined, 'POST')
        const me = await request<{ userId: string }>('/auth/me', accessToken)
        if (active) {
          if (me.userId === session.user.id) setSession({ ...session, accessToken })
          else { sessionStorage.removeItem(profileKey); setSession(undefined) }
        }
      } catch { if (active) { sessionStorage.removeItem(profileKey); setSession(undefined) } }
    }, 14 * 60 * 1000)
    return () => { active = false; clearTimeout(timer) }
  }, [session])
  if (restoring) return <main className="empty-state full"><Brand/><div className="spinner"/><p>Restoring your session...</p></main>
  if (!session) return <Login onLogin={login}/>
  return <Dashboard session={session} signOut={() => {
    sessionStorage.removeItem(profileKey)
    const token = session.accessToken
    setSession(undefined)
    void request('/auth/logout', token, 'POST').catch(() => {})
  }}/>
}
