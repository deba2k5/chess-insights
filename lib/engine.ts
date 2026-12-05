import type { Evaluation } from './analysis';

/** Runs Stockfish in a Web Worker. Searches are queued, one at a time. */
export class Engine {
  private worker = new Worker('/engine/stockfish-19-lite-single.js');
  private queue: Promise<unknown> = Promise.resolve();
  private closed = false;
  private fail: ((error: Error) => void) | null = null;

  constructor() {
    this.worker.postMessage('uci');
    this.worker.onerror = () => this.fail?.(new Error('Stockfish failed to load. Run: npm run setup'));
  }

  search(fen: string, depth: number): Promise<Evaluation> {
    const run = this.queue.then(
      () =>
        new Promise<Evaluation>((resolve, reject) => {
          if (this.closed) return reject(new Error('Analysis cancelled'));
          this.fail = reject;
          const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
          let result: Evaluation = { cp: 0 };
          let second: Evaluation | undefined;
          this.worker.onmessage = ({ data }: MessageEvent<string>) => {
            const score = data.match(/^info .*?(?:\bmultipv (\d+) .*?)?\bscore (cp|mate) (-?\d+)\b(?! (lower|upper)bound)/);
            if (score) {
              const value = { [score[2]]: sign * Number(score[3]) };
              if (score[1] === '2') second = value;
              else result = value;
            }
            const done = data.match(/^bestmove (\S+)/);
            if (done) resolve({ ...result, best: done[1] === '(none)' ? undefined : done[1], ...(second && { second }) });
          };
          // Two lines: the gap to the second-best move shows when a move was the only good one.
          this.worker.postMessage('setoption name MultiPV value 2');
          this.worker.postMessage(`position fen ${fen}`);
          this.worker.postMessage(`go depth ${depth}`);
        }),
    );
    this.queue = run.catch(() => {});
    return run;
  }

  /** The `count` best moves, scored from the mover's point of view. */
  candidates(fen: string, depth: number, count: number): Promise<{ uci: string; score: number }[]> {
    const run = this.queue.then(
      () =>
        new Promise<{ uci: string; score: number }[]>((resolve, reject) => {
          if (this.closed) return reject(new Error('Analysis cancelled'));
          this.fail = reject;
          const lines: { uci: string; score: number }[] = [];
          this.worker.onmessage = ({ data }: MessageEvent<string>) => {
            const info = data.match(/\bmultipv (\d+) .*?\bscore (cp|mate) (-?\d+)\b(?! (lower|upper)bound).*? pv (\S+)/);
            if (info) {
              const value = Number(info[3]);
              const score = info[2] === 'cp' ? value : value > 0 ? 100000 - value : -100000 - value;
              lines[Number(info[1]) - 1] = { uci: info[5], score };
            }
            if (data.startsWith('bestmove')) {
              this.worker.postMessage('setoption name MultiPV value 1');
              const found = lines.filter(Boolean).sort((a, b) => b.score - a.score);
              if (found.length) resolve(found);
              else reject(new Error('The engine found no move'));
            }
          };
          this.worker.postMessage(`setoption name MultiPV value ${count}`);
          this.worker.postMessage(`position fen ${fen}`);
          this.worker.postMessage(`go depth ${depth}`);
        }),
    );
    this.queue = run.catch(() => {});
    return run;
  }

  close() {
    this.closed = true;
    this.worker.terminate();
    this.fail?.(new Error('Analysis cancelled'));
  }
}
