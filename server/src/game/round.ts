import type {
  Player,
  PlayerResult,
  RoundState,
  ShiftLevel,
  ShiftState,
} from "@steady-taxi/protocol";

export class UnknownPlayerError extends Error {}
/** The round is not in a state in which that can be done. */
export class NotNowError extends Error {}

/** How long, in milliseconds on the game's clock, the round's timed steps last. */
export type RoundTiming = {
  countdown: number;
  results: number;
  /** How long the ready wait for the rest before those are left out of the round. */
  waitForUnready: number;
};

const COLORS = ["#4aa8ff", "#ff6b6b", "#6fd08c", "#c58bff", "#ff9f43", "#5ad6d6"];

type Hooks = {
  taxis: () => number[];
  /** Whether a taxi stands placed on the map. */
  isPlaced: (taxi: number) => boolean;
  shift: () => ShiftState;
  beginShift: (level: ShiftLevel, now: number) => void;
};

/**
 * The game as the city runs it. In the lobby players join, take taxis, place them and
 * say they are ready; a countdown then leads into the shift, and after it the results
 * are shown before the next lobby. Left to itself the city takes each step when it is due.
 */
export class Round {
  automatic = true;
  level: ShiftLevel = "busy";

  private phase: RoundState["phase"] = "lobby";
  private players: Player[] = [];
  private phaseEndsAt: number | null = null;
  private someReadySince: number | null = null;
  private results: PlayerResult[] = [];
  private nextId = 1;
  /** The name of the player each taxi was brought for, of those brought for somebody. */
  private readonly broughtFor = new Map<number, string>();

  private readonly hooks: Hooks;
  private readonly timing: RoundTiming;

  constructor(hooks: Hooks, timing: RoundTiming) {
    this.hooks = hooks;
    this.timing = timing;
  }

  get snapshot(): RoundState {
    return {
      phase: this.phase,
      players: this.players,
      level: this.level,
      automatic: this.automatic,
      phaseEndsAt: this.phaseEndsAt,
      results: this.results,
    };
  }

  /** A taxi has joined the fleet; one brought for a player by name goes to that player, now or when they join. */
  taxiJoined(taxi: number, owner?: string) {
    if (!owner) return;
    this.broughtFor.set(taxi, owner);
    const player = this.players.find((other) => sameName(other.name, owner));
    if (player) this.take(player.id, taxi);
  }

  taxiLeft(taxi: number) {
    this.broughtFor.delete(taxi);
    this.change((player) => {
      const taxis = player.taxis.filter((other) => other !== taxi);
      return { ...player, taxis, ready: player.ready && taxis.length > 0 };
    });
  }

  /**
   * Adds a player, with the taxis brought for them. One for whom none was brought gets the
   * first taxi that nobody has taken and that was brought for nobody, if there is one.
   */
  join(name: string): Player {
    const taken = new Set(this.players.map((player) => player.color));
    const free = this.freeTaxis();
    const own = free.filter((taxi) => sameName(this.broughtFor.get(taxi), name));
    const anyones = free.filter((taxi) => !this.broughtFor.has(taxi)).slice(0, 1);
    const player: Player = {
      id: this.nextId++,
      name,
      color: COLORS.find((color) => !taken.has(color)) ?? COLORS[0]!,
      taxis: own.length > 0 ? own : anyones,
      ready: false,
    };
    this.players = [...this.players, player];
    return player;
  }

  /** The player who has taken a taxi, if anybody has. */
  ownerOf(taxi: number) {
    return this.players.find((player) => player.taxis.includes(taxi));
  }

  leave(id: number) {
    this.player(id);
    this.players = this.players.filter((player) => player.id !== id);
  }

  /** Gives a taxi to a player, taking it from whoever had it. */
  take(id: number, taxi: number) {
    this.player(id);
    if (!this.hooks.taxis().includes(taxi)) throw new NotNowError(`there is no taxi ${taxi}`);
    this.change((player) => ({
      ...player,
      taxis:
        player.id === id
          ? [...new Set([...player.taxis, taxi])].sort((a, b) => a - b)
          : player.taxis.filter((other) => other !== taxi),
    }));
  }

  release(id: number, taxi: number) {
    this.player(id);
    this.change((player) =>
      player.id === id
        ? { ...player, taxis: player.taxis.filter((other) => other !== taxi) }
        : player,
    );
  }

