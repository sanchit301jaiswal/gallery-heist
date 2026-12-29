import { live, net } from '../store'

export function Results() {
  const snap = live.snap!
  const me = snap.players.find(p => p.id === live.myId)
  const host = snap.hostId === live.myId
  const won = me && snap.winner ? me.team === snap.winner : false
  const sorted = [...snap.players].sort((a, b) => (b.stats.value + b.stats.arrests * 40) - (a.stats.value + a.stats.arrests * 40))

  return (
    <div className="results">
      <div className="res-card">
        <div className={'res-kicker ' + (snap.winner || '')}>
          {snap.winner === 'thieves' ? 'THE COLLECTION IS GONE' : 'THE GALLERY HELD'}
        </div>
        <h2>{snap.winner === 'thieves' ? 'Thieves win' : 'Security wins'}</h2>
        {me && <p className="res-you">{won ? 'Your team took it.' : 'Your team lost this one.'}</p>}
        <div className="res-score">
          <div><span>Stolen</span><b>{snap.scores.thieves}</b><i>target {snap.target}</i></div>
          <div><span>Security</span><b>{snap.scores.security}</b><i>points</i></div>
        </div>
        <table className="res-table">
          <thead><tr><th>Player</th><th>Team</th><th>Stolen</th><th>Arrests</th><th>Fakes found</th></tr></thead>
          <tbody>
            {sorted.map(p => (
              <tr key={p.id} className={p.id === live.myId ? 'me' : ''}>
                <td><span className="dot" style={{ background: p.color }} />{p.name}</td>
                <td>{p.team === 'thief' ? 'Thief' : 'Security'}</td>
                <td>{p.stats.value}</td>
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
