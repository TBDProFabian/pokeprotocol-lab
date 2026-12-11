// Offline contract. Wire only after the server provides authoritative set and game metadata.
export class SupervisedSet {
  #room = null;
  #result = null;
  #completed = new Map();

  constructor(setId) {
    if (typeof setId !== 'string' || !setId) throw new Error('Missing authorized set identity');
    Object.defineProperty(this, 'setId', {value: setId});
  }

  get score() {
    const games = [...this.#completed.values()];
    return {wins: games.filter(r => r === 'win').length, losses: games.filter(r => r === 'loss').length};
  }

  get activeRoom() { return this.#room; }
  get outcome() { return this.#result; }

  admit({setId, game, room}) {
    if (setId !== this.setId || typeof room !== 'string' || !room) throw new Error('Unexpected set or room');
    if (this.#room === room && game === this.#completed.size + 1) return;
    if (this.#result || this.#room || this.#completed.has(room) ||
        game !== this.#completed.size + 1 || game > 3) throw new Error('Unexpected game transition');
    this.#room = room;
  }

  finish({setId, room, outcome}) {
    if (setId !== this.setId || !['win', 'loss', 'tie'].includes(outcome)) throw new Error('Invalid game result');
    if (this.#completed.has(room)) {
      if (this.#completed.get(room) === outcome) return;
      throw new Error('Contradictory terminal result');
    }
    if (!this.#room || room !== this.#room) throw new Error('Terminal result without active room');
    this.#completed.set(room, outcome);
    this.#room = null;
    const {wins, losses} = this.score;
    // No assumed server tie-break or fourth game.
    this.#result = wins === 2 ? 'win' : losses === 2 ? 'loss' :
      this.#completed.size === 3 ? 'unresolved' : null;
  }
}
