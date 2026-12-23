/** Saves live in IndexedDB. If the browser refuses, fall back to localStorage, and then to nothing at all. */
export interface Meta { day: number; heart: number; names: string[]; when: number; won: boolean }
export interface Save { state: string; dusk: string; meta: Meta }
const DB = 'last-light', ST = 'saves', KEY = 'valley'; let db: Promise<IDBDatabase> | null = null;
const open = () => (db ??= new Promise<IDBDatabase>((ok, no) => { try { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); setTimeout(() => no(new Error('timeout')), 2500); } catch (e) { no(e as Error); } }));
const run = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const d = await open(); return new Promise<T>((ok, no) => { const r = f(d.transaction(ST, mode).objectStore(ST)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export async function putSave(s: Save): Promise<boolean> { try { await run('readwrite', (o) => o.put(s, KEY)); return true; } catch { try { localStorage.setItem(DB, JSON.stringify(s)); return true; } catch { return false; } } }
export async function getSave(): Promise<Save | null> { try { const s = await run('readonly', (o) => o.get(KEY) as IDBRequest<Save | undefined>); if (s?.state) return s; } catch { /* fall through */ } try { return JSON.parse(localStorage.getItem(DB) ?? 'null') as Save | null; } catch { return null; } }
export async function clearSave() { try { await run('readwrite', (o) => o.delete(KEY)); } catch { /* nothing to clear */ } try { localStorage.removeItem(DB); } catch { /* same */ } }
export interface Prefs { music: number; sound: number; quality: 'auto' | 'high' | 'medium' | 'low'; still: boolean }
export const prefs: Prefs = { music: 0.7, sound: 0.85, quality: 'auto', still: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(DB + '-prefs') ?? '{}')); } catch { /* defaults */ }
export const savePrefs = () => { try { localStorage.setItem(DB + '-prefs', JSON.stringify(prefs)); } catch { /* not kept */ } };
