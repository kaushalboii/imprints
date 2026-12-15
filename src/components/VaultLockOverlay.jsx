import { useState } from 'react'
import HugeWord from './HugeWord'
import ButtonCustom from './ButtonCustom'

export default function VaultLockOverlay({ onUnlock }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    const ok = await onUnlock(pin)
    setBusy(false)
    if (!ok) {
      setError('Incorrect vault passcode')
      setPin('')
    }
  }

  return (
    <div className="imprints-vault-lock">
      <form onSubmit={submit} className="imprints-vault-card">
        <div style={{ width: 160, margin: '0 auto', opacity: 0.9 }}>
          <HugeWord word="imprints" enter />
        </div>
        <div>
          <h2 className="title6">Private Vault Locked</h2>
          <p className="caption" style={{ color: 'var(--neutral-content-support)', marginTop: 6 }}>
            Enter your passcode to decrypt and view your personal memories.
          </p>
        </div>
        <input
          type="password"
          autoFocus
          className="imprints-input"
          style={{ textAlign: 'center', fontSize: 16, letterSpacing: '0.2em' }}
          placeholder="••••"
          value={pin}
          onChange={(e) => {
            setPin(e.target.value)
            setError('')
          }}
        />
        {error && (
          <span className="caption" style={{ color: 'var(--color-content-error)' }}>
            {error}
          </span>
        )}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <ButtonCustom
            type="submit"
            variant="primary"
            size="m"
            disabled={busy || !pin}
            label={busy ? 'Checking...' : 'Unlock Vault'}
          />
        </div>
      </form>
    </div>
  )
}
