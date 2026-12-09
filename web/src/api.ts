export type Model = any;
export type Run = any;
export type Suite = { id: string; name: string; description: string; category: string; color: string; icon: string; count: number };

async function req(method: string, url: string, body?: any) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
export const api = {
  get: (u: string) => req('GET', u),
  post: (u: string, b?: any) => req('POST', u, b ?? {}),
  patch: (u: string, b: any) => req('PATCH', u, b),
  del: (u: string) => req('DELETE', u),
};
