import { useEffect, useState } from 'react'
import HugeWord from './HugeWord'
import ButtonCustom from './ButtonCustom'
import {
  DEFAULT_MACHINE_ID,
  DEFAULT_REMOTE_URL,
  getRemoteVaultConfig,
  saveWakeSettings,
  unlockServerVault,
} from '../services/memoryStore'

export default function ServerConnectOverlay({
  mode = 'auth', // 'auth' | 'offline'
  subtitle = '',
  initialError = '',
  onUnlocked,
  onRetry,
  onUseSamples,
  onClose,
}) {
  const existing = getRemoteVaultConfig()
  const [url, setUrl] = useState(existing.url || DEFAULT_REMOTE_URL)
  const [password, setPassword] = useState('')
  const [instaboxApiKey, setInstaboxApiKey] = useState(existing.instaboxApiKey || '')
  const [machineId, setMachineId] = useState(existing.machineId || DEFAULT_MACHINE_ID)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState(initialError)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy && onClose) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    setStatus('Waking InstaBox server...')
    try {
      const list = await unlockServerVault({
        password,
        url,
        instaboxApiKey,
        machineId,
        onStatus: setStatus,
      })
      onUnlocked?.(list)
    } catch (err) {
      setError(err?.message || 'Could not unlock private vault.')
    } finally {
      setBusy(false)
      setStatus('')
    }
  }

  const handleSaveWakeOnly = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    setStatus('Saving key & waking InstaBox server...')
    try {
      saveWakeSettings({ url, instaboxApiKey, machineId })
      await onRetry?.(setStatus)
    } catch (err) {
      setError(err?.message || 'Server did not respond yet.')
    } finally {
      setBusy(false)
      setStatus('')
    }
  }

  const handleRetry = async () => {
    if (busy) return
    setError('')
    setBusy(true)
    setStatus('Waking InstaBox server...')
    try {
      await onRetry?.(setStatus)
    } catch (err) {
      setError(err?.message || 'Server did not respond yet.')
    } finally {
      setBusy(false)
      setStatus('')
    }
  }

  return (
    <div
      className="imprints-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'offline' ? 'InstaBox Server Offline' : 'Unlock Private Vault'}
      onClick={() => !busy && onClose?.()}
    >
      <div
        className="imprints-vault-card"
        style={{ width: 'min(440px, 100%)', position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        {onClose && (
          <button
            type="button"
            className="imprints-modal-close"
            onClick={() => !busy && onClose()}
            aria-label="Close"
            style={{ position: 'absolute', top: 16, right: 16 }}
          >
            ✕
          </button>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4, opacity: 0.92 }}>
          <HugeWord word="imprints" enter style={{ '--huge-height': '38px' }} />
        </div>

        <div>
          <h2 className="title6">
            {mode === 'offline' ? 'Private Server Offline' : 'Unlock Private Vault'}
          </h2>
          <p className="caption" style={{ color: 'var(--neutral-content-support)', marginTop: 6, lineHeight: 1.45 }}>
            {subtitle ||
              (mode === 'offline'
                ? 'Your private memories remain safely stored on your server. Wake the server or view the sample gallery.'
                : 'Enter your vault password to unlock and sync your private memories.')}
          </p>
        </div>

        {mode === 'offline' && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <ButtonCustom
              type="button"
              variant="primary"
              size="s"
              style={{ '--button-custom-height': 'var(--core-40)' }}
              disabled={busy}
              label={busy ? 'Waking...' : 'Wake & Retry'}
              onClick={handleRetry}
            />
            {onUseSamples && (
              <ButtonCustom
                type="button"
                variant="outline"
                size="s"
                style={{ '--button-custom-height': 'var(--core-40)', '--button-custom-surface': 'var(--neutral-surface-main)' }}
                disabled={busy}
                label="View Samples"
                onClick={onUseSamples}
              />
            )}
            <ButtonCustom
              type="button"
              variant="outline"
              size="s"
              style={{ '--button-custom-height': 'var(--core-40)', '--button-custom-surface': 'var(--neutral-surface-main)' }}
              label={showAdvanced ? 'Hide Settings' : 'Auto-Wake Key'}
              onClick={() => setShowAdvanced((v) => !v)}
            />
          </div>
        )}

        {mode === 'auth' && (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
            <div className="imprints-field">
              <label>Vault Password</label>
              <input
                type="password"
                autoFocus
                className="imprints-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setError('')
                }}
              />
            </div>

            <button
              type="button"
              className="caption"
              onClick={() => setShowAdvanced((v) => !v)}
              style={{
                background: 'none',
                border: 0,
                padding: 0,
                textAlign: 'left',
                color: 'var(--neutral-content-support)',
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              {showAdvanced ? 'Hide server & auto-wake options' : 'Advanced: server URL & InstaBox auto-wake key'}
            </button>

            {showAdvanced && (
              <>
                <div className="imprints-field">
                  <label>InstaBox Server URL</label>
                  <input
                    type="url"
                    className="imprints-input"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </div>
                <div className="imprints-field">
                  <label>InstaBox API Key (Optional — wakes even if stopped)</label>
                  <input
                    type="password"
                    className="imprints-input"
                    placeholder="ibk_..."
                    value={instaboxApiKey}
                    onChange={(e) => setInstaboxApiKey(e.target.value)}
                  />
                </div>
                <div className="imprints-field">
                  <label>InstaBox Machine ID</label>
                  <input
                    className="imprints-input"
                    value={machineId}
                    onChange={(e) => setMachineId(e.target.value)}
                  />
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
              <ButtonCustom
                type="submit"
                variant="primary"
                size="s"
                style={{ '--button-custom-height': 'var(--core-40)' }}
                disabled={busy || !password.trim()}
                label={busy ? 'Unlocking...' : 'Unlock Vault'}
              />
              {onClose && (
                <ButtonCustom
                  type="button"
                  variant="outline"
                  size="s"
                  style={{ '--button-custom-height': 'var(--core-40)', '--button-custom-surface': 'var(--neutral-surface-main)' }}
                  disabled={busy}
                  label="Continue with Samples"
                  onClick={onClose}
                />
              )}
            </div>
          </form>
        )}

        {mode === 'offline' && showAdvanced && (
          <form onSubmit={handleSaveWakeOnly} style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}>
            <div className="imprints-field">
              <label>InstaBox Server URL</label>
              <input
                type="url"
                className="imprints-input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
            </div>
            <div className="imprints-field">
              <label>InstaBox API Key (ibk_...)</label>
              <input
                type="password"
                className="imprints-input"
                placeholder="ibk_..."
                value={instaboxApiKey}
                onChange={(e) => setInstaboxApiKey(e.target.value)}
              />
            </div>
            <div className="imprints-field">
              <label>InstaBox Machine ID</label>
              <input
                className="imprints-input"
                value={machineId}
                onChange={(e) => setMachineId(e.target.value)}
              />
            </div>
            <button type="submit" className="imprints-pill-btn imprints-pill-btn-primary" disabled={busy}>
              {busy ? 'Waking...' : 'Save & Wake'}
            </button>
          </form>
        )}

        {status && (
          <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
            {status}
          </span>
        )}
        {error && (
          <span className="caption" style={{ color: 'var(--color-content-error)' }}>
            {error}
          </span>
        )}
      </div>
    </div>
  )
}
