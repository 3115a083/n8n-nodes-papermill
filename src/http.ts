import { CookieJar } from 'tough-cookie';
import { fail, MAX_PDF } from './core';
export type Reply = { status: number; headers: Headers; bytes: Buffer };
export interface Transport { request(url: string, init?: RequestInit): Promise<Reply>; seed(url: string, cookie: string): Promise<void>; }
export class Http implements Transport {
  private jar = new CookieJar();
  constructor(private readonly hosts: readonly string[], private readonly fetcher: typeof fetch = fetch) {}
  private check(raw: string): URL {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !this.hosts.includes(u.hostname))
      fail('URL_BLOCKED','Portal URL outside approved HTTPS hosts.');
    return u;
  }
  async seed(url: string, cookie: string) { await this.jar.setCookie(cookie,this.check(url).href); }
  async request(url: string, init: RequestInit = {}): Promise<Reply> {
    const u = this.check(url);
    const headers = new Headers(init.headers);
    const cookie = await this.jar.getCookieString(u.href);
    if (cookie) headers.set('cookie',cookie);
    const response = await this.fetcher(u.href,{...init,headers,redirect:'manual',signal:AbortSignal.timeout(30000)});
    for (const value of response.headers.getSetCookie()) await this.jar.setCookie(value,u.href);
    const cap = MAX_PDF * 2;
    if (Number(response.headers.get('content-length')) > cap) { await response.body?.cancel(); fail('SIZE','Portal response exceeds limit.'); }
    const parts: Buffer[] = []; let size=0;
    const reader=response.body?.getReader();
    if (reader) {
      try { for (;;) { const r=await reader.read(); if(r.done)break; size+=r.value.length; if(size>cap) {await reader.cancel(); fail('SIZE','Portal response exceeds limit.');} parts.push(Buffer.from(r.value)); } }
      finally {reader.releaseLock();}
    }
    return {status:response.status,headers:response.headers,bytes:Buffer.concat(parts)};
  }
}
export function ok(r: Reply): Reply {
  if (r.status===401 || r.status===403) fail('AUTH','Portal rejected authentication.');
  if (r.status===429) fail('RATE_LIMIT','Portal rate limit reached. Retry later.');
  if (r.status<200 || r.status>=300) fail('HTTP','Unexpected portal HTTP status '+r.status+'.');
  return r;
}
export function json(r: Reply): unknown {
  ok(r);
  try { return JSON.parse(r.bytes.toString('utf8')); } catch { return fail('SCHEMA','Portal did not return valid JSON.'); }
}
export function endpoint(base: string, params: Record<string,string>): string { const u=new URL(base); for(const [k,v] of Object.entries(params))u.searchParams.set(k,v); return u.href; }