  /** A player is ready once every taxi they have taken, and at least one, stands on the map. */
  setReady(id: number, ready: boolean) {
    const { taxis } = this.player(id);
    if (ready && this.phase !== "lobby" && this.phase !== "countdown") {
      throw new NotNowError("wait for the lobby");
    }
    if (ready && taxis.length === 0) throw new NotNowError("take a taxi first");
    if (ready && !taxis.every(this.hooks.isPlaced)) {
      throw new NotNowError("place your taxis on the map first");
    }
    this.change((player) => (player.id === id ? { ...player, ready } : player));
  }

  /** Starts the shift now, whoever is ready. */
  start(now: number) {
    if (this.hooks.shift().running) throw new NotNowError("a shift is already under way");
    this.begin(now);
  }

  /** Leaves the results for the lobby. */
  toLobby() {
    if (this.phase === "shift") throw new NotNowError("the shift is still under way");
    this.enterLobby();
  }

  /** Takes whichever step is due at this moment. */
  tick(now: number) {
    const running = this.hooks.shift().running;
    if (running && this.phase !== "shift") this.phase = "shift";
    if (this.phase === "shift") {
      if (!running) this.showResults(now);
      return;
    }
    if (this.phase === "results") {
      if (this.phaseEndsAt !== null && now >= this.phaseEndsAt) this.enterLobby();
      return;
    }

    const ready = this.players.filter((player) => player.ready);
    const allReady = ready.length > 0 && ready.length === this.players.length;
    if (this.phase === "countdown") {
      if (!allReady) this.enterLobby(false);
      else if (now >= this.phaseEndsAt!) this.begin(now);
      return;
    }
    if (!this.automatic) return;
    if (allReady) {
      this.phase = "countdown";
      this.phaseEndsAt = now + this.timing.countdown;
      return;
    }
    this.someReadySince = ready.length > 0 ? (this.someReadySince ?? now) : null;
    if (this.someReadySince !== null && now - this.someReadySince >= this.timing.waitForUnready) {
      this.players = ready;
    }
  }

  private begin(now: number) {
    this.phase = "shift";
    this.phaseEndsAt = null;
    this.someReadySince = null;
    this.hooks.beginShift(this.level, now);
  }

  private showResults(now: number) {
    this.phase = "results";
    this.phaseEndsAt = this.automatic ? now + this.timing.results : null;
    this.results = resultsOf(this.players, this.hooks.shift());
  }

  private enterLobby(unready = true) {
    this.phase = "lobby";
    this.phaseEndsAt = null;
    this.someReadySince = null;
    if (unready) this.change((player) => ({ ...player, ready: false }));
  }

  private freeTaxis() {
    const taken = new Set(this.players.flatMap((player) => player.taxis));
    return this.hooks.taxis().filter((taxi) => !taken.has(taxi));
  }

  private change(each: (player: Player) => Player) {
    this.players = this.players.map(each);
  }

  private player(id: number) {
    const player = this.players.find((other) => other.id === id);
    if (!player) throw new UnknownPlayerError(`there is no player ${id}`);
    return player;
  }
}

function sameName(a: string | undefined, b: string) {
  return a?.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Each player's takings, best first, and after them what taxis nobody had taken brought in. */
function resultsOf(players: Player[], shift: ShiftState): PlayerResult[] {
  const sum = (taxis: number[]) =>
    taxis
      .map((taxi) => shift.takings[taxi] ?? { earnings: 0, delivered: 0 })
      .reduce(
        (total, takings) => ({
          earnings: total.earnings + takings.earnings,
          delivered: total.delivered + takings.delivered,
        }),
        { earnings: 0, delivered: 0 },
      );
  const owned = new Set(players.flatMap((player) => player.taxis));
  const others = sum(
    Object.keys(shift.takings)
      .map(Number)
      .filter((taxi) => !owned.has(taxi)),
  );
  return [
    ...players
      .map(({ name, color, taxis }) => ({ name, color, ...sum(taxis) }))
      .sort((a, b) => b.earnings - a.earnings),
    ...(others.delivered > 0 ? [{ name: "Nobody's taxis", color: "#9aa7b8", ...others }] : []),
  ];
}
