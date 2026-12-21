import { errorText, roleName } from './format'
import { useEffect, useState, type FormEvent } from 'react'
import { UserPlus, Users } from 'lucide-react'
import { request } from './api'
import { Avatar, Dialog, ErrorNotice } from './ui'
import type { Member, Role } from './types'

export default function Team({ workspacePath, projectPath, token, role, close }: {
  workspacePath: string; projectPath: string | null; token: string; role: Role; close: () => void
}) {
  const [workspace, setWorkspace] = useState<Member[]>([])
  const [project, setProject] = useState<Member[]>([])
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let active = true
    Promise.all([
      request<{ members: Member[] }>(workspacePath + '/members', token),
      projectPath ? request<{ members: Member[] }>(projectPath + '/members', token) : Promise.resolve({ members: [] }),
    ]).then(([w, p]) => { if (active) { setWorkspace(w.members); setProject(p.members); setLoaded(true) } })
      .catch(err => { if (active) setError(errorText(err)) })
    return () => { active = false }
  }, [workspacePath, projectPath, token, revision])

  async function submit(event: FormEvent<HTMLFormElement>, projectMember = false) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setBusy(true)
    setError('')
    try {
      if (projectMember && projectPath) await request(projectPath + '/members', token, 'POST', { userId: values.get('userId') })
      else await request(workspacePath + '/members', token, 'POST', { email: values.get('email'), role: values.get('role') })
      form.reset()
      setRevision(r => r + 1)
    } catch (err) { setError(errorText(err)) }
    finally { setBusy(false) }
  }
  const available = workspace.filter(m => !project.some(p => p.userId === m.userId))
  return <Dialog title="Team members" onClose={close} wide>
    <ErrorNotice message={error}/>
    {!loaded && !error && <p className="muted">Loading team...</p>}
    <div className="team-section"><h3><Users size={17}/> Workspace members</h3>
      {workspace.map(m => <div className="member-row" key={m.userId}><Avatar name={m.name} size={36}/><div className="member-info"><strong>{m.name}</strong><small>{m.email}</small></div><span className="role-pill">{roleName(m.role)}</span></div>)}
    </div>
    {['OWNER','ADMIN'].includes(role) && <form className="team-form" onSubmit={e => void submit(e)}>
      <label>Registered email<input type="email" name="email" placeholder="teammate@example.com" required/></label>
      <label>Role<select name="role"><option value="DEVELOPER">Developer</option><option value="PROJECT_MANAGER">Project manager</option>{role === 'OWNER' && <option value="ADMIN">Admin</option>}</select></label>
      <button className="primary" disabled={busy}><UserPlus size={16}/> Add member</button>
    </form>}
    {projectPath && <div className="team-section"><h3><Users size={17}/> Project members</h3>
      {project.map(m => <div className="member-row" key={m.userId}><Avatar name={m.name} size={32}/><div className="member-info"><strong>{m.name}</strong><small>{m.email}</small></div><span className="role-pill">{roleName(m.role)}</span></div>)}
      {role !== 'DEVELOPER' && available.length > 0 && <form className="team-form" onSubmit={e => void submit(e, true)}>
        <label>Workspace member<select name="userId" required>{available.map(m => <option key={m.userId} value={m.userId}>{m.name} ({m.email})</option>)}</select></label>
        <button className="primary" disabled={busy}><UserPlus size={16}/> Add to project</button>
      </form>}
    </div>}
  </Dialog>
}
