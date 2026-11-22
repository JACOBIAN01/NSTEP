// Turns an on-screen chart into a PNG that pastes into Slack or Docs.
//
// The live SVG is styled by Tailwind classes, which an image drawn from the
// serialized markup cannot see. So the clone gets each element's computed
// paint and text styles written inline before it is rasterised.

const INLINED = [
  'fill',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'letter-spacing',
  'text-anchor',
  'dominant-baseline',
]

function inlineStyles(source, clone) {
  const sourceNodes = [source, ...source.querySelectorAll('*')]
  const cloneNodes = [clone, ...clone.querySelectorAll('*')]

  sourceNodes.forEach((node, i) => {
    const computed = window.getComputedStyle(node)
    const style = INLINED.map((prop) => `${prop}:${computed.getPropertyValue(prop)}`).join(';')
    cloneNodes[i].setAttribute('style', style)
    cloneNodes[i].removeAttribute('class')
  })
}

/** Renders the SVG at `scale`× onto a white canvas and returns a PNG blob. */
export async function svgToPngBlob(svg, { scale = 2 } = {}) {
  const width = Number(svg.getAttribute('width')) || svg.viewBox.baseVal.width
  const height = Number(svg.getAttribute('height')) || svg.viewBox.baseVal.height

  const clone = svg.cloneNode(true)
  inlineStyles(svg, clone)
  // Screen-reader-only content has no place in the picture.
  clone.querySelectorAll('[data-export="skip"]').forEach((node) => node.remove())
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', width)
  clone.setAttribute('height', height)

  const markup = new XMLSerializer().serializeToString(clone)
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }))

  try {
    const image = new Image()
    image.decoding = 'sync'
    await new Promise((resolve, reject) => {
      image.onload = resolve
      image.onerror = () => reject(new Error('The chart could not be drawn as an image.'))
      image.src = url
    })

    const canvas = document.createElement('canvas')
    canvas.width = width * scale
    canvas.height = height * scale
    const context = canvas.getContext('2d')
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.scale(scale, scale)
    context.drawImage(image, 0, 0, width, height)

    return await new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error('The chart image was empty.'))),
        'image/png',
      )
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function canCopyImages() {
  return Boolean(navigator.clipboard?.write && window.ClipboardItem)
}

/**
 * Copies the chart as an image. The blob is handed over as a promise so Safari
 * keeps the click's user activation while the PNG is still being drawn.
 */
export async function copyChartImage(svg) {
  if (!canCopyImages()) {
    throw new Error('This browser cannot copy images. Use Download PNG instead.')
  }
  try {
    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': svgToPngBlob(svg) })])
  } catch {
    // The browser's own reasons ("Document is not focused", a denied
    // permission) mean nothing to an examiner; what to do next does.
    throw new Error("Couldn't copy the chart. Click the page and try again, or use Download PNG.")
  }
}

export async function downloadChartImage(svg, fileName) {
  const blob = await svgToPngBlob(svg)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// "marks-final-mentor-1-21-nov.png": lowercase, hyphenated, no punctuation.
export function chartFileName(parts) {
  const slug = parts
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'chart'}.png`
}
