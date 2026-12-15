import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addMemories,
  clearSampleMemories,
  deleteMemory,
  exportVaultBackup,
  importVaultBackup,
  isVaultUnlocked,
  listMemories,
  listSampleMemories,
  lockServerVault,
  restoreSampleMemories,
  updateMemory,
} from './services/memoryStore'
import Cover from './components/Cover'
import ShotChrome from './components/ShotChrome'
import ShotFlow from './components/ShotFlow'
import ShotGrid from './components/ShotGrid'
import ShotMap from './components/ShotMap'
import ShotViewer from './components/ShotViewer'
import UploadModal from './components/UploadModal'
import ServerConnectOverlay from './components/ServerConnectOverlay'

function getInitialView() {
  const hash = window.location.hash.replace(/^#\/?/, '')
  if (hash === 'grid' || hash === 'map' || hash === 'flow') return hash
  return 'flow'
}

export default function App() {
  const [memories, setMemories] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [texturesReady, setTexturesReady] = useState(false)
  const [syncStatus, setSyncStatus] = useState('')
  const [vaultUnlocked, setVaultUnlocked] = useState(isVaultUnlocked)
  const [unlockModal, setUnlockModal] = useState(null) // null | { mode: 'auth'|'offline', subtitle?, error? }
  const [pendingUploadAfterUnlock, setPendingUploadAfterUnlock] = useState(false)
  const [view, setView] = useState(getInitialView)
  const [themePref, setThemePref] = useState(() => localStorage.getItem('imprints_theme') || 'dark')
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true,
  )
  const [selected, setSelected] = useState(null) // { shot, sourceRect }
  const [uploadOpen, setUploadOpen] = useState(false)
  const lastSyncAtRef = useRef(0)

  const effectiveTheme = themePref === 'system' ? (systemDark ? 'dark' : 'light') : themePref

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mq) return
    const onChange = (e) => setSystemDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('theme-dark', effectiveTheme === 'dark')
    root.classList.toggle('theme-light', effectiveTheme === 'light')
    root.dataset.themePreference = themePref
    localStorage.setItem('imprints_theme', themePref)
  }, [effectiveTheme, themePref])

  const loadMemories = useCallback(async ({ onStatus } = {}) => {
    const unlockedNow = isVaultUnlocked()
    setVaultUnlocked(unlockedNow)
    if (unlockedNow) {
      setSyncStatus('Waking InstaBox server...')
    }
    try {
      const list = await listMemories({
        onStatus: (msg) => {
          setSyncStatus(msg)
          onStatus?.(msg)
        },
      })
      lastSyncAtRef.current = Date.now()
      setMemories(list)
      setUnlockModal(null)
      setLoaded(true)
      if (getInitialView() !== 'flow' || list.length === 0) {
        setTexturesReady(true)
      }
      return list
    } catch (err) {
      console.error('Server sync failed:', err)
      // Fallback safely to default sample gallery without ever deleting server data
      setMemories(listSampleMemories())
      setLoaded(true)
      setTexturesReady(true)
      if (err?.message === 'AUTH_INVALID' || err?.message === 'AUTH_REQUIRED') {
        setVaultUnlocked(false)
        setUnlockModal({
          mode: 'auth',
          error: err.message === 'AUTH_INVALID' ? 'Session expired or password changed. Enter password to unlock.' : '',
        })
      } else {
        setUnlockModal({
          mode: 'offline',
          error: err?.message || 'Could not reach InstaBox server.',
        })
      }
      return []
    }
  }, [])

  useEffect(() => {
    loadMemories()
  }, [loadMemories])

  // Auto-wake & re-sync if user returns to the tab after >3 minutes away while unlocked
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      if (!isVaultUnlocked() || unlockModal) return
      if (Date.now() - lastSyncAtRef.current > 3 * 60 * 1000) {
        loadMemories()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [unlockModal, loadMemories])

  const changeView = useCallback((nextView) => {
    setView(nextView)
    window.location.hash = nextView === 'flow' ? '' : `#/${nextView}`
  }, [])

  const openUnlockPrompt = useCallback((subtitle = '') => {
    setUnlockModal({ mode: 'auth', subtitle, error: '' })
  }, [])

  const handleOpenUpload = useCallback(() => {
    if (!isVaultUnlocked()) {
      setPendingUploadAfterUnlock(true)
      setUnlockModal({
        mode: 'auth',
        subtitle: 'Enter your vault password to upload photos to your InstaBox server.',
        error: '',
      })
      return
    }
    setUploadOpen(true)
  }, [])

  const handleUnlocked = (syncedList) => {
    lastSyncAtRef.current = Date.now()
    setVaultUnlocked(true)
    setMemories(syncedList)
    setSelected(null)
    setUnlockModal(null)
    if (pendingUploadAfterUnlock) {
      setPendingUploadAfterUnlock(false)
      setUploadOpen(true)
    }
  }

  const handleLockVault = useCallback(() => {
    const samples = lockServerVault()
    setVaultUnlocked(false)
    setSelected(null)
    setUploadOpen(false)
    setPendingUploadAfterUnlock(false)
    setMemories(samples)
  }, [])

  const handleSaveMemories = async (items) => {
    const updated = await addMemories(items)
    lastSyncAtRef.current = Date.now()
    setMemories(updated)
  }

  const handleUpdateMemory = async (id, patch) => {
    const updated = await updateMemory(id, patch)
    lastSyncAtRef.current = Date.now()
    setMemories(updated)
    setSelected((prev) =>
      prev?.shot?.id === id
        ? { ...prev, shot: updated.find((m) => m.id === id) || prev.shot }
        : prev,
    )
  }

  const handleDeleteMemory = async (id) => {
    const updated = await deleteMemory(id)
    lastSyncAtRef.current = Date.now()
    setMemories(updated)
    setSelected(null)
  }

  const handleClearSamples = async () => {
    const updated = await clearSampleMemories()
    lastSyncAtRef.current = Date.now()
    setMemories(updated)
  }

  const handleRestoreSamples = async () => {
    const updated = await restoreSampleMemories()
    lastSyncAtRef.current = Date.now()
    setMemories(updated)
  }

  const handleExport = async () => {
    const json = await exportVaultBackup()
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `imprints-vault-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleImport = async (file) => {
    const text = await file.text()
    const prevCount = memories.length
    const updated = await importVaultBackup(text)
    lastSyncAtRef.current = Date.now()
    setMemories(updated)
    return Math.max(0, updated.length - prevCount) || updated.length
  }

  const hasSamples = useMemo(() => memories.some((m) => m.isSample), [memories])

  return (
    <>
      <Cover ready={loaded && texturesReady} theme={effectiveTheme} statusText={syncStatus} />

      <ShotChrome
        activeView={view}
        onChangeView={changeView}
        effectiveTheme={effectiveTheme}
        onChangeTheme={setThemePref}
        memoriesCount={memories.length}
        hasSamples={hasSamples}
        vaultUnlocked={vaultUnlocked}
        modalOpen={Boolean(selected?.shot) || uploadOpen || Boolean(unlockModal)}
        onOpenUpload={handleOpenUpload}
        onOpenUnlock={() => openUnlockPrompt()}
        onOpenRequestAccess={() => setUnlockModal({ mode: 'request', error: '' })}
        onLockVault={handleLockVault}
        onClearSamples={handleClearSamples}
        onRestoreSamples={handleRestoreSamples}
        onExportBackup={handleExport}
        onImportBackup={handleImport}
      />

      <main className="core shot-main">
        {view === 'flow' && (
          <ShotFlow
            shots={memories}
            onSelectShot={(shot, sourceRect) => setSelected({ shot, sourceRect })}
            onTexturesReady={() => setTexturesReady(true)}
            onOpenUpload={handleOpenUpload}
          />
        )}

        {view === 'grid' && (
          <ShotGrid
            shots={memories}
            onSelectShot={(shot, sourceRect) => setSelected({ shot, sourceRect })}
            onOpenUpload={handleOpenUpload}
          />
        )}

        {view === 'map' && (
          <ShotMap
            shots={memories}
            theme={effectiveTheme}
            onSelectShot={(shot, sourceRect) => setSelected({ shot, sourceRect })}
            onOpenUpload={handleOpenUpload}
          />
        )}
      </main>

      {selected?.shot && (
        <ShotViewer
          shot={selected.shot}
          sourceRect={selected.sourceRect}
          shots={memories}
          theme={effectiveTheme}
          canEdit={vaultUnlocked}
          onClose={() => setSelected(null)}
          onNavigate={(nextShot) => setSelected({ shot: nextShot, sourceRect: null })}
          onUpdateShot={handleUpdateMemory}
          onDeleteShot={handleDeleteMemory}
          onRequestUnlock={() => {
            setSelected(null)
            openUnlockPrompt('Enter your vault password to edit or manage your private archive.')
          }}
        />
      )}

      {uploadOpen && (
        <UploadModal
          onClose={() => setUploadOpen(false)}
          onSave={handleSaveMemories}
        />
      )}

      {unlockModal && (
        <ServerConnectOverlay
          mode={unlockModal.mode}
          subtitle={unlockModal.subtitle}
          initialError={unlockModal.error}
          onUnlocked={handleUnlocked}
          onRetry={(onStatus) => loadMemories({ onStatus })}
          onUseSamples={() => {
            const samples = lockServerVault()
            setVaultUnlocked(false)
            setMemories(samples)
            setUnlockModal(null)
          }}
          onClose={() => {
            setPendingUploadAfterUnlock(false)
            setUnlockModal(null)
          }}
        />
      )}
    </>
  )
}
