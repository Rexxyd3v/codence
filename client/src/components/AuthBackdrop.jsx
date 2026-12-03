import { useEffect, useRef } from 'react'

const SYMBOLS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz{}[]<>/\\|_+-=:;.*'
const CELL_W = 16
const CELL_H = 19

function randomSymbol() {
  return SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]
}

export default function AuthBackdrop() {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let width = 0
    let height = 0
    let cols = 0
    let rows = 0
    let grid = []
    let drops = []
    let frameId = 0

    function buildScene() {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = Math.max(1, rect.width)
      height = Math.max(1, rect.height)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      cols = Math.ceil(width / CELL_W) + 1
      rows = Math.ceil(height / CELL_H) + 1

      grid = Array.from({ length: cols * rows }, (_, idx) => ({
        char: randomSymbol(),
        baseAlpha: 0.025 + ((idx * 17) % 7) * 0.006,
        tick: (idx * 19) % 90,
      }))

      // Multiple staggered vertical rain lines per column with varying visibility
      drops = []
      for (let c = 0; c < cols; c++) {
        const streamsInCol = c % 3 === 0 ? 2 : 1
        for (let s = 0; s < streamsInCol; s++) {
          const intensity = 0.22 + Math.random() * 0.65
          drops.push({
            col: c,
            y: Math.random() * (rows + 20) - 20,
            speed: 0.09 + Math.random() * 0.22,
            length: 7 + Math.floor(Math.random() * 14),
            intensity,
          })
        }
      }
    }

    function drawFrame(animate) {
      ctx.clearRect(0, 0, width, height)
      ctx.font = '12px "IBM Plex Mono", monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      // Compute rain trail brightness per cell
      const trailBoost = new Float32Array(cols * rows)

      for (let i = 0; i < drops.length; i++) {
        const drop = drops[i]
        if (animate) {
          drop.y += drop.speed
          if (drop.y - drop.length > rows) {
            drop.y = -Math.random() * 16
            drop.speed = 0.09 + Math.random() * 0.22
            drop.length = 7 + Math.floor(Math.random() * 14)
            drop.intensity = 0.22 + Math.random() * 0.65
          }
        }

        const headRow = Math.floor(drop.y)
        for (let offset = 0; offset < drop.length; offset++) {
          const r = headRow - offset
          if (r < 0 || r >= rows) continue
          const fade = 1 - offset / drop.length
          const boost = drop.intensity * fade * fade
          const idx = r * cols + drop.col
          if (boost > trailBoost[idx]) {
            trailBoost[idx] = boost
          }
        }
      }

      for (let r = 0; r < rows; r++) {
        const y = r * CELL_H + CELL_H * 0.5
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c
          const cell = grid[idx]
          const boost = trailBoost[idx]

          if (animate) {
            cell.tick += 1
            if (cell.tick > 110 || (boost > 0.35 && Math.random() < 0.06)) {
              cell.tick = 0
              cell.char = randomSymbol()
            }
          }

          const alpha = Math.min(0.88, cell.baseAlpha + boost)
          if (alpha < 0.025) continue

          const x = c * CELL_W + CELL_W * 0.5
          ctx.fillStyle = boost > 0.55
            ? `rgba(240, 244, 255, ${alpha})`
            : `rgba(186, 198, 222, ${alpha})`
          ctx.fillText(cell.char, x, y)
        }
      }
    }

    function tick() {
      if (!document.hidden && !reducedMotion.matches) {
        drawFrame(true)
      }
      frameId = window.requestAnimationFrame(tick)
    }

    buildScene()
    drawFrame(false)

    const observer = new ResizeObserver(() => {
      buildScene()
      drawFrame(false)
    })
    observer.observe(canvas)

    if (!reducedMotion.matches) {
      frameId = window.requestAnimationFrame(tick)
    }

    return () => {
      window.cancelAnimationFrame(frameId)
      observer.disconnect()
    }
  }, [])

  return (
    <div className="auth-backdrop" aria-hidden="true">
      <div className="auth-matrix-atmosphere" />
      <canvas ref={canvasRef} className="auth-matrix-canvas" />
    </div>
  )
}
