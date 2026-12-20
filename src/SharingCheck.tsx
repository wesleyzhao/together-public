import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Circle, Cloud, LoaderCircle, RefreshCw, Smartphone } from 'lucide-react'
import { feedback } from './feedback'
import { plugin } from './social'

type Check = Awaited<ReturnType<typeof plugin.checkSharing>>
type Action = Parameters<typeof plugin.checkSharing>[0]['action']

export function SharingCheck({ back }: { back: () => void }) {
  const [result, setResult] = useState<Check>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const active = useRef(false)

  async function run(action: Action, current?: Check) {
    if (active.current) return
    active.current = true
    setBusy(true)
    setError('')
    setRemoving(false)
    try {
      const next = await plugin.checkSharing({ action, checkID: current?.checkID })
      if (!next?.state) throw new Error('Update Together on both devices and try again.')
      setResult(next)
      if (
        panel.current &&
        (action === 'start' ||
          action === 'reply' ||
          (next.state === 'received' && current?.state !== 'received' && current))
      )
        feedback(next.state === 'unverified' ? 'error' : 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t reach iCloud. Try again.')
      if (panel.current && action !== 'inspect') feedback('error')
    } finally {
      setBusy(false)
      active.current = false
    }
  }
  useEffect(() => {
    void run('inspect')
  }, [])
  const state = result?.state
  const started = !!result?.checkID
  const verified = started && state !== 'unverified' && state !== 'none' && !error && !busy
  const received = verified && state === 'received'
  const outstanding = state === 'waiting' || state === 'shared'
  return (
    <div className="form-body cloud-check" ref={panel}>
      <button className="setting-link" onClick={back}>
        <ArrowLeft size={17} /> Back
      </button>
      <Cloud className="probe-mark" size={38} />
      <h3>Test iCloud sharing</h3>
      <p>
        A separate test uses a sample photo, a like, a comment, an answer and a workout summary. Your own
        activity stays out of it.
      </p>
      <div role="status" className="check-results" aria-live="polite">
        <div>
          {verified ? <Check /> : <Circle />}
          <span>
            This iCloud account
            <small>
              {verified ? 'Five test posts read back from iCloud' : 'Private save and readback'}
            </small>
          </span>
        </div>
        <div>
          {received ? <Check /> : <Circle />}
          <span>
            Two Apple accounts
            <small>
              {received
                ? 'All five replies reached the original account'
                : state === 'waiting'
                  ? 'Waiting for your second account to join'
                  : state === 'shared'
                    ? 'Joined. Waiting for the test replies.'
                    : 'Requires a private test invitation'}
            </small>
          </span>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!error && state === 'unverified' && (
        <p role="alert">
          The test is incomplete. Refresh to check again, or delete this test and start a new one.
        </p>
      )}
      {busy ? (
        <p className="probe-busy" role="status">
          <LoaderCircle className="spinning" size={18} /> Checking iCloud…
        </p>
      ) : removing ? (
        <>
          <p>
            Delete only these test posts and their iCloud share? Your regular album, posts and workout
            logs stay intact.
          </p>
          <button className="primary" onClick={() => void run('remove', result)}>
            Delete test now
          </button>
          <button className="muted-button" onClick={() => setRemoving(false)}>
            Cancel
          </button>
        </>
      ) : (
        <>
          {state === 'none' && !error && (
            <>
              <button className="primary" onClick={() => void run('start')}>
                Run private check
              </button>
              <p>No invitation is sent. Test posts stay in iCloud until you delete the test.</p>
            </>
          )}
          {verified && !result?.canReply && !received && (
            <p>
              {result?.reopened
                ? 'Verified again after reopening Together. Your test posts are still in iCloud.'
                : 'To check persistence, close Together completely, reopen it and come back here. Together will read these five posts from iCloud again.'}
            </p>
          )}
          {(started || error) && (
            <button className="setting-link" onClick={() => void run('inspect', result)}>
              <RefreshCw size={17} /> Refresh results
            </button>
          )}
          {verified && !received && (
            <details open={outstanding}>
              <summary>
                <Cloud size={17} /> Test a second Apple Account
              </summary>
              <p>
                Use a second Apple Account you control on another device running Together. In Apple’s
                sheet choose only that account. Open the invitation there and tap <b>Send test reply</b>,
                then refresh here.
              </p>
              <button className="secondary" onClick={() => void run('invite', result)}>
                {outstanding ? 'Manage test invitation' : 'Open test invitation'}
              </button>
            </details>
          )}
          {verified && (
            <details open={result?.canReply || result?.sameAccountReply}>
              <summary>
                <Smartphone size={17} /> Two devices, same account
              </summary>
              <p>
                {result?.sameAccountReply
                  ? 'A reply was saved under this Apple account.'
                  : result?.canReply
                    ? 'A private check was started elsewhere on this account. Send sample replies and refresh the first device.'
                    : 'Open Test iCloud sharing on your other device, send the sample replies and refresh here.'}{' '}
                This checks your private database only. A separate account is required to verify partner
                sharing.
              </p>
              {result?.canReply && !result.sameAccountReply && (
                <button className="secondary" onClick={() => void run('reply', result)}>
                  Reply on this device
                </button>
              )}
            </details>
          )}
          {started && (
            <button className="danger" onClick={() => setRemoving(true)}>
              Delete test data
            </button>
          )}
        </>
      )}
    </div>
  )
}
