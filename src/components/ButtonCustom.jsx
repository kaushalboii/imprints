import { useId } from 'react'

function RollingText({ text }) {
  const chars = String(text || '').split('')
  return (
    <span className="label button-custom-roll">
      <span className="button-custom-label-text">{text}</span>
      <span className="button-custom-roll-row" aria-hidden="true">
        {chars.map((ch, i) => (
          <span key={i} className="button-custom-letter" style={{ '--letter-index': i }}>
            {ch === ' ' ? '\u00a0' : ch}
          </span>
        ))}
      </span>
      <span className="button-custom-roll-row" aria-hidden="true">
        {chars.map((ch, i) => (
          <span key={i} className="button-custom-letter" style={{ '--letter-index': i }}>
            {ch === ' ' ? '\u00a0' : ch}
          </span>
        ))}
      </span>
    </span>
  )
}

export default function ButtonCustom({
  as = 'button',
  children,
  label,
  variant = 'secondary', // 'primary' | 'secondary' | 'outline'
  size = 'm', // 's' | 'm' | 'l'
  motion = 'none', // 'none' | 'arrow-start' | 'arrow-end' | 'reveal-start' | 'reveal-end'
  discIcon = null,
  discClassName = '',
  icon = null,
  media = null,
  shortcut = null,
  toggled = false,
  className = '',
  goo = true,
  ...props
}) {
  const filterId = useId().replace(/:/g, '')
  const Tag = as
  const hasGoo = goo && motion !== 'none'

  const classes = [
    'button-custom',
    `button-custom-size-${size}`,
    variant === 'secondary' && 'button-custom-secondary',
    variant === 'outline' && 'button-custom-outline',
    variant === 'destructive' && 'button-custom-destructive',
    motion !== 'none' && `button-custom-${motion}`,
    media && 'button-custom-has-media',
    toggled && 'button-custom-toggle button-custom-toggled',
    !toggled && motion === 'toggle' && 'button-custom-toggle',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <Tag className={classes} {...props}>
      {hasGoo && (
        <>
          <svg className="button-custom-goo-defs" aria-hidden="true">
            <defs>
              <filter id={`goo-${filterId}`}>
                <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="blur" />
                <feColorMatrix
                  in="blur"
                  mode="matrix"
                  values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
                  result="goo"
                />
                <feComposite in="SourceGraphic" in2="goo" operator="atop" />
              </filter>
            </defs>
          </svg>
          <span className="button-custom-goo" aria-hidden="true" style={{ filter: `url(#goo-${filterId})` }}>
            <span className="button-custom-goo-disc" />
            <span className="button-custom-goo-pill" />
          </span>
        </>
      )}

      {(motion !== 'none' || discIcon) && (
        <span className={`button-custom-disc ${discClassName}`.trim()} aria-hidden="true">
          {discIcon}
        </span>
      )}

      <span className="button-custom-pill">
        {media && <span className="button-custom-media">{media}</span>}
        {icon && <span className="button-custom-icon">{icon}</span>}
        {label ? <RollingText text={label} /> : children}
        {shortcut && (
          <span className="shortcut shortcut-size-xs shortcut-tone-inherit shortcut-variant-outlined button-custom-shortcut">
            <span className="shortcut-keys">
              <span className="shortcut-key">{shortcut}</span>
            </span>
          </span>
        )}
      </span>
    </Tag>
  )
}
