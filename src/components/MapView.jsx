import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { WORLD_LAND_GEOJSON } from '../data/worldLand'
import ProtectedPhoto from './ProtectedPhoto'

const REMOTE_STYLES = {
  dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
  light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
}

function buildOfflineStyle(isDark) {
  return {
    version: 8,
    name: isDark ? 'Imprints Offline Dark' : 'Imprints Offline Light',
    sources: {
      land: {
        type: 'geojson',
        data: WORLD_LAND_GEOJSON,
      },
    },
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: {
          'background-color': isDark ? '#0e0e10' : '#eef1f4',
        },
      },
      {
        id: 'land-fill',
        type: 'fill',
        source: 'land',
        paint: {
          'fill-color': isDark ? '#1c1d21' : '#ffffff',
        },
      },
      {
        id: 'land-outline',
        type: 'line',
        source: 'land',
        paint: {
          'line-color': isDark ? '#32343b' : '#cbd0d6',
          'line-width': 1,
        },
      },
    ],
  }
}

function applyGlobeEffects(map, globe, isDark) {
  if (globe && typeof map.setProjection === 'function') {
    try {
      map.setProjection({ type: 'globe' })
    } catch {
      // ignore if unsupported
    }
  }
  if (globe && typeof map.setSky === 'function') {
    try {
      map.setSky(
        isDark
          ? {
              'sky-color': '#090a0d',
              'sky-horizon-blend': 0.35,
              'horizon-color': '#1d2738',
              'horizon-fog-blend': 0.5,
              'fog-color': '#0e1116',
              'fog-ground-blend': 0.25,
              'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 5, 0.45, 7, 0],
            }
          : {
              'sky-color': '#e9edf2',
              'sky-horizon-blend': 0.4,
              'horizon-color': '#cbd8e8',
              'horizon-fog-blend': 0.4,
              'fog-color': '#eef2f6',
              'fog-ground-blend': 0.2,
              'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.75, 5, 0.35, 7, 0],
            },
      )
    } catch {
      // ignore if sky not supported
    }
  }
}

export default function MapView({
  markers = [],
  center = [77.6, 20.5],
  zoom = 2.15,
  globe = false,
  interactive = true,
  theme = 'dark',
  size = 'm',
  className = '',
  onSelectMarker,
}) {
  const containerRef = useRef(null)
  const mapRef = useRef(null)
  const markerObjsRef = useRef([])
  const fallbackUsedRef = useRef(false)
  const [hovered, setHovered] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const isDark = theme === 'dark'
  const lastThemeRef = useRef(isDark)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    lastThemeRef.current = isDark
    fallbackUsedRef.current = false

    let map
    try {
      map = new maplibregl.Map({
        container: el,
        style: isDark ? REMOTE_STYLES.dark : REMOTE_STYLES.light,
        center,
        zoom,
        minZoom: globe ? 1.2 : 0.8,
        maxZoom: 16,
        interactive,
        attributionControl: false,
        renderWorldCopies: !globe,
        dragRotate: interactive,
        pitchWithRotate: interactive,
      })

      map.on('style.load', () => {
        applyGlobeEffects(map, globe, lastThemeRef.current)
        setLoaded(true)
      })
      map.on('load', () => setLoaded(true))
      map.on('movestart', () => setHovered(null))
      map.on('error', (ev) => {
        if (!fallbackUsedRef.current && ev?.error?.message?.includes('style')) {
          fallbackUsedRef.current = true
          map.setStyle(buildOfflineStyle(lastThemeRef.current))
        }
      })

      mapRef.current = map
    } catch (err) {
      console.warn('[MapView] init warning:', err)
      setLoaded(true)
    }

    return () => {
      markerObjsRef.current.forEach((m) => m.remove())
      markerObjsRef.current = []
      if (map) map.remove()
      mapRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globe, interactive])

  useEffect(() => {
    const map = mapRef.current
    if (!map || lastThemeRef.current === isDark) return
    lastThemeRef.current = isDark
    fallbackUsedRef.current = false
    map.setStyle(isDark ? REMOTE_STYLES.dark : REMOTE_STYLES.light)
    map.once('style.load', () => {
      applyGlobeEffects(map, globe, isDark)
    })
  }, [isDark, globe])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (center && Number.isFinite(center[0]) && Number.isFinite(center[1])) {
      map.jumpTo({ center, zoom })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center?.[0], center?.[1], zoom])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    markerObjsRef.current.forEach((m) => m.remove())
    markerObjsRef.current = []

    markers.forEach((item) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = [
        'map-view-marker',
        size === 's' && 'map-view-marker--s',
        onSelectMarker && 'map-view-marker--clickable',
      ]
        .filter(Boolean)
        .join(' ')
      btn.style.background = 'transparent'
      btn.style.border = '0'
      btn.style.padding = '0'
      btn.setAttribute('aria-label', item.title || item.place || 'Memory location')

      const dot = document.createElement('span')
      dot.className = 'map-view-marker-dot'
      dot.style.display = 'block'
      if (!isDark) {
        dot.style.backgroundColor = '#1a1a1b'
        dot.style.boxShadow = '0 0 8px 3px rgba(0,0,0,0.3)'
      } else {
        dot.style.backgroundColor = '#ffffff'
        dot.style.boxShadow = '0 0 10px 3px rgba(237, 128, 8, 0.55)'
      }
      btn.appendChild(dot)

      if (onSelectMarker) {
        btn.addEventListener('click', (e) => {
          e.stopPropagation()
          onSelectMarker(item)
        })
      }

      if ((item.thumbBitmap || item.thumbUrl || item.url) && onSelectMarker) {
        btn.addEventListener('mouseenter', () => {
          const rect = btn.getBoundingClientRect()
          const hostRect = containerRef.current?.getBoundingClientRect()
          if (!hostRect) return
          setHovered({
            item,
            x: rect.left - hostRect.left + rect.width / 2,
            y: rect.top - hostRect.top,
          })
        })
        btn.addEventListener('mouseleave', () => {
          setHovered((prev) => (prev?.item?.id === item.id ? null : prev))
        })
      }

      const marker = new maplibregl.Marker({ element: btn, anchor: 'center' })
        .setLngLat([item.longitude, item.latitude])
        .addTo(map)
      markerObjsRef.current.push(marker)
    })
  }, [markers, onSelectMarker, isDark, size])

  return (
    <div className={`map-view ${loaded ? 'map-view--loaded' : ''} ${className}`.trim()}>
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />

      {hovered && (
        <div
          className="map-view-preview"
          style={{
            left: hovered.x,
            top: hovered.y,
          }}
        >
          <ProtectedPhoto
            shot={hovered.item}
            className="map-view-preview-image"
            alt={hovered.item.title || ''}
          />
          {(hovered.item.title || hovered.item.place) && (
            <div
              className="caption"
              style={{
                padding: '6px 6px 2px',
                color: '#fff',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: 120,
              }}
            >
              {hovered.item.title || hovered.item.place}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
