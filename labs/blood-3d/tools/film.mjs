// Fixed-step export. Composite the real WebGL frame with editorial titles,
// keeping wall-clock performance counters out of the offline render.
import { writeFileSync, mkdirSync } from 'node:fs'

export async function film(browser, base, dir) {
  mkdirSync(dir, { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  await page.goto(base + '?capture')
  await page.waitForSelector('#controls')
  await page.evaluate(() => {
    document.querySelector('#count').value = '8192'
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
    const bg = ctx.createRadialGradient(640, 350, 10, 640, 350, 680)
    bg.addColorStop(0, '#28495a')
    bg.addColorStop(0.58, '#101e30')
    bg.addColorStop(1, '#060b15')
    window.frame = (i) => {
      const t = i / 24
      window.captureFrame(t)
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 1280, 720)
      ctx.drawImage(document.querySelector('#sky'), 0, 0)
      ctx.drawImage(document.querySelector('#scene'), 0, 0)
      ctx.fillStyle = '#a5f5df'
      ctx.font = '18px monospace'
      ctx.fillText('BELLETZ  /  LABS     +     BLOOD → WASM', 48, 54)
      ctx.fillStyle = '#fcf7e9'
      ctx.font = '74px Georgia, serif'
      ctx.fillText('Vesper.', 44, 138)
      ctx.font = '22px monospace'
      ctx.fillText(
        t < 4
          ? '01    ' + 4000 * Math.floor(t * 12) + ' droplets'
          : t < 6
            ? '02    64 × 64 inverse FFT'
            : t < 9
              ? '03    Procedural forest'
              : t < 12
                ? '04    8,192 agents'
                : '05    Night swarm',
        48,
        668,
      )
      ctx.fillStyle = '#a5f5df'
      ctx.font = '16px monospace'
      ctx.fillText('SEED 0042   /   OFFLINE RENDER', 930, 668)
      ctx.fillStyle = '#ff8964'
      ctx.fillRect(0, 716, (1280 * i) / 383, 4)
      return canvas.toDataURL('image/jpeg', 0.965).split(',')[1]
    }
  })
  for (let i = 0; i < 384; i++) {
    const data = await page.evaluate((i) => window.frame(i), i)
    writeFileSync(dir + '/' + i + '.jpg', Buffer.from(data, 'base64'))
    if (i % 48 === 0) console.log(i)
  }
}
