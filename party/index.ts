import { routePartykitRequest, Server, type Connection } from 'partyserver'
import { OnlineRoom, type Outbound } from '../src/online/authority.ts'
import { PROTOCOL_VERSION } from '../src/online/protocol.ts'

type Env = {
  /** Binding name `Main` keeps the client party path `/parties/main/:room`. */
  Main: DurableObjectNamespace<LobbyServer>
}

/** One room per invite code. In-memory state, so the object stays awake for the match. */
export class LobbyServer extends Server<Env> {
  static options = { hibernate: false }

  private game: OnlineRoom | null = null
  private timer: ReturnType<typeof setInterval> | null = null

  private roomGame(): OnlineRoom {
    if (!this.game) this.game = new OnlineRoom(this.name)
    return this.game
  }

  onConnect(conn: Connection) {
    if ([...this.getConnections()].length > 8) {
      conn.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'error', error: 'Lobby is full.' }))
      conn.close()
    }
  }

  onMessage(sender: Connection, message: ArrayBuffer | ArrayBufferView | string) {
    if (typeof message !== 'string') return
    this.ensureTimer()
    this.flush(this.roomGame().handle(sender.id, message, Date.now()))
  }

  onClose(conn: Connection) {
    this.flush(this.roomGame().disconnect(conn.id, Date.now()))
  }

  private ensureTimer() {
    if (this.timer) return
    this.timer = setInterval(() => {
      this.flush(this.roomGame().tick(Date.now()))
      if ([...this.getConnections()].length === 0 && this.timer) {
        clearInterval(this.timer)
        this.timer = null
      }
    }, 1000)
  }

  private flush(outs: Outbound[]) {
    for (const out of outs) {
      const json = JSON.stringify(out.msg)
      for (const conn of this.getConnections()) {
        if (conn.id !== out.to) continue
        conn.send(json)
        if (out.kick) conn.close()
      }
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (await routePartykitRequest(request, env)) || new Response('Not found', { status: 404 })
  },
}
