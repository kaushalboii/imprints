import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import ButtonCustom from './ButtonCustom'
import { getRemoteVaultConfig, saveWakeSettings } from '../services/memoryStore'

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
  vaultUnlocked = false,
  modalOpen = false,
  onOpenUpload,
  onOpenUnlock,
  onOpenRequestAccess,
  onLockVault,
  onClearSamples,
  onRestoreSamples,
  onExportBackup,
  onImportBackup,
}) {
  const [aboutOpen, setAboutOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const [hoveredTheme, setHoveredTheme] = useState(null)
  const [switchReady, setSwitchReady] = useState(false)
  const [pillMetrics, setPillMetrics] = useState({ x: 0, width: 0 })
  const [importStatus, setImportStatus] = useState('')
  const [remoteCfg, setRemoteCfg] = useState(getRemoteVaultConfig)
  const [showWakeSettings, setShowWakeSettings] = useState(false)
  const [instaboxKeyInput, setInstaboxKeyInput] = useState(() => getRemoteVaultConfig().instaboxApiKey)
  const [machineIdInput, setMachineIdInput] = useState(() => getRemoteVaultConfig().machineId)
  const [wakeStatus, setWakeStatus] = useState('')
  const aboutRef = useRef(null)
  const themeRef = useRef(null)
  const importRef = useRef(null)
  const switchRef = useRef(null)
  const itemRefs = useRef({})

  useEffect(() => {
    setRemoteCfg(getRemoteVaultConfig())
  }, [vaultUnlocked, aboutOpen])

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
      } else if (e.key === 'l' || e.key === 'L') {
        if (vaultUnlocked) onLockVault?.()
        else onOpenUnlock?.()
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
  }, [effectiveTheme, modalOpen, vaultUnlocked, onChangeTheme, onOpenUpload, onOpenUnlock, onLockVault])

  const handleSaveWakeKey = (e) => {
    e.preventDefault()
    try {
      const saved = saveWakeSettings({
        url: remoteCfg.url,
        instaboxApiKey: instaboxKeyInput,
        machineId: machineIdInput,
      })
      setRemoteCfg(saved)
      setShowWakeSettings(false)
      setWakeStatus(saved.instaboxApiKey ? 'InstaBox auto-wake API key saved' : 'InstaBox API key cleared')
      setTimeout(() => setWakeStatus(''), 2500)
    } catch (err) {
      setWakeStatus(err?.message || 'Could not save settings')
    }
  }

  const isLight = effectiveTheme === 'light'
  const highlightedLight = hoveredTheme ? hoveredTheme === 'light' : isLight

  return (
    <header className="shot-chrome">
      {/* Top-Left: About & Vault Drawer */}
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

          <button
            type="button"
            className={`imprints-session-pill ${vaultUnlocked ? 'is-unlocked' : 'is-locked'}`}
            onClick={() => {
              if (vaultUnlocked) {
                setAboutOpen((v) => !v)
              } else {
                setAboutOpen(false)
                onOpenUnlock?.()
              }
            }}
            title={
              vaultUnlocked
                ? `Unlocked as ${remoteCfg.displayUser || 'Owner'} (${memoriesCount} memories synced)`
                : 'Vault locked — viewing default sample images. Click to unlock.'
            }
          >
            <span className="imprints-session-dot" aria-hidden="true" />
            <span className="imprints-session-label">
              {vaultUnlocked
                ? `Unlocked · ${remoteCfg.displayUser || 'Owner'}`
                : 'Locked · Samples'}
            </span>
          </button>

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
                  {vaultUnlocked
                    ? `Unlocked as ${remoteCfg.displayUser || 'Owner'} — syncing ${memoriesCount} ${memoriesCount === 1 ? 'memory' : 'memories'} with your private server.`
                    : `Locked — showing ${memoriesCount} default sample images only. Sign in with your username and password to view your private vault.`}
                </p>
              </div>

              <div className="shot-about-item" style={{ '--about-index': 2 }}>
                <div className="shot-about-actions">
                  {vaultUnlocked ? (
                    <>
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
                            setImportStatus(`Imported ${count ?? 0} memories to InstaBox`)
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
                      <button
                        type="button"
                        className="imprints-pill-btn imprints-pill-btn-danger"
                        onClick={() => {
                          setAboutOpen(false)
                          onLockVault?.()
                        }}
                      >
                        Lock Vault
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="imprints-pill-btn imprints-pill-btn-primary"
                        onClick={() => {
                          setAboutOpen(false)
                          onOpenUnlock?.()
                        }}
                      >
                        Unlock Private Vault
                      </button>
                      <button
                        type="button"
                        className="imprints-pill-btn"
                        onClick={() => {
                          setAboutOpen(false)
                          onOpenRequestAccess?.()
                        }}
                      >
                        Request Access
                      </button>
                    </>
                  )}
                </div>
                {importStatus && (
                  <p className="caption" style={{ marginTop: 8, color: 'var(--neutral-content-support)' }}>
                    {importStatus}
                  </p>
                )}
              </div>

              {vaultUnlocked && (
                <div className="shot-about-item" style={{ '--about-index': 3 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 420 }}>
                    <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
                      Private Server Storage (Auto-Wake & Auto-Sync Active)
                    </span>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="imprints-pill-btn"
                        onClick={() => setShowWakeSettings((v) => !v)}
                      >
                        {showWakeSettings
                          ? 'Hide Auto-Wake Key'
                          : remoteCfg.instaboxApiKey
                            ? 'Auto-Wake Key Set'
                            : 'Add Auto-Wake Key'}
                      </button>
                    </div>
                    {showWakeSettings && (
                      <form onSubmit={handleSaveWakeKey} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                        <input
                          type="password"
                          className="imprints-input"
                          placeholder="InstaBox API Key (ibk_...)"
                          value={instaboxKeyInput}
                          onChange={(e) => setInstaboxKeyInput(e.target.value)}
                        />
                        <input
                          className="imprints-input"
                          placeholder="Machine ID (m_...)"
                          value={machineIdInput}
                          onChange={(e) => setMachineIdInput(e.target.value)}
                        />
                        <button type="submit" className="imprints-pill-btn imprints-pill-btn-primary" style={{ alignSelf: 'flex-start' }}>
                          Save Auto-Wake Key
                        </button>
                      </form>
                    )}
                    {wakeStatus && (
                      <span className="caption" style={{ color: 'var(--neutral-content-support)' }}>
                        {wakeStatus}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="shot-about-item shot-about-footer" style={{ '--about-index': 4 }}>
                <div className="shot-about-author">
                  <div className="shot-about-author-text">
                    <span className="label strong">M Kaushal Maran</span>
                    <span className="caption" style={{ opacity: 0.6 }}>
                      Imprints · MIT License · Design inspired by{' '}
                      <a
                        href="https://nero.lorenzobocchi.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shot-about-company"
                      >
                        Nero by Lorenzo Bocchi
                      </a>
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
          label={vaultUnlocked ? 'Add' : 'Unlock'}
          shortcut={vaultUnlocked ? 'U' : 'L'}
          icon={
            vaultUnlocked ? (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <path
                  d="M8 3.25V12.75M3.25 8H12.75"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <rect x="3.25" y="7" width="9.5" height="6.5" rx="1.8" stroke="currentColor" strokeWidth="1.4" />
                <path d="M5.25 7V5a2.75 2.75 0 0 1 5.5 0v2" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            )
          }
          onClick={vaultUnlocked ? onOpenUpload : onOpenUnlock}
        />
      </div>

      {/* Bottom-Left: Theme Switch & Vault Lock/Unlock */}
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

        <button
          type="button"
          className="shot-chrome-social"
          onClick={vaultUnlocked ? onLockVault : onOpenUnlock}
          title={vaultUnlocked ? 'Lock Private Vault (L)' : 'Unlock Private Vault (L)'}
          aria-label={vaultUnlocked ? 'Lock Private Vault' : 'Unlock Private Vault'}
          style={{ border: 0, cursor: 'pointer', position: 'relative' }}
        >
          {vaultUnlocked ? (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <rect x="3" y="7" width="10" height="7" rx="2" stroke="currentColor" strokeWidth="1.4" />
              <path d="M5 7V5a3 3 0 0 1 5.6-1.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <rect x="3" y="7" width="10" height="7" rx="2" stroke="currentColor" strokeWidth="1.4" />
              <path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          )}
          {vaultUnlocked && (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: 7,
                right: 7,
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#ed8008',
              }}
            />
          )}
        </button>
      </div>
    </header>
  )
}
