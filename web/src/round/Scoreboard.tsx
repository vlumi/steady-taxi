import type { PlayerResult, RoundState, ShiftState } from "@steady-taxi/protocol";

/** Each player's takings: as they stand during a shift, and as they ended after it. */
export function Scoreboard({ round, shift }: { round: RoundState; shift: ShiftState }) {
  const rows = shift.running ? standings(round, shift) : round.results;
  if (rows.length === 0) return null;
  return (
    <table className="scoreboard">
      <caption>{shift.running ? "So far" : "Last shift"}</caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <th scope="row">
              <span className="dot" style={{ background: row.color }} /> {row.name}
            </th>
            <td>{row.delivered}</td>
            <td>{row.earnings.toFixed(2)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function standings(round: RoundState, shift: ShiftState): PlayerResult[] {
  return round.players
    .map(({ name, color, taxis }) => ({
      name,
      color,
      earnings: taxis.reduce((sum, taxi) => sum + (shift.takings[taxi]?.earnings ?? 0), 0),
      delivered: taxis.reduce((sum, taxi) => sum + (shift.takings[taxi]?.delivered ?? 0), 0),
    }))
    .sort((a, b) => b.earnings - a.earnings);
}
