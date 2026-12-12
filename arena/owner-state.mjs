// The captured protocol has no authenticated structured owner-pause field.
// Search state is authoritative for room membership only.
// Exact owner-pause notice from https://vgc.bot/docs/protocol.md (owner supplied Dec 11).
export const OWNER_PAUSE_NOTICE = "|popup|This bot's owner paused it: the arena starts nothing new for it until they resume it from their account. It plays what it is playing, and the rest of any best-of set it is in.";
export function ownerPause(frame) {
 const popups=frame.split(/\r?\n/).filter(line=>line.startsWith('|popup|'));
 if (!popups.length) return undefined;
 return popups.every(line=>line===OWNER_PAUSE_NOTICE) ? true : false;
}

export function searchIsEmpty(line) {
 const state=JSON.parse(line.slice('|updatesearch|'.length));
 if (!state || typeof state!=='object' || Array.isArray(state) || !Object.hasOwn(state,'games')) throw Error('Malformed search state');
 const games=state.games;
 if (games===null) return true;
 if (!games || typeof games!=='object' || Array.isArray(games)) throw Error('Malformed search state');
 return Object.keys(games).length===0;
}
