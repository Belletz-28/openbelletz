// Fixed-step export. Composite the real WebGL frame with editorial titles,
// keeping wall-clock performance counters out of the offline render.
import { writeFileSync, mkdirSync } from 'node:fs'

export async function film(browser, base, dir) {
  mkdirSync(dir, { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  await page.goto(base + '?capture')
  await page.waitForSelector('#controls')
  await page.evaluate(async () => {
    await Promise.all(
      ['800 66px Bricolage', '600 16px JetBrains', '500 18px Geist'].map((font) => document.fonts.load(font)),
    )
    const logo = document.querySelector('.logo__mark')
    const mark = new Image()
    mark.src =
      'data:image/svg+xml,' +
      encodeURIComponent(
        logo.outerHTML
          .replaceAll('class="logo__yellow"', 'fill="#ffc400"')
          .replaceAll('currentColor', '#f2ede3'),
      )
    await mark.decode()
    document.querySelector('#count').value = '8192'
    const canvas = document.createElement('canvas')
    canvas.width = 1280
    canvas.height = 720
    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
    window.frame = (i) => {
      const t = i / 24
      window.captureFrame(t)
      ctx.drawImage(document.querySelector('#sky'), 0, 0)
      ctx.drawImage(document.querySelector('#scene'), 0, 0)
      ctx.drawImage(mark, 40, 30, 44, 41)
      ctx.fillStyle = '#f2ede3'
      ctx.font = '600 12px JetBrains'
      ctx.fillText('BUILD WITH', 94, 41)
      ctx.font = '800 28px Bricolage'
      ctx.fillText('Belletz', 93, 68)
      ctx.font = '800 68px Bricolage'
      ctx.fillText('Vesper', 40, 146)
      ctx.fillStyle = '#ffc400'
      ctx.fillRect(42 + ctx.measureText('Vesper').width, 136, 10, 10)
      ctx.fillRect(40, 634, 9, 9)
      ctx.font = '600 16px JetBrains'
      ctx.fillText('LAB  /  BLOOD → WASM', 61, 645)
      ctx.fillStyle = '#f2ede3'
      ctx.font = '500 22px Geist'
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
        40,
        678,
      )
      ctx.fillStyle = '#f2ede3'
      ctx.font = '600 16px JetBrains'
      ctx.fillText('SEED 0042   /   OFFLINE RENDER', 930, 668)
      ctx.fillStyle = '#ffc400'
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
