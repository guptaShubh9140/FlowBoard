export const origin = import.meta.env.VITE_API_ORIGIN === 'same-origin'
  ? window.location.origin
  : import.meta.env.VITE_API_ORIGIN || 'http://localhost:5000'

export type Session = {
  accessToken: string
  user: { id: string; name: string }
}

export async function request<T>(path: string, token?: string, method = 'GET', data?: unknown): Promise<T> {
  const res = await fetch(origin + '/api' + path, {
    method,
    credentials: 'include',
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: JSON.stringify(data),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(json.message || 'Request failed')
  return json
}

