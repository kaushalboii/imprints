import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addMemories,
  clearSampleMemories,
  deleteMemory,
  exportVaultBackup,
  getVaultLockState,
  importVaultBackup,
  listMemories,
  lockVaultNow,
  restoreSampleMemories,
  updateMemory,
  verifyVaultPasscode,
} from './services/memoryStore'
import Cover from './components/Cover'
import ShotChrome from './components/ShotChrome'
import ShotFlow from './components/ShotFlow'
import ShotGrid from './components/ShotGrid'
import ShotMap from './components/ShotMap'
import ShotViewer from './components/ShotViewer'
import UploadModal from './components/UploadModal'
import VaultLockOverlay from './components/VaultLockOverlay'

function getInitialView() {
  const hash = window.location.hash.replace(/^#\/?/, '')
  if (hash === 'grid' || hash === 'map' || hash === 'flow') return hash
  return 'flow'
}

export default function App() {
  const [memories, setMemories] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [texturesReady, setTexturesReady] = useState(false)
  const [view, setView] = useState(getInitialView)
  const [themePref, setThemePref] = useState(() => localStorage.getItem('imprints_theme') || 'dark')
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true,
  )
  const [selected, setSelected] = useState(null) // { shot, sourceRect }
  const [uploadOpen, setUploadOpen] = useState(false)
  const [vaultState, setVaultState] = useState(getVaultLockState)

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

  useEffect(() => {
    listMemories()
      .then((list) => {
        setMemories(list)
        setLoaded(true)
        if (getInitialView() !== 'flow' || list.length === 0) {
          setTexturesReady(true)
        }
      })
      .catch((err) => {
        console.error('Failed loading vault:', err)
        setLoaded(true)
        setTexturesReady(true)
      })
  }, [])

  const changeView = useCallback((nextView) => {
    setView(nextView)
    window.location.hash = nextView === 'flow' ? '' : `#/${nextView}`
  }, [])

  const handleSaveMemories = async (items) => {
    const updated = await addMemories(items)
    setMemories(updated)
  }

  const handleUpdateMemory = async (id, patch) => {
    const updated = await updateMemory(id, patch)
    setMemories(updated)
    setSelected((prev) =>
      prev?.shot?.id === id
        ? { ...prev, shot: updated.find((m) => m.id === id) || prev.shot }
        : prev,
    )
  }

  const handleDeleteMemory = async (id) => {
    const updated = await deleteMemory(id)
    setMemories(updated)
    setSelected(null)
  }

  const handleClearSamples = async () => {
    const updated = await clearSampleMemories()
    setMemories(updated)
  }

  const handleRestoreSamples = async () => {
    const updated = await restoreSampleMemories()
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
    setMemories(updated)
    return Math.max(0, updated.length - prevCount) || updated.length
  }

  const handleUnlock = async (pin) => {
    const ok = await verifyVaultPasscode(pin)
    if (ok) setVaultState(getVaultLockState())
    return ok
  }

  const handleLockNow = () => {
    if (lockVaultNow()) {
      setSelected(null)
      setUploadOpen(false)
      setVaultState(getVaultLockState())
    }
  }

  const hasSamples = useMemo(() => memories.some((m) => m.isSample), [memories])

  if (vaultState.isLocked) {
    return <VaultLockOverlay onUnlock={handleUnlock} />
  }

  return (
    <>
      <Cover ready={loaded && texturesReady} theme={effectiveTheme} />

      <ShotChrome
        activeView={view}
        onChangeView={changeView}
        effectiveTheme={effectiveTheme}
        onChangeTheme={setThemePref}
        memoriesCount={memories.length}
        hasSamples={hasSamples}
        hasPasscode={vaultState.hasPasscode}
        modalOpen={Boolean(selected?.shot) || uploadOpen}
        onOpenUpload={() => setUploadOpen(true)}
        onClearSamples={handleClearSamples}
        onRestoreSamples={handleRestoreSamples}
        onExportBackup={handleExport}
        onImportBackup={handleImport}
        onLockNow={handleLockNow}
        onPasscodeChange={setVaultState}
        onMemoriesUpdated={setMemories}
      />

      <main className="core shot-main">
        {view === 'flow' && (
          <ShotFlow
            shots={memories}
            onSelectShot={(shot, sourceRect) => setSelected({ shot, sourceRect })}
            onTexturesReady={() => setTexturesReady(true)}
            onOpenUpload={() => setUploadOpen(true)}
          />
        )}

        {view === 'grid' && (
          <ShotGrid
            shots={memories}
            onSelectShot={(shot, sourceRect) => setSelected({ shot, sourceRect })}
            onOpenUpload={() => setUploadOpen(true)}
          />
        )}

        {view === 'map' && (
          <ShotMap
            shots={memories}
            theme={effectiveTheme}
            onSelectShot={(shot, sourceRect) => setSelected({ shot, sourceRect })}
            onOpenUpload={() => setUploadOpen(true)}
          />
        )}
      </main>

      {selected?.shot && (
        <ShotViewer
          shot={selected.shot}
          sourceRect={selected.sourceRect}
          shots={memories}
          theme={effectiveTheme}
          onClose={() => setSelected(null)}
          onNavigate={(nextShot) => setSelected({ shot: nextShot, sourceRect: null })}
          onUpdateShot={handleUpdateMemory}
          onDeleteShot={handleDeleteMemory}
        />
      )}

      {uploadOpen && (
        <UploadModal
          onClose={() => setUploadOpen(false)}
          onSave={handleSaveMemories}
        />
      )}
    </>
  )
}
