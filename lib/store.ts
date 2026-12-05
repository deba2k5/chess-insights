import type { GameAnalysis } from './analysis';
import type { Account } from './types';

type Table = 'accounts' | 'analyses';

let db: Promise<IDBDatabase> | null = null;
const open = () =>
  (db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('chess-insights', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('accounts');
      request.result.createObjectStore('analyses', { keyPath: 'gameId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));

async function run<T>(table: Table, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const tx = (await open()).transaction(table, mode);
  const request = op(tx.objectStore(table));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result as T);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const loadAccounts = () => run<Account[]>('accounts', 'readonly', (s) => s.getAll());
export const saveAccount = (a: Account) => run('accounts', 'readwrite', (s) => s.put(a, a.site));
export const removeAccount = (site: string) => run('accounts', 'readwrite', (s) => s.delete(site));
export const loadAnalyses = () => run<GameAnalysis[]>('analyses', 'readonly', (s) => s.getAll());
export const saveAnalysis = (a: GameAnalysis) => run('analyses', 'readwrite', (s) => s.put(a));
