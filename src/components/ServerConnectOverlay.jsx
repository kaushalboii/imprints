import { useState } from 'react'
import HugeWord from './HugeWord'
import ButtonCustom from './ButtonCustom'
import {
  DEFAULT_MACHINE_ID,
  DEFAULT_REMOTE_URL,
  getRemoteVaultConfig,
  setRemoteVaultConfig,
  testRemoteVaultConnection,
} from '../services/memoryStore'

export default function ServerConnectOverlay({ mode = 'auth', initialError = '', onConnected, onRetry }) {
  const existing = getRemoteVaultConfig()
  const [url, setUrl] = useState(existing.url || DEFAULT_REMOTE_URL)
  const [token, setToken] = useState(existing.token || '')
  const [instaboxApiKey, setInstaboxApiKey] = useState(existing.instaboxApiKey || '')
  const [machineId, setMachineId] = useState(existing.machineId || DEFAULT_MACHINE_ID)
  const [showAdvanced, setShowAdvanced] = useState(mode === 'offline' && !existing.instaboxApiKey)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState(initialError)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    setStatus('Waking InstaBox server...')
    try {
      await testRemoteVaultConnection({
        url,
        token,
        instaboxApiKey,
        machineId,
        onStatus: setStatus,
      })
      setRemoteVaultConfig({ url, token, instaboxApiKey, machineId })
      await onConnected?.()
    } catch (err) {
      setError(err?.message || 'Could not reach your InstaBox server.')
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
    <div className="imprints-vault-lock">
      <div className="imprints-vault-card" style={{ width: 'min(440px, 100%)' }}>
        <div style={{ width: 160, margin: '0 auto', opacity: 0.9 }}>
          <HugeWord word="imprints" enter />
        </div>

        <div>
          <h2 className="title6">
            {mode === 'offline' ? 'InstaBox Server Paused or Offline' : 'Connect InstaBox Storage'}
          </h2>
          <p className="caption" style={{ color: 'var(--neutral-content-support)', marginTop: 6, lineHeight: 1.45 }}>
            {mode === 'offline'
              ? 'Your memories live safely on /data/imprints-vault. Wake your InstaBox server to sync automatically.'
              : 'Enter your Vault Bearer token once. This browser will auto-wake and sync directly with your InstaBox server on every visit.'}
          </p>
        </div>

        {mode === 'offline' && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
            <ButtonCustom
              type="button"
              variant="primary"
              size="m"
              disabled={busy}
              label={busy ? 'Waking...' : 'Wake & Retry Sync'}
              onClick={handleRetry}
            />
            <button
              type="button"
              className="imprints-pill-btn"
              onClick={() => setShowAdvanced((v) => !v)}
            >
              {showAdvanced ? 'Hide Settings' : 'Server / Key Settings'}
            </button>
          </div>
        )}

        {(mode === 'auth' || showAdvanced) && (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
            <div className="imprints-field">
              <label>Vault Bearer Token</label>
              <input
                type="password"
                autoFocus={mode === 'auth'}
                className="imprints-input"
                placeholder="imp_..."
                value={token}
                onChange={(e) => {
                  setToken(e.target.value)
                  setError('')
                }}
              />
            </div>

            {mode === 'auth' && (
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
                {showAdvanced ? 'Hide server & auto-wake options' : 'Server URL & InstaBox Auto-Wake API Key (optional)'}
              </button>
            )}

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

            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
              <ButtonCustom
                type="submit"
                variant="primary"
                size="m"
                disabled={busy || !token.trim()}
                label={busy ? 'Connecting...' : mode === 'offline' ? 'Save & Wake' : 'Connect & Sync'}
              />
            </div>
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
