// How battle events are cut for playback: a shot plays as one piece with
// every round of its burst and all they did, so it lands at once; a pod's
// moves made together play as one piece, so they walk at once.
import type { BattleEvent } from "../../tactical/battle";

/** Events that end a shot's run of results (the next thing done). */
export const NEXT_ACT: ReadonlySet<string> = new Set(["move", "throw", "door", "turn", "end"]);

/** Events that can come between a group's steps without ending it (Playback plays them with it). */
const IN_GROUP: ReadonlySet<string> = new Set(["door", "status", "heard"]);

/**
 * Battle events cut into what plays as one piece: a shot with every round
 * of its burst and all they did (glass, doors, a blast, hurt, deaths); a
 * group's moves (tactical/movement.ts moveTogether, a tile each in turn)
 * with the doors and calls between them, up to the next thing done;
 * anything else alone. The view's play() is handed a piece at a time.
 */
export function playbackPieces<E extends BattleEvent>(events: E[]): E[][] {
  const out: E[][] = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    const piece = [e];
    if (e.kind === "shot")
      for (let j = i + 1; j < events.length; j++) {
        const n = events[j]!;
        if (n.kind === "shot" ? !(e.burst && n.burst && n.unit === e.unit) : NEXT_ACT.has(n.kind))
          break;
        piece.push(n);
        i = j;
      }
    if (e.kind === "move" && e.group !== undefined) {
      // To the group's last step: what follows it is played on its own.
      let last = i;
      for (let j = i + 1; j < events.length; j++) {
        const n = events[j]!;
        if (n.kind === "move" && n.group === e.group) last = j;
        else if (!IN_GROUP.has(n.kind)) break;
      }
      piece.push(...events.slice(i + 1, last + 1));
      i = last;
    }
    out.push(piece);
  }
  return out;
}
