const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

export default function RollingNumber({ value = 0, duration = 600, className = '' }) {
  const text = String(Math.max(0, Math.floor(Number(value) || 0)))
  const chars = text.split('')

  return (
    <span
      className={`rolling-number ${className}`.trim()}
      style={{ '--rolling-number-duration': `${duration}ms` }}
    >
      <span className="rolling-number-text">{text}</span>
      <span className="rolling-number-digits" aria-hidden="true">
        {chars.map((ch, idx) => {
          const digit = Number(ch)
          return (
            <span key={idx} className="rolling-number-digit">
              <span className="rolling-number-sizer">{ch}</span>
              <span
                className="rolling-number-strip"
                style={{ '--rolling-number-digit': Number.isFinite(digit) ? digit : 0 }}
              >
                {DIGITS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          )
        })}
      </span>
    </span>
  )
}
