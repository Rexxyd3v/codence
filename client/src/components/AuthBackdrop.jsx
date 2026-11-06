import React from 'react'

const symbols = '01{}[]<>/;:=+abcdef'

// Fixed values keep the pattern steady when the sign-in form updates.
const streams = Array.from({ length: 30 }, (_, column) => {
  const length = 12 + (column * 7) % 17
  const characters = Array.from({ length }, (_, row) => (
    symbols[(column * 13 + row * 7 + row * row) % symbols.length]
  ))

  return {
    text: characters.join('\n'),
    head: symbols[column % symbols.length],
    duration: 16 + (column * 7) % 19,
    delay: -((column * 11) % 31),
    opacity: .55 + (column % 4) * .15,
  }
})

function CodeStream({ stream, index }) {
  return (
    <div
      className="auth-matrix-column"
      style={{
        left: `${(index + .5) / streams.length * 100}%`,
        opacity: stream.opacity,
        '--fall-duration': `${stream.duration}s`,
        '--fall-delay': `${stream.delay}s`,
      }}
    >
      <div className="auth-matrix-track">
        {/* Two equal sections make the downward motion loop seamlessly. */}
        {[0, 1].map(copy => (
          <div className="auth-matrix-segment" key={copy}>
            <span className="auth-matrix-tail">{stream.text}</span>
            <span className="auth-matrix-head">{stream.head}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <div className="auth-matrix">
        {streams.map((stream, index) => (
          <CodeStream key={index} stream={stream} index={index} />
        ))}
      </div>
    </div>
  )
}
