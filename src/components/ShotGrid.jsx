import { useEffect, useMemo, useRef, useState } from 'react'
import { FILTER_KEYS, FILTER_LABELS, getFilterOptions, getFilterValue } from '../utils/formatters'
import ShotCard from './ShotCard'
import RollingNumber from './RollingNumber'
import ButtonCustom from './ButtonCustom'

function CategoryIcon({ category, className = '' }) {
  if (category === 'model') {
    return (
      <svg className={className} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M2.5 5.25C2.5 4.56 3.06 4 3.75 4H5.2L6.1 2.75H9.9L10.8 4H12.25C12.94 4 13.5 4.56 13.5 5.25V11.75C13.5 12.44 12.94 13 12.25 13H3.75C3.06 13 2.5 12.44 2.5 11.75V5.25Z"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <circle cx="8" cy="8.5" r="2.25" stroke="currentColor" strokeWidth="1.3" />
      </svg>
    )
  }
  if (category === 'lens') {
    return (
      <svg className={className} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.3" />
      </svg>
    )
  }
  if (category === 'year') {
    return (
      <svg className={className} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <rect x="2.5" y="3.25" width="11" height="10.25" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <path d="M5.25 2V4.25M10.75 2V4.25M2.5 6.5H13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 13.5C8 13.5 12.5 9.8 12.5 6.5C12.5 4.01 10.49 2 8 2C5.51 2 3.5 4.01 3.5 6.5C3.5 9.8 8 13.5 8 13.5Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="6.5" r="1.5" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  )
}

export default function ShotGrid({ shots, onSelectShot, onOpenUpload }) {
  const [filters, setFilters] = useState({ model: null, lens: null, year: null, country: null })
  const [activeCategory, setActiveCategory] = useState(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [expandedSection, setExpandedSection] = useState(null)
  const [isCompact, setIsCompact] = useState(
    () => window.matchMedia?.('(max-width: 480px)').matches ?? false,
  )
  const barRef = useRef(null)

  useEffect(() => {
    const mq = window.matchMedia?.('(max-width: 480px)')
    if (!mq) return
    const onChange = (e) => {
      setIsCompact(e.matches)
      setActiveCategory(null)
      setMobileMenuOpen(false)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const categories = useMemo(() => {
    return FILTER_KEYS.map((key) => ({
      key,
      label: FILTER_LABELS[key],
      options: getFilterOptions(shots, key),
    })).filter((c) => c.options.length > 0)
  }, [shots])

  const optionCounts = useMemo(() => {
    const map = {}
    for (const cat of categories) {
      const counts = {}
      const matchingOthers = shots.filter((s) =>
        FILTER_KEYS.every((k) => k === cat.key || !filters[k] || getFilterValue(s, k) === filters[k]),
      )
      for (const opt of cat.options) {
        counts[opt] = matchingOthers.filter((s) => getFilterValue(s, cat.key) === opt).length
      }
      map[cat.key] = counts
    }
    return map
  }, [categories, shots, filters])

  const filteredShots = useMemo(() => {
    return shots.filter((s) =>
      FILTER_KEYS.every((k) => !filters[k] || getFilterValue(s, k) === filters[k]),
    )
  }, [shots, filters])

  const activeFilterCount = FILTER_KEYS.filter((k) => Boolean(filters[k])).length
  const hasActiveFilter = activeFilterCount > 0

  useEffect(() => {
    const onPointerDown = (e) => {
      if (barRef.current && !barRef.current.contains(e.target)) {
        setActiveCategory(null)
        setMobileMenuOpen(false)
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setActiveCategory(null)
        setMobileMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const toggleOption = (key, opt) => {
    setFilters((prev) => ({ ...prev, [key]: prev[key] === opt ? null : opt }))
  }

  const resetAll = () => {
    setFilters({ model: null, lens: null, year: null, country: null })
    setActiveCategory(null)
    setMobileMenuOpen(false)
    setExpandedSection(null)
  }

  return (
    <div className="shot-grid">
      <div className="shot-grid-content">
        {filteredShots.length === 0 ? (
          <div
            style={{
              minHeight: '60vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 'var(--space-16)',
              textAlign: 'center',
            }}
          >
            <p className="body shot-grid-empty">
              {shots.length === 0
                ? 'No private memories yet. Upload your first photo to begin.'
                : 'No memories match the active filter combination.'}
            </p>
            {shots.length === 0 ? (
              <ButtonCustom
                type="button"
                variant="secondary"
                size="m"
                label="Add memory"
                onClick={onOpenUpload}
              />
            ) : (
              <ButtonCustom
                type="button"
                variant="secondary"
                size="m"
                label="Reset filters"
                onClick={resetAll}
              />
            )}
          </div>
        ) : (
          <ul className="shot-grid-list">
            {filteredShots.map((shot) => (
              <ShotCard key={shot.id} shot={shot} onSelect={onSelectShot} />
            ))}
          </ul>
        )}
      </div>

      {shots.length > 0 && (
        <>
          <div ref={barRef} className="shot-grid-bar">
            {!isCompact ? (
              categories.map((cat) => {
                const isOpen = activeCategory === cat.key
                const counts = optionCounts[cat.key] || {}
                return (
                  <div key={cat.key} className="shot-grid-filters">
                    {isOpen && (
                      <div className="shot-grid-options" role="listbox" aria-label={cat.label}>
                        {cat.options.map((opt) => {
                          const count = counts[opt] || 0
                          const isSelected = filters[cat.key] === opt
                          return (
                            <button
                              key={opt}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              disabled={count === 0 && !isSelected}
                              className={`shot-grid-option label ${isSelected ? 'is-active' : ''}`.trim()}
                              onClick={() => toggleOption(cat.key, opt)}
                            >
                              <span>{opt}</span>
                              <span className="shot-grid-option-count caption">{count}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                    <ButtonCustom
                      type="button"
                      size="m"
                      variant={isOpen || filters[cat.key] ? 'primary' : 'secondary'}
                      icon={<CategoryIcon category={cat.key} className="shot-switch-icon" />}
                      label={filters[cat.key] || cat.label}
                      aria-expanded={isOpen}
                      onClick={() =>
                        setActiveCategory((prev) => (prev === cat.key ? null : cat.key))
                      }
                    />
                  </div>
                )
              })
            ) : (
              <div className="shot-grid-filters">
                {mobileMenuOpen && (
                  <div className="shot-grid-options shot-grid-dropdown" role="group" aria-label="Filters">
                    {categories.map((cat) => {
                      const expanded = expandedSection === cat.key
                      const counts = optionCounts[cat.key] || {}
                      return (
                        <div key={cat.key} className="shot-grid-section" data-section={cat.key}>
                          <button
                            type="button"
                            aria-expanded={expanded}
                            className={`shot-grid-option shot-grid-section-head label ${expanded ? 'is-expanded' : ''}`.trim()}
                            onClick={() => setExpandedSection(expanded ? null : cat.key)}
                          >
                            <span className="shot-grid-section-title">
                              <CategoryIcon category={cat.key} className="shot-grid-section-icon" />
                              <span>{filters[cat.key] || cat.label}</span>
                            </span>
                            <span className="shot-grid-section-meta">
                              <span className="shot-grid-option-count caption">{cat.options.length}</span>
                              <svg className="shot-grid-section-chevron" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                <path d="M4 6L8 10L12 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </span>
                          </button>

                          {expanded && (
                            <div className="shot-grid-section-options">
                              {cat.options.map((opt) => {
                                const count = counts[opt] || 0
                                const isSelected = filters[cat.key] === opt
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    disabled={count === 0 && !isSelected}
                                    className={`shot-grid-option label ${isSelected ? 'is-active' : ''}`.trim()}
                                    onClick={() => toggleOption(cat.key, opt)}
                                  >
                                    <span>{opt}</span>
                                    <span className="shot-grid-option-count caption">{count}</span>
                                  </button>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {hasActiveFilter && (
                      <button
                        type="button"
                        className="shot-grid-option shot-grid-dropdown-reset label"
                        onClick={resetAll}
                      >
                        <span>Reset filters</span>
                        <span className="shot-grid-option-count caption">{activeFilterCount}</span>
                      </button>
                    )}
                  </div>
                )}

                <ButtonCustom
                  type="button"
                  size="m"
                  variant={mobileMenuOpen || hasActiveFilter ? 'primary' : 'secondary'}
                  icon={
                    <svg className="shot-switch-icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M2.5 4.5H13.5M4.5 8H11.5M6.5 11.5H9.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                    </svg>
                  }
                  label={hasActiveFilter ? `Filters (${activeFilterCount})` : 'Filters'}
                  aria-expanded={mobileMenuOpen}
                  onClick={() => setMobileMenuOpen((v) => !v)}
                />
              </div>
            )}

            <div className="shot-grid-total caption">
              <RollingNumber value={filteredShots.length} />
              <span className="shot-grid-total-unit">memories</span>
            </div>
          </div>

          <div className="shot-grid-reset" data-visible={hasActiveFilter ? '' : undefined}>
            <ButtonCustom
              type="button"
              size="m"
              variant="secondary"
              label="Reset"
              onClick={resetAll}
            />
          </div>
        </>
      )}
    </div>
  )
}
