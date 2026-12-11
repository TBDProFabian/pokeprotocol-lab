// The captured protocol has no authenticated structured owner-pause field.
// Search state is authoritative for room membership only.
export function ownerPause(frame) {
 const popups=frame.split(/\r?\n/).filter(line=>line.startsWith('|popup|'));
 if (!popups.length) return undefined;
 return popups.every(line=>line==='|popup|Your owner has paused this bot') ? true : false;
}

export function searchIsEmpty(line) {
 const state=JSON.parse(line.slice('|updatesearch|'.length));
 const games=state?.games;
 if (!games || typeof games!=='object' || Array.isArray(games)) throw Error('Malformed search state');
 return Object.keys(games).length===0;
}
