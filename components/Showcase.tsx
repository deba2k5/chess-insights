'use client';
import { Chess } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { BOARD } from '@/lib/theme';
import { gradeIcon } from './MatchParts';

// Morphy vs the Duke of Brunswick and Count Isouard, Paris 1858, up to 16. Qb8+!!
const OPERA = 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+';
const chess = new Chess();
for (const san of OPERA.split(' ')) chess.move(san);
const POSITION = chess.fen();

/** A famous brilliant move, shown the way the game review shows one. */
export default function Showcase() {
  return (
    <figure className="showcase">
      <div className="board">
        <Chessboard
          options={{
            ...BOARD,
            id: 'showcase',
            position: POSITION,
            allowDragging: false,
            squareRenderer: gradeIcon('b8', 'brilliant', 'b3'),
          }}
        />
      </div>
      <figcaption>
        <b>16. Qb8+!!</b> Morphy gives up his queen and mates next move. Paris, 1858.
      </figcaption>
    </figure>
  );
}
