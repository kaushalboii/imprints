import { useEffect, useState } from 'react'
import HugeWord from './HugeWord'
import ButtonCustom from './ButtonCustom'
import {
  DEFAULT_MACHINE_ID,
  DEFAULT_REMOTE_URL,
  getRemoteVaultConfig,
  requestVaultAccess,
  saveWakeSettings,
  unlockServerVault,
} from '../services/memoryStore'

export default function ServerConnectOverlay({
  mode = 'auth', // 'auth' | 'offline' | 'request'
  subtitle = '',
  initialError = '',
  onUnlocked,
  onRetry,
  onUseSamples,
  onClose,
}) {
  const existing = getRemoteVaultConfig()
  const [tab, setTab] = useState(mode === 'request' ? 'request' : mode)
  const [url, setUrl] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [instaboxApiKey, setInstaboxApiKey] = useState(existing.instaboxApiKey || '')
  const [machineId, setMachineId] = useState('')
  const [showAdvanced, setShowAdvanced] = useState(false)

  // Request Access form state
  const [reqName, setReqName] = useState('')
  const [reqUsername, setReqUsername] = useState('')
  const [reqContact, setReqContact] = useState('')
  const [reqReason, setReqReason] = useState('')
  const [reqResult, setReqResult] = useState(null)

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
    setStatus('Waking private server...')
    try {
      const list = await unlockServerVault({
        username,
        password,
        url: url.trim() || DEFAULT_REMOTE_URL,
        instaboxApiKey,
        machineId: machineId.trim() || DEFAULT_MACHINE_ID,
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

  const handleRequestSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const result = await requestVaultAccess({
        name: reqName,
        desiredUsername: reqUsername,
        contact: reqContact,
        reason: reqReason,
        onStatus: setStatus,
      })
      setReqResult(result)
    } catch (err) {
      setError(err?.message || 'Could not submit access request.')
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
    setStatus('Saving key & waking server...')
    try {
      saveWakeSettings({
        url: url.trim() || DEFAULT_REMOTE_URL,
        instaboxApiKey,
        machineId: machineId.trim() || DEFAULT_MACHINE_ID,
      })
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
    setStatus('Waking private server...')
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
      aria-label={
        tab === 'offline'
          ? 'Private Server Offline'
          : tab === 'request'
            ? 'Request Vault Access'
            : 'Unlock Private Vault'
      }
      onClick={() => !busy && onClose?.()}
    >
      <div
        className="imprints-vault-card"
        style={{ width: 'min(450px, 100%)', position: 'relative' }}
        onClick={(e) => e.stopPropagation()}
      >
        {onClose && (
          <button
            type="button"
            className="imprints-modal-close"
            onClick={(e) => {
              e.stopPropagation()
              onClose()
            }}
            aria-label="Close"
            style={{ position: 'absolute', top: 14, right: 14, zIndex: 20 }}
          >
            ✕
          </button>
        )}

        <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4, opacity: 0.92, pointerEvents: 'none' }}>
          <HugeWord word="imprints" enter style={{ '--huge-height': '38px' }} />
        </div>

        <div>
          <h2 className="title6">
            {tab === 'offline'
              ? 'Private Server Offline'
              : tab === 'request'
                ? 'Request Your Own Space'
                : 'Unlock Private Vault'}
          </h2>
          <p className="caption" style={{ color: 'var(--neutral-content-support)', marginTop: 6, lineHeight: 1.45 }}>
            {tab === 'offline'
              ? 'Your private memories remain safely stored on your server. Wake the server or view the sample gallery.'
              : tab === 'request'
                ? 'Request a private Imprints memory space from Kaushal. Once approved, sign in with your assigned username & password.'
                : subtitle || 'Enter your vault password to unlock and sync your private memories.'}
          </p>
        </div>

        {tab !== 'offline' && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
            <button
              type="button"
              className={`imprints-pill-btn ${tab === 'auth' ? 'imprints-pill-btn-primary' : ''}`.trim()}
              onClick={() => {
                setTab('auth')
                setError('')
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={`imprints-pill-btn ${tab === 'request' ? 'imprints-pill-btn-primary' : ''}`.trim()}
              onClick={() => {
                setTab('request')
                setError('')
              }}
            >
              Request Access
            </button>
          </div>
        )}

        {tab === 'offline' && (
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

        {tab === 'auth' && (
          <form onSubmit={handleSubmit} autoComplete="off" style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
            <div className="imprints-field">
              <label>Username</label>
              <input
                type="text"
                name="imprints_vault_user"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                readOnly
                onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
                autoFocus
                className="imprints-input"
                placeholder="Enter username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value)
                  setError('')
                }}
                required
              />
            </div>

            <div className="imprints-field">
              <label>Password</label>
              <input
                type="password"
                name="imprints_vault_pass"
                autoComplete="new-password"
                readOnly
                onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
                className="imprints-input"
                placeholder="Enter password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setError('')
                }}
                required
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
              {showAdvanced ? 'Hide advanced options' : 'Advanced: custom server or auto-wake key'}
            </button>

            {showAdvanced && (
              <>
                <div className="imprints-field">
                  <label>Custom Server URL (Optional)</label>
                  <input
                    type="url"
                    className="imprints-input"
                    placeholder="Leave blank to use default vault server"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                  />
                </div>
                <div className="imprints-field">
                  <label>Auto-Wake API Key (Optional)</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    className="imprints-input"
                    placeholder="Optional API key"
                    value={instaboxApiKey}
                    onChange={(e) => setInstaboxApiKey(e.target.value)}
                  />
                </div>
                <div className="imprints-field">
                  <label>Machine ID (Optional)</label>
                  <input
                    className="imprints-input"
                    placeholder="Leave blank for default"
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
                disabled={busy || !username.trim() || !password.trim()}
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

        {tab === 'request' && !reqResult && (
          <form onSubmit={handleRequestSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
            <div className="imprints-field">
              <label>Your Name</label>
              <input
                className="imprints-input"
                placeholder="e.g. Arjun Kumar"
                value={reqName}
                onChange={(e) => setReqName(e.target.value)}
                required
              />
            </div>
            <div className="imprints-field">
              <label>Preferred Username</label>
              <input
                className="imprints-input"
                placeholder="e.g. arjun"
                value={reqUsername}
                onChange={(e) => setReqUsername(e.target.value)}
              />
            </div>
            <div className="imprints-field">
              <label>Your Email (to receive your login)</label>
              <input
                type="email"
                className="imprints-input"
                placeholder="you@example.com"
                value={reqContact}
                onChange={(e) => setReqContact(e.target.value)}
                required
              />
            </div>
            <div className="imprints-field">
              <label>Message (Optional)</label>
              <textarea
                className="imprints-textarea"
                style={{ minHeight: 54 }}
                placeholder="Briefly share why you'd like your own private space..."
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 4, flexWrap: 'wrap' }}>
              <ButtonCustom
                type="submit"
                variant="primary"
                size="s"
                style={{ '--button-custom-height': 'var(--core-40)' }}
                disabled={busy || !reqName.trim() || !reqContact.trim()}
                label={busy ? 'Sending...' : 'Request Access'}
              />
              {onClose && (
                <ButtonCustom
                  type="button"
                  variant="outline"
                  size="s"
                  style={{ '--button-custom-height': 'var(--core-40)', '--button-custom-surface': 'var(--neutral-surface-main)' }}
                  disabled={busy}
                  label="Cancel"
                  onClick={onClose}
                />
              )}
            </div>
          </form>
        )}

        {tab === 'request' && reqResult && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'center' }}>
            <p className="body" style={{ fontSize: 'var(--size-small)', color: 'var(--neutral-content-body)', lineHeight: 1.5 }}>
              {reqResult.emailedOwner || reqResult.notifiedViaGitHub
                ? 'Your request has been sent to Kaushal via email! Once approved, you will receive your username and password.'
                : reqResult.savedOnServer
                  ? 'Your request was saved on the server. Click below to send an email directly to Kaushal as well (no GitHub needed).'
                  : 'Click below to email your request directly to Kaushal (no GitHub account needed).'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
              <a
                href={reqResult.mailtoUrl}
                className="imprints-pill-btn imprints-pill-btn-primary"
                style={{ textDecoration: 'none' }}
              >
                Send Email to Kaushal
              </a>
              <button
                type="button"
                className="imprints-pill-btn"
                onClick={() => {
                  navigator.clipboard?.writeText(reqResult.copyText || '').catch(() => {})
                  setStatus('Copied request details!')
                  setTimeout(() => setStatus(''), 2000)
                }}
              >
                Copy Details
              </button>
            </div>
            <a
              href={reqResult.githubIssueUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="caption"
              style={{ color: 'var(--neutral-content-support)', textDecoration: 'underline' }}
            >
              Have GitHub? Send via GitHub Issue instead
            </a>
          </div>
        )}

        {tab === 'offline' && showAdvanced && (
          <form onSubmit={handleSaveWakeOnly} style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}>
            <div className="imprints-field">
              <label>Server URL</label>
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
              <label>Machine ID</label>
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
