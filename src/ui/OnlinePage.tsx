import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { connectLobby, type LobbyConnection } from '../online/session.ts'
import { PROTOCOL_VERSION, inviteUrl, partyHost, randomLobbyCode } from '../online/protocol.ts'
import type { PrepCommand } from '../online/protocol.ts'
import type { WireSnapshot } from '../online/authority.ts'
import { GflShield } from './GflShield.tsx'
import MatchPage from './MatchPage.tsx'

const NAME_KEY = 'gridiron.onlineName'

function useCoachName(): [string, (name: string) => void] {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  return [
    name,
    (next) => {
      localStorage.setItem(NAME_KEY, next)
      setName(next)
    },
  ]
}

/** Create or join an invite-code lobby. */
export function OnlineMenu() {
  const navigate = useNavigate()
  const [name, setName] = useCoachName()
  const [code, setCode] = useState('')
  const host = partyHost()
  const join = (room: string) => {
    const clean = room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
    if (!name.trim() || clean.length < 4) return
    setName(name.trim())
    navigate(`/lobby/${clean}`)
  }
  return (
    <div className="menu" data-testid="online-menu">
      <div className="menu__card panel">
        <GflShield size={72} className="menu__shield" />
        <h1 className="menu__title">
          <div>Online</div>
          <div>Lobby</div>
        </h1>
        {!host && <p className="menu__sub">Multiplayer needs the lobby server. Run npm run party:dev, or set VITE_PARTYKIT_HOST to the deployed workers.dev host.</p>}
        <label className="online__name">
          Your name
          <input data-testid="online-name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="Coach" />
        </label>
        <div className="menu__buttons">
          <button
            className="btn btn--gold"
            data-testid="create-lobby"
            disabled={!host || !name.trim()}
            onClick={() => {
              setName(name.trim())
              navigate(`/lobby/${randomLobbyCode()}`)
            }}
          >
            Create lobby
          </button>
          <form
            className="online__join"
            onSubmit={(e) => {
              e.preventDefault()
              join(code)
            }}
          >
            <input data-testid="join-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={8} aria-label="Lobby code" />
            <button className="btn" type="submit" disabled={!host || !name.trim() || code.replace(/[^A-Z0-9]/g, '').length < 4}>
              Join
            </button>
          </form>
          <button className="btn btn--ghost" onClick={() => navigate('/')}>
            Back
          </button>
        </div>
      </div>
    </div>
  )
}

/** Live lobby: waiting room, then the shared match. */
export function LobbyPage() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const [name, setName] = useCoachName()
  const [draft, setDraft] = useState('')
  const [snap, setSnap] = useState<WireSnapshot | null>(null)
  const [error, setError] = useState<string | null>(partyHost() ? null : 'No multiplayer host configured.')
  const [copied, setCopied] = useState(false)
  const conn = useRef<LobbyConnection | null>(null)
  const room = code.toUpperCase()

  useEffect(() => {
    if (!partyHost() || !name.trim()) return
    const next = connectLobby(room, name.trim())
    if (!next) return
    conn.current = next
    const off = next.subscribe((msg) => {
      if (msg.type === 'error') setError(msg.error)
      else {
        setError(null)
        setSnap(msg)
      }
    })
    return () => {
      off()
      next.close()
      conn.current = null
    }
  }, [room, name])

  const sendCommand = useCallback((action: PrepCommand) => {
    conn.current?.send({ v: PROTOCOL_VERSION, type: 'cmd', action })
  }, [])
  const sendDone = useCallback(() => {
    conn.current?.send({ v: PROTOCOL_VERSION, type: 'doneWatching' })
  }, [])
  const online = useMemo(() => {
    if (!snap?.state) return undefined
    return { synced: snap.state, serverNow: snap.serverNow, sendCommand, sendDone, bouts: snap.bouts, combatStartedAt: snap.combatStartedAt }
  }, [snap, sendCommand, sendDone])

  if (!name.trim()) {
    return (
      <div className="menu" data-testid="lobby-name">
        <div className="menu__card panel">
          <h1 className="menu__title">
            <div>{room}</div>
          </h1>
          <p className="menu__sub">Pick a name to join this lobby.</p>
          <form
            className="menu__buttons"
            onSubmit={(e) => {
              e.preventDefault()
              const next = draft.trim()
              if (next) setName(next)
            }}
          >
            <label className="online__name">
              Your name
              <input data-testid="lobby-name-input" value={draft} maxLength={24} autoFocus onChange={(e) => setDraft(e.target.value)} placeholder="Coach" />
            </label>
            <button className="btn btn--gold" type="submit" disabled={!draft.trim()}>
              Join lobby
            </button>
          </form>
        </div>
      </div>
    )
  }

  if (snap?.state && online) return <MatchPage online={online} />

  const inviteLink = inviteUrl(room)
  return (
    <div className="menu" data-testid="lobby">
      <div className="menu__card panel online__lobby">
        <h1 className="menu__title">
          <div>{room}</div>
        </h1>
        <p className="menu__sub">{error ?? (snap ? 'Waiting for the host to start. Empty seats are filled with AI.' : 'Connecting…')}</p>
        <button
          className="btn"
          data-testid="copy-invite"
          onClick={() => {
            void navigator.clipboard.writeText(inviteLink).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            })
          }}
        >
          {copied ? 'Copied' : 'Copy invite link'}
        </button>
        <ul className="online__seats" data-testid="lobby-seats">
          {(snap?.seats ?? []).map((s) => (
            <li key={s.name}>
              {s.name}
              {s.host ? ' · host' : ''}
              {s.you ? ' · you' : ''}
              {!s.connected ? ' · disconnected' : ''}
            </li>
          ))}
        </ul>
        <div className="menu__buttons">
          {snap?.youAreHost && (
            <button className="btn btn--gold" data-testid="start-lobby" onClick={() => conn.current?.send({ v: PROTOCOL_VERSION, type: 'start' })}>
              Start match
            </button>
          )}
          <button className="btn btn--ghost" onClick={() => navigate('/online')}>
            Leave
          </button>
        </div>
      </div>
    </div>
  )
}
