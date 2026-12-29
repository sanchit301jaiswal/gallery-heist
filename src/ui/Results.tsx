import { live, net } from '../store'

/** The round should say why it ended, not leave the player to work it out. */
function why(snap: any) {
  const n = snap.scores?.thieves ?? 0
  const jailed = snap.scores?.security ?? 0
  const thieves = (snap.players || []).filter((p: any) => p.team === 'thief').length
  switch (snap.endReason) {
    case 'target': return `${n} of ${snap.target} works out the door. The collection is gone.`
    case 'jailed': return `Every thief in the cell - ${jailed} of ${thieves}. The gallery held.`
    case 'fired': return 'Security made three wrong arrests and was fired. The thieves walk out.'
    case 'clock': return `The clock ran out with ${n} of ${snap.target} out the door. The gallery held.`
    default: return snap.winner === 'thieves' ? 'The collection left the building.' : 'The gallery held.'
  }
}

export function Results() {
  const snap = live.snap!
  const me = snap.players.find(p => p.id === live.myId)
  const host = snap.hostId === live.myId
  const won = me && snap.winner ? me.team === snap.winner : false
  const thieves = snap.players.filter(p => p.team === 'thief')
  // no points, no score bar: the round is counted, the way the gallery counts it
  const score = (p: any) => (p.team === 'thief' ? p.stats.banked : p.stats.arrests)
  const sorted = [...snap.players].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))

  return (
    <div className="results">
      <div className="res-card">
        <div className={'res-kicker ' + (snap.winner || '')}>
          {snap.winner === 'thieves' ? 'THE COLLECTION IS GONE' : 'THE GALLERY HELD'}
        </div>
        <h2>{snap.winner === 'thieves' ? 'Thieves win' : 'Security wins'}</h2>
        <p className="res-why">{why(snap)}</p>
        {me && <p className="res-you">{won ? 'Your team took it.' : 'Your team lost this one.'}</p>}
        <div className="res-score">
          <div><span>Stolen</span><b>{snap.scores.thieves}</b><i>of {snap.target}</i></div>
          <div><span>Jailed</span><b>{snap.scores.security}</b><i>of {thieves.length} thieves</i></div>
        </div>
        <table className="res-table">
          <thead><tr><th>Player</th><th>Team</th><th>Out the door</th><th>Arrests</th><th>Fakes found</th></tr></thead>
          <tbody>
            {sorted.map(p => (
              <tr key={p.id} className={p.id === live.myId ? 'me' : ''}>
                <td><span className="dot" style={{ background: p.color }} />{p.name}</td>
                <td>{p.team === 'thief' ? 'Thief' : 'Security'}</td>
                <td>{p.stats.banked}</td>
                <td>{p.stats.arrests}</td>
                <td>{p.stats.found}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {host
          ? <button className="btn primary big" onClick={() => net.rematch()}>Rematch</button>
          : <p className="dim">Waiting for the host to start a rematch…</p>}
      </div>
    </div>
  )
}
