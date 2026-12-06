import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { winChance, type Evaluation, type GameAnalysis } from './analysis';
import { errorType } from './patterns';

/**
 * Plain-English reasons for a move's grade: what it allowed or missed, with the moves that
 * show it. Built from the engine's evaluations and best lines; nothing leaves the browser.
 */
export interface Explanation {
  /** One or two sentences. */
  text: string;
  /** The mover's winning chance before and after, in percent. */
  swing?: [number, number];
}

const NAME: Record<PieceSymbol, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

function play(fen: string, uci: string | undefined) {
  if (!uci) return undefined;
  try {
    const chess = new Chess(fen);
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { chess, move };
  } catch {
    return undefined;
  }
}

/** "winning", "about equal", ... for the mover's winning chance. */
function standing(win: number) {
  if (win >= 0.9) return 'winning';
  if (win >= 0.65) return 'better';
  if (win >= 0.35) return 'about equal';
  if (win >= 0.1) return 'worse';
  return 'losing';
}

const list = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);

/** What the engine's best move would have achieved, as a clause: "wins the knight". */
function gain(best: ReturnType<typeof play>, before: Evaluation, white: boolean) {
  if (!best) return 'kept the advantage';
  const mate = before.mate !== undefined && (white ? before.mate > 0 : before.mate < 0);
  if (mate) return `forces mate in ${Math.abs(before.mate!)}`;
  if (best.move.captured) return `wins the ${NAME[best.move.captured]}`;
  if (best.chess.inCheck()) return 'gives a strong check';
  return 'keeps the pressure';
}

/** `you` is the player's colour: the other side's moves are described as theirs. */
export function explainMove(analysis: GameAnalysis, i: number, you?: 'white' | 'black'): Explanation {
  const m = analysis.moves[i];
  const own = !you || m?.color === you;
  const your = own ? 'your' : 'their';
  const before = analysis.evals[i];
  const after = analysis.evals[i + 1];
  if (!m || !before || !after) return { text: '' };
  const white = m.color === 'white';
  const mine = (e: Evaluation) => (white ? winChance(e) : 1 - winChance(e));
  const swing: [number, number] = [Math.round(mine(before) * 100), Math.round(mine(after) * 100)];
  const played = play(m.fenBefore, m.uci);
  const best = play(m.fenBefore, m.best);
  const bestSan = m.bestSan ?? best?.move.san;
  const reply = played ? play(played.chess.fen(), after.best) : undefined;
  const replySan = reply?.move.san;
  const different = bestSan && bestSan !== m.san;

  switch (m.label) {
    case 'book':
      return { text: 'Opening theory: a well-known move in this position.' };
    case 'brilliant':
      return {
        text: `A sacrifice that works: you give up material and the position stays ${standing(mine(after))} for ${own ? 'you' : 'them'}.${replySan ? ` Taking it with ${replySan} runs into trouble.` : ''}`,
        swing,
      };
    case 'great': {
      const fallback = before.second ? Math.round(mine(before.second) * 100) : undefined;
      return {
        text: `The only good move here.${fallback !== undefined ? ` Anything else would have dropped ${your} winning chance to about ${fallback}%.` : ''}`,
        swing,
      };
    }
    case 'best':
      return {
        text: `The engine's top choice${played?.move.captured ? `, taking the ${NAME[played.move.captured]}` : played?.chess.inCheck() ? ', with check' : ''}.`,
      };
    case 'excellent':
    case 'good':
      return { text: different ? `A solid move. ${bestSan} was slightly more precise.` : 'A solid move.' };
  }

  // Inaccuracy, mistake, miss or blunder: say what went wrong.
  const type = errorType(analysis, i);
  let reason: string;
  switch (type) {
    case 'Allowed checkmate':
      reason = `${m.san} allows a forced mate${after.mate ? ` in ${Math.abs(after.mate)}` : ''}${replySan ? `, starting with ${replySan}` : ''}.`;
      break;
    case 'Missed checkmate':
      reason = `There was a forced mate${before.mate ? ` in ${Math.abs(before.mate)}` : ''}${bestSan ? `, starting with ${bestSan}` : ''}.`;
      break;
    case 'Moved a piece to where it can be taken':
      reason = `${m.san} puts ${your} ${played ? NAME[played.move.piece] : 'piece'} where it can be taken${replySan ? `: ${replySan} wins it` : ''}.`;
      break;
    case 'Left a piece undefended':
      reason = `${m.san} leaves ${your} ${reply?.move.captured ? `${NAME[reply.move.captured]} on ${reply.move.to}` : 'piece'} undefended${replySan ? `, and ${replySan} takes it` : ''}.`;
      break;
    case 'Lost material in a trade':
      reason = `${m.san} loses material in the exchange${replySan ? `: after ${replySan} ${own ? 'you come out' : 'they come out'} behind` : ''}.`;
      break;
    case 'Allowed a fork': {
      const targets = reply
        ? reply.chess
            .board()
            .flat()
            .filter((s) => s && s.color === played!.move.color && VALUE[s.type] >= 3 && reply.chess.attackers(s.square as Square, reply.move.color).includes(reply.move.to as Square))
            .map((s) => `${NAME[s!.type]}`)
        : [];
      reason = `${m.san} allows a fork${replySan ? `: ${replySan} attacks ${your} ${list(targets) || 'pieces'} at once` : ''}.`;
      break;
    }
    case 'Dropped a pawn':
      reason = `${m.san} drops a pawn${replySan ? `: ${replySan} takes it` : ''}.`;
      break;
    case 'Missed a capture':
      reason = `${bestSan ? `${bestSan} ${gain(best, before, white)}` : 'There was material to win'}, and ${m.san} lets it go.`;
      break;
    case 'Allowed a damaging check':
      reason = `${m.san} allows ${replySan ?? 'a check'}, a check that costs ${own ? 'you' : 'them'}.`;
      break;
    case 'Allowed a capture that wins later':
      reason = `${m.san} allows ${replySan ?? 'a capture'}, which wins material a few moves later.`;
      break;
    case 'Missed a check':
      reason = `${bestSan ? `${bestSan}, with check,` : 'A strong check'} was the move here.`;
      break;
    case 'Missed a quiet threat or plan':
      reason = `${m.san} misses the strongest idea${different ? `: ${bestSan} ${gain(best, before, white)}` : ''}.`;
      break;
    default:
      reason = `${m.san} weakens ${your} position${different ? `; ${bestSan} kept it together` : ''}.`;
  }

  if (m.label === 'miss')
    return {
      text: `${own ? 'Your opponent had just slipped, and this let the chance go.' : 'You had just slipped, and this let you off the hook.'}${different ? ` ${bestSan} ${gain(best, before, white)}.` : ''}${
        type.startsWith('Allowed') || type === 'Left a piece undefended' || type === 'Moved a piece to where it can be taken' || type === 'Dropped a pawn' ? ` Also, ${reason}` : ''
      }`,
      swing,
    };
  if (m.label === 'inaccuracy' && (type === 'Weakened the position' || type === 'Missed a quiet threat or plan'))
    return { text: `${m.san} lets some of ${your} edge slip.${different ? ` ${bestSan} was more precise.` : ''}`, swing };
  const better = different && !reason.includes(bestSan!) ? ` Better was ${bestSan}.` : '';
  return { text: reason + better, swing };
}

/** The reason alone, for puzzles: the answer is shown separately, so "Better was X." is dropped. */
export const puzzleWhy = (analysis: GameAnalysis, i: number) => explainMove(analysis, i).text.replace(/ Better was \S+\.$/, '');
