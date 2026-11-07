const symbols = '01{}[]<>/;:=+abcdef()'

const layers = [
  { name: 'far', size: 11, lineHeight: 22, speed: 26, opacity: 0.34 },
  { name: 'middle', size: 12, lineHeight: 24, speed: 42, opacity: 0.6 },
  { name: 'near', size: 14, lineHeight: 26, speed: 58, opacity: 0.9 },
  { name: 'middle', size: 12, lineHeight: 24, speed: 36, opacity: 0.48 },
]

// Fixed values keep the pattern steady when the sign-in form updates.
const streams = Array.from({ length: 48 }, (_, column) => {
  const layer = layers[column % layers.length]
  const length = 18 + ((column * 7) % 21)
  const characters = Array.from(
    { length },
    (_, row) => symbols[(column * 13 + row * 7 + row * row) % symbols.length]
  )

  const height = (length + 7 + ((column * 3) % 12)) * layer.lineHeight
  const duration = height / layer.speed
  const head = symbols[column % symbols.length]

  return {
    layer,
    height,
    text: characters.join('\n'),
    heads: [
      head,
      symbols[(column + 5) % symbols.length],
      symbols[(column + 11) % symbols.length],
      head,
    ],
    duration,
    delay: -((column * 11) % duration),
  }
})

function CodeStream({ stream, index }) {
  return (
    <div
      className={'auth-matrix-column auth-matrix-' + stream.layer.name}
      style={{
        left: `${((index + 0.5) / streams.length) * 100}%`,
        opacity: stream.layer.opacity,
        fontSize: stream.layer.size + 'px',
        lineHeight: stream.layer.lineHeight + 'px',
        '--stream-height': stream.height + 'px',
        '--stream-line-height': stream.layer.lineHeight + 'px',
        '--fall-duration': `${stream.duration}s`,
        '--fall-delay': `${stream.delay}s`,
      }}
    >
      <div className="auth-matrix-track">
        {/* Two equal sections make the downward motion loop seamlessly. */}
        {[0, 1].map(copy => (
          <div className="auth-matrix-segment" key={copy}>
            <span className="auth-matrix-tail">{stream.text}</span>
            <span className="auth-matrix-head">
              <span className="auth-matrix-head-steps">
                {stream.heads.map((character, row) => (
                  <span key={row}>{character}</span>
                ))}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <div className="auth-matrix-atmosphere" />
      <div className="auth-matrix">
        {streams.map((stream, index) => (
          <CodeStream key={index} stream={stream} index={index} />
        ))}
      </div>
    </div>
  )
}
