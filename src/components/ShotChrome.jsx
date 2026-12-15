import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import ButtonCustom from './ButtonCustom'
import {
  clearRemoteVaultConfig,
  getRemoteVaultConfig,
  removeVaultPasscode,
  setRemoteVaultConfig,
  setVaultPasscode,
  syncWithRemoteVault,
  testRemoteVaultConnection,
} from '../services/memoryStore'

const VIEWS = [
  { id: 'flow', label: 'Flow' },
  { id: 'grid', label: 'Grid' },
  { id: 'map', label: 'Map' },
]

function RollSwitchLabel({ text }) {
  const chars = text.split('')
  return (
    <>
      <span className="shot-switch-text">{text}</span>
      <span className="shot-switch-roll" aria-hidden="true">
        <span className="shot-switch-roll-row">
          {chars.map((c, i) => (
            <span key={i} className="shot-switch-letter" style={{ '--letter-index': i }}>
              {c}
            </span>
          ))}
        </span>
        <span className="shot-switch-roll-row">
          {chars.map((c, i) => (
            <span key={i} className="shot-switch-letter" style={{ '--letter-index': i }}>
              {c}
            </span>
          ))}
        </span>
      </span>
    </>
  )
}

export default function ShotChrome({
  activeView,
  onChangeView,
  effectiveTheme = 'dark',
  onChangeTheme,
  memoriesCount,
  hasSamples,
  hasPasscode,
  modalOpen = false,
  onOpenUpload,
  onClearSamples,
  onRestoreSamples,
  onExportBackup,
  onImportBackup,
  onLockNow,
  onPasscodeChange,
  onMemoriesUpdated,
}) {
  const [aboutOpen, setAboutOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const [hoveredTheme, setHoveredTheme] = useState(null)
  const [switchReady, setSwitchReady] = useState(false)
  const [pillMetrics, setPillMetrics] = useState({ x: 0, width: 0 })
  const [pinInput, setPinInput] = useState('')
  const [pinStatus, setPinStatus] = useState('')
  const [importStatus, setImportStatus] = useState('')
  const [remoteCfg, setRemoteCfg] = useState(getRemoteVaultConfig)
  const [remoteUrlInput, setRemoteUrlInput] = useState(() => getRemoteVaultConfig().url)
  const [remoteTokenInput, setRemoteTokenInput] = useState(() => getRemoteVaultConfig().token)
  const [remoteBusy, setRemoteBusy] = useState(false)
  const [remoteStatus, setRemoteStatus] = useState('')
  const aboutRef = useRef(null)
  const themeRef = useRef(null)
  const importRef = useRef(null)
  const switchRef = useRef(null)
  const itemRefs = useRef({})

  useLayoutEffect(() => {
    const measure = () => {
      const btn = itemRefs.current[activeView]
      if (!btn || !switchRef.current) return
      setPillMetrics({ x: btn.offsetLeft, width: btn.offsetWidth })
      setSwitchReady(true)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [activeView])

  useEffect(() => {
    const onPointerDown = (e) => {
      if (aboutRef.current && !aboutRef.current.contains(e.target)) {
        setAboutOpen(false)
      }
      if (themeRef.current && !themeRef.current.contains(e.target)) {
        setThemeOpen(false)
      }
    }
    const onKey = (e) => {
      const tag = e.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') {
        setAboutOpen(false)
        setThemeOpen(false)
      } else if (modalOpen) {
        return
      } else if (e.key === 'i' || e.key === 'I') {
        setAboutOpen((v) => !v)
      } else if (e.key === 'u' || e.key === 'U') {
        onOpenUpload?.()
      } else if (e.key === 't' || e.key === 'T') {
        onChangeTheme?.(effectiveTheme === 'light' ? 'dark' : 'light')
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [effectiveTheme, modalOpen, onChangeTheme, onOpenUpload])

  const handleSetPin = async (e) => {
    e.preventDefault()
    try {
      const next = await setVaultPasscode(pinInput)
      onPasscodeChange?.(next)
      setPinInput('')
      setPinStatus('Vault passcode enabled')
      setTimeout(() => setPinStatus(''), 2500)
    } catch (err) {
      setPinStatus(err.message)
    }
  }

  const handleDisablePin = () => {
    const next = removeVaultPasscode()
    onPasscodeChange?.(next)
    setPinStatus('Passcode removed')
    setTimeout(() => setPinStatus(''), 2500)
  }

  const handleConnectRemote = async (e) => {
    e.preventDefault()
    if (remoteBusy) return
    setRemoteBusy(true)
    setRemoteStatus('Connecting (waking server if paused)...')
    try {
      const info = await testRemoteVaultConnection(remoteUrlInput, remoteTokenInput)
      const saved = setRemoteVaultConfig({ url: remoteUrlInput, token: remoteTokenInput })
      setRemoteCfg(saved)
      const synced = await syncWithRemoteVault()
      onMemoriesUpdated?.(synced)
      setRemoteStatus(`Synced ${synced.length} memories (${info.storageDir})`)
    } catch (err) {
      setRemoteStatus(err?.message || 'Could not connect to remote vault')
    } finally {
      setRemoteBusy(false)
    }
  }

  const handleSyncNow = async () => {
    if (remoteBusy) return
    setRemoteBusy(true)
    setRemoteStatus('Syncing with remote vault...')
    try {
      const synced = await syncWithRemoteVault()
      onMemoriesUpdated?.(synced)
      setRemoteStatus(`Synced ${synced.length} memories`)
    } catch (err) {
      setRemoteStatus(err?.message || 'Sync failed')
    } finally {
      setRemoteBusy(false)
    }
  }

  const handleDisconnectRemote = () => {
    const cleared = clearRemoteVaultConfig()
    setRemoteCfg(cleared)
    setRemoteStatus('Remote sync disconnected (local vault kept)')
    setTimeout(() => setRemoteStatus(''), 3000)
  }

  const isLight = effectiveTheme === 'light'
  const highlightedLight = hoveredTheme ? hoveredTheme === 'light' : isLight

  return (
    <header className="shot-chrome">
      {/* Top-Left: About Drawer */}
      <div className="shot-chrome-title">
        <div ref={aboutRef} className={`shot-about ${aboutOpen ? 'shot-about-open' : ''}`.trim()}>
          <ButtonCustom
            type="button"
            variant="secondary"
            size="m"
            motion="none"
            className="shot-about-trigger"
            label="Imprints"
            shortcut="I"
            aria-expanded={aboutOpen}
            icon={
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path d="M2 4H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M2 12H14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            }
            onClick={() => setAboutOpen((v) => !v)}
          />

          <div className="shot-about-panel" aria-hidden={!aboutOpen}>
            <div className="shot-about-content">
              <div className="shot-about-item" style={{ '--about-index': 0 }}>
                <h2 className="title5 shot-about-heading">
                  Private visual journal by M Kaushal Maran.
                </h2>
              </div>

              <div className="shot-about-item shot-about-body" style={{ '--about-index': 1 }}>
                <p className="body">
                  Imprints keeps your personal memories in three spaces — an interactive 3D WebGL
                  flow, a filterable editorial grid, and an interactive world map.
                </p>
                <p className="body" style={{ color: 'var(--neutral-content-support)' }}>
                  {remoteCfg.configured
                    ? `Storing ${memoriesCount} ${memoriesCount === 1 ? 'memory' : 'memories'} in local IndexedDB + synced to your remote vault.`
                    : `Currently storing ${memoriesCount} ${memoriesCount === 1 ? 'memory' : 'memories'} privately in your local IndexedDB vault until backend sync is linked.`}
                </p>
              </div>

              <div className="shot-about-item" style={{ '--about-index': 2 }}>
                <div className="shot-about-actions">
                  <button
                    type="button"
                    className="imprints-pill-btn imprints-pill-btn-primary"
                    onClick={() => {
                      setAboutOpen(false)
                      onOpenUpload?.()
                    }}
                  >
                    + Upload Photos
                  </button>
                  <button type="button" className="imprints-pill-btn" onClick={onExportBackup}>
                    Export JSON
                  </button>
                  <button
                    type="button"
                    className="imprints-pill-btn"
                    onClick={() => importRef.current?.click()}
                  >
                    Import JSON
                  </button>
                  <input
                    ref={importRef}
                    type="file"
                    accept="application/json"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (!f) return
                      try {
                        const count = await onImportBackup?.(f)
                        setImportStatus(`Imported ${count ?? 0} memories into vault`)
                      } catch (err) {
                        setImportStatus(err?.message || 'Could not import JSON vault backup')
                      }
                      setTimeout(() => setImportStatus(''), 3200)
                    }}
                  />
                  {hasSamples ? (
                    <button type="button" className="imprints-pill-btn" onClick={onClearSamples}>
                      Clear Samples
                    </button>
                  ) : (
                    <button type="button" className="imprints-pill-btn" onClick={onRestoreSamples}>
                      Restore Samples
                    </button>
                  )}
                </div>
                {importStatus && (
                  <p className="caption" style={{ marginTop: 8, color: 'var(--neutral-content-support)' }}>
                    {importStatus}
                  </p>
                )}
              </div>

              <div className="shot-about-item" style={{ '--about-index': 3 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 340 }}>
                  <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
                    Passcode Lock (Optional)
                  </span>
                  {!hasPasscode ? (
                    <form onSubmit={handleSetPin} style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="password"
                        className="imprints-input"
                        placeholder="Set 4+ char PIN"
                        value={pinInput}
                        onChange={(e) => setPinInput(e.target.value)}
                      />
                      <button type="submit" className="imprints-pill-btn">
                        Enable
                      </button>
                    </form>
                  ) : (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="imprints-pill-btn imprints-pill-btn-primary"
                        onClick={onLockNow}
                      >
                        Lock Vault Now
                      </button>
                      <button type="button" className="imprints-pill-btn" onClick={handleDisablePin}>
                        Disable PIN
                      </button>
                    </div>
                  )}
                  {pinStatus && <span className="caption">{pinStatus}</span>}
                </div>
              </div>

              <div className="shot-about-item" style={{ '--about-index': 4 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 420 }}>
                  <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
                    Remote Storage Sync (InstaBox / Self-Hosted)
                  </span>
                  {!remoteCfg.configured ? (
                    <form onSubmit={handleConnectRemote} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <input
                        type="url"
                        className="imprints-input"
                        placeholder="https://4545-....instabox.tech"
                        value={remoteUrlInput}
                        onChange={(e) => setRemoteUrlInput(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="password"
                          className="imprints-input"
                          placeholder="Vault Bearer token"
                          value={remoteTokenInput}
                          onChange={(e) => setRemoteTokenInput(e.target.value)}
                        />
                        <button
                          type="submit"
                          className="imprints-pill-btn imprints-pill-btn-primary"
                          disabled={remoteBusy}
                          style={{ flex: 'none' }}
                        >
                          {remoteBusy ? 'Syncing...' : 'Connect'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <span className="caption" style={{ fontFamily: 'var(--font-mono)', opacity: 0.85, wordBreak: 'break-all' }}>
                        {remoteCfg.url}
                      </span>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="imprints-pill-btn imprints-pill-btn-primary"
                          disabled={remoteBusy}
                          onClick={handleSyncNow}
                        >
                          {remoteBusy ? 'Syncing...' : 'Sync Now'}
                        </button>
                        <button type="button" className="imprints-pill-btn" onClick={handleDisconnectRemote}>
                          Disconnect
                        </button>
                      </div>
                    </div>
                  )}
                  {remoteStatus && (
                    <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
                      {remoteStatus}
                    </span>
                  )}
                </div>
              </div>

              <div className="shot-about-item shot-about-footer" style={{ '--about-index': 5 }}>
                <div className="shot-about-author">
                  <div className="shot-about-author-text">
                    <span className="label strong">M Kaushal Maran</span>
                    <span className="caption" style={{ opacity: 0.6 }}>
                      Imprints · Private Vault
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Top-Right: Flow / Grid / Map Pill Switch + Add Memory Trigger */}
      <div className="shot-chrome-nav">
        <nav
          ref={switchRef}
          className="shot-switch"
          data-ready={switchReady ? '' : undefined}
          aria-label="View mode"
          style={{
            '--shot-switch-pill-x': `${pillMetrics.x}px`,
            '--shot-switch-pill-width': `${pillMetrics.width}px`,
          }}
        >
          <span
            className="shot-switch-pill"
            data-hidden={!switchReady ? '' : undefined}
            aria-hidden="true"
          />
          {VIEWS.map((v) => (
            <button
              key={v.id}
              ref={(el) => {
                itemRefs.current[v.id] = el
              }}
              type="button"
              className="shot-switch-item label"
              data-selected={activeView === v.id ? '' : undefined}
              aria-current={activeView === v.id ? 'page' : undefined}
              onClick={() => onChangeView(v.id)}
            >
              <RollSwitchLabel text={v.label} />
            </button>
          ))}
        </nav>

        <ButtonCustom
          type="button"
          variant="secondary"
          size="s"
          motion="none"
          className="shot-about-trigger"
          label="Add"
          shortcut="U"
          icon={
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M8 3.25V12.75M3.25 8H12.75"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          }
          onClick={onOpenUpload}
        />
      </div>

      {/* Bottom-Left: Theme Switch & Optional Vault Lock */}
      <div className="shot-chrome-corner">
        <div
          ref={themeRef}
          role="radiogroup"
          aria-label="Color theme"
          className={`site-theme-switch shot-chrome-theme ${themeOpen ? 'site-theme-switch-open' : ''}`.trim()}
          style={{
            '--site-theme-switch-active': isLight ? 1 : 0,
            '--site-theme-switch-highlight': highlightedLight ? 1 : 0,
          }}
          onPointerEnter={() => setThemeOpen(true)}
          onPointerLeave={() => {
            setThemeOpen(false)
            setHoveredTheme(null)
          }}
        >
          <div className="site-theme-switch-highlight" aria-hidden="true" />
          <div className="site-theme-switch-track">
            <button
              type="button"
              role="radio"
              aria-checked={!isLight}
              className="site-theme-switch-option"
              aria-label="Dark theme"
              data-highlighted={!highlightedLight ? 'true' : undefined}
              onPointerEnter={() => setHoveredTheme('dark')}
              onClick={(e) => {
                if (e.pointerType === 'touch' && !themeOpen) {
                  setThemeOpen(true)
                  return
                }
                onChangeTheme?.('dark')
                setThemeOpen(false)
                setHoveredTheme(null)
              }}
            >
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <path
                  d="M14.5 11.2A5.8 5.8 0 0 1 6.8 3.5a5.8 5.8 0 1 0 7.7 7.7Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={isLight}
              className="site-theme-switch-option"
              aria-label="Light theme"
              data-highlighted={highlightedLight ? 'true' : undefined}
              onPointerEnter={() => setHoveredTheme('light')}
              onClick={(e) => {
                if (e.pointerType === 'touch' && !themeOpen) {
                  setThemeOpen(true)
                  return
                }
                onChangeTheme?.('light')
                setThemeOpen(false)
                setHoveredTheme(null)
              }}
            >
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <circle cx="9" cy="9" r="3.2" stroke="currentColor" strokeWidth="1.4" />
                <path
                  d="M9 2v1.6M9 14.4V16M2 9h1.6M14.4 9H16M4.05 4.05l1.13 1.13M12.82 12.82l1.13 1.13M13.95 4.05l-1.13 1.13M5.18 12.82l-1.13 1.13"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <span className="shortcut shortcut-size-xs shortcut-tone-inherit shortcut-variant-plain site-theme-switch-shortcut" style={{ width: 'var(--core-32)', justifyContent: 'center' }}>
              <span className="shortcut-keys">
                <span className="shortcut-key">T</span>
              </span>
            </span>
          </div>
        </div>

        {hasPasscode && (
          <button
            type="button"
            className="shot-chrome-social"
            onClick={onLockNow}
            title="Lock Private Vault"
            aria-label="Lock Private Vault"
            style={{ border: 0, cursor: 'pointer' }}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <rect x="3" y="7" width="10" height="7" rx="2" stroke="currentColor" strokeWidth="1.4" />
              <path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          </button>
        )}
      </div>
    </header>
  )
}
