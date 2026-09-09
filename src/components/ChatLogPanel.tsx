import { useRef } from 'react'
import { canWatch, type ActivityEntry } from '../hooks/useChatLog'

interface Props {
  watching: string | null
  activity: ActivityEntry[]
  onWatch: () => void
  onStop: () => void
  onImport: (file: File) => void
}

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** Journal panel for pulling bazaar orders straight out of Minecraft's chat log. */
export function ChatLogPanel({ watching, activity, onWatch, onStop, onImport }: Props) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <section className="panel">
      <div className="panel-title">
        Auto-log from Minecraft
        {watching && <span className="up">● watching {watching}</span>}
      </div>
      <div className="chatlog-actions">
        {canWatch &&
          (watching ? (
            <button className="btn" onClick={onStop}>
              Stop watching
            </button>
          ) : (
            <button className="btn btn-primary" onClick={onWatch}>
              Watch latest.log
            </button>
          ))}
        <button className="btn" onClick={() => input.current?.click()}>
          Import a log file
        </button>
        <input
          ref={input}
          type="file"
          accept=".log,.txt,text/plain"
          hidden
          aria-label="Log file"
          onChange={(e) => {
            if (e.target.files?.[0]) onImport(e.target.files[0])
            e.target.value = ''
          }}
        />
      </div>
      <p className="qnote event-note">
        Buy orders, fills, sell offers, sales and cancellations show up in the journal on their own. The log is at{' '}
        <code>~/Library/Application Support/minecraft/logs/latest.log</code> on macOS and{' '}
        <code>%APPDATA%\.minecraft\logs\latest.log</code> on Windows (press ⌘⇧. in the picker to see hidden folders).
        Other launchers keep their own logs folder. Nothing leaves your browser.
        {!canWatch && ' Live watching needs Chrome or Edge, other browsers can still import the file.'}
      </p>
      {activity.length > 0 && (
        <ul className="chatlog-activity">
          {activity.map((a, i) => (
            <li key={i} className={a.ok ? '' : 'muted'}>
              <span className="num muted">{time(a.at)}</span> {a.ok ? '✓' : '–'} {a.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
