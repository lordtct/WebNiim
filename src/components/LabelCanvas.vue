<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { LabelElement } from '../model/types'
import { minSize } from '../model/document'
import {
  bandMm,
  beginGesture,
  doc,
  endGesture,
  model,
  previewMode,
  quantize,
  selected,
  selectedId,
} from '../editor/store'
import { settings } from '../editor/settings'
import { editorVars } from '../editor/printing'
import { drawDocument, viewRect } from '../render/renderer'
import { renderDocument } from '../render/document'
import { onFontLoaded } from '../render/fonts'
import { onImageDecoded } from '../render/images'
import { onCodesReady } from '../render/codes'

const emit = defineEmits<{
  editText: [id: number]
  cursor: [pos: { x: number; y: number } | null]
}>()

const wrap = ref<HTMLDivElement>()
const canvas = ref<HTMLCanvasElement>()
let cssW = 0
let cssH = 0
let dpr = 1

/** CSS px per mm, and the label's top-left in CSS px. */
const view = reactive({ scale: 10, ox: 0, oy: 0 })
const fitMode = ref(true)
const PX_PER_MM_100 = 96 / 25.4
const zoomPct = computed(() => Math.round((view.scale / PX_PER_MM_100) * 100))
const ACCENT = '#2563eb'
const GUIDE = '#e11d8f'

// ---------------- view ----------------

function fit() {
  if (!cssW || !cssH) return
  const m = cssW < 500 ? 14 : 36
  const W = doc.value.widthMm
  const H = doc.value.heightMm
  view.scale = Math.max(1, Math.min((cssW - 2 * m) / W, (cssH - 2 * m) / H))
  view.ox = (cssW - W * view.scale) / 2
  view.oy = (cssH - H * view.scale) / 2
  fitMode.value = true
}

function zoomAt(newScale: number, ax = cssW / 2, ay = cssH / 2) {
  const s = Math.max(1, Math.min(250, newScale))
  const mx = (ax - view.ox) / view.scale
  const my = (ay - view.oy) / view.scale
  view.scale = s
  view.ox = ax - mx * s
  view.oy = ay - my * s
  fitMode.value = false
}
const zoomIn = () => zoomAt(view.scale * 1.25)
const zoomOut = () => zoomAt(view.scale / 1.25)
const setZoomPct = (pct: number) => zoomAt((pct / 100) * PX_PER_MM_100)

defineExpose({ fit, zoomIn, zoomOut, setZoomPct, zoomPct })

// ---------------- drawing ----------------

let raf = 0
function invalidate() {
  if (!raf) raf = requestAnimationFrame(draw)
}

let hatch: CanvasPattern | null = null
function hatchPattern(ctx: CanvasRenderingContext2D) {
  if (hatch) return hatch
  const p = document.createElement('canvas')
  p.width = p.height = 8
  const c = p.getContext('2d')!
  c.strokeStyle = 'rgba(90,100,120,0.35)'
  c.lineWidth = 1.5
  c.beginPath()
  c.moveTo(-2, 10)
  c.lineTo(10, -2)
  c.stroke()
  hatch = ctx.createPattern(p, 'repeat')
  return hatch
}

const toCss = (e: LabelElement) => viewRect(e, { scale: view.scale, originX: view.ox, originY: view.oy, dpm: 8, vars: editorVars.value })

function draw() {
  raf = 0
  const c = canvas.value
  if (!c) return
  const ctx = c.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cssW, cssH)
  const d = doc.value
  const W = d.widthMm * view.scale
  const H = d.heightMm * view.scale
  const radius = Math.min(1.2 * view.scale, 10)

  // label paper
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.28)'
  ctx.shadowBlur = 14
  ctx.shadowOffsetY = 3
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.roundRect(view.ox, view.oy, W, H, radius)
  ctx.fill()
  ctx.restore()

  // content, clipped to the label
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(view.ox, view.oy, W, H, radius)
  ctx.clip()
  const pending = { value: false }
  if (previewMode.value) {
    const out = renderDocument(d, model.value, editorVars.value)
    pending.value = out.pending
    const r = out.raster
    const img = new ImageData(r.width, r.height)
    for (let i = 0; i < r.black.length; i++) {
      const v = r.black[i] ? 20 : 255
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v
      img.data[i * 4 + 3] = 255
    }
    const tmp = new OffscreenCanvas(r.width, r.height)
    tmp.getContext('2d')!.putImageData(img, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(tmp, view.ox, view.oy, W, H)
  } else {
    drawDocument(ctx, d, {
      scale: view.scale,
      originX: view.ox,
      originY: view.oy,
      dpm: model.value.dotsPerMm,
      vars: editorVars.value,
      pending,
    })
  }
  // strips the print head can't reach
  const band = bandMm()
  if (band.top > 0.01) {
    ctx.fillStyle = 'rgba(235,238,244,0.55)'
    const topH = band.top * view.scale
    const botY = view.oy + (band.top + band.height) * view.scale
    ctx.fillRect(view.ox, view.oy, W, topH)
    ctx.fillRect(view.ox, botY, W, view.oy + H - botY)
    ctx.fillStyle = hatchPattern(ctx) ?? 'rgba(0,0,0,0.1)'
    ctx.fillRect(view.ox, view.oy, W, topH)
    ctx.fillRect(view.ox, botY, W, view.oy + H - botY)
  }
  ctx.restore()

  // elements sticking out of the label
  for (const e of d.elements) {
    if (e.x < -0.01 || e.y < -0.01 || e.x + e.width > d.widthMm + 0.01 || e.y + e.height > d.heightMm + 0.01) {
      const r = toCss(e)
      ctx.strokeStyle = '#f59e0b'
      ctx.lineWidth = 1.5
      ctx.setLineDash([2, 3])
      ctx.strokeRect(r.x, r.y, r.w, r.h)
      ctx.setLineDash([])
    }
  }

  // hover
  const hov = d.elements.find((e) => e.id === hoverId.value)
  if (hov && hov.id !== selectedId.value && !gesture) {
    const r = toCss(hov)
    ctx.strokeStyle = 'rgba(37,99,235,0.55)'
    ctx.lineWidth = 1
    ctx.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1)
  }

  // selection
  const sel = selected.value
  if (sel) {
    const r = toCss(sel)
    ctx.strokeStyle = ACCENT
    ctx.lineWidth = 1.5
    if (sel.locked) ctx.setLineDash([4, 3])
    ctx.strokeRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2)
    ctx.setLineDash([])
    if (sel.locked) drawLock(ctx, r.x + r.w + 4, r.y - 4)
    else
      for (const h of handlesFor(sel)) {
        const p = handlePos(r, h)
        ctx.fillStyle = '#fff'
        ctx.strokeStyle = ACCENT
        ctx.lineWidth = 1.5
        ctx.beginPath()
        if (touchMode.value) ctx.arc(p.x, p.y, 7, 0, Math.PI * 2)
        else ctx.rect(p.x - 4.5, p.y - 4.5, 9, 9)
        ctx.fill()
        ctx.stroke()
      }
  }

  // snap guides
  if (guides.length) {
    ctx.strokeStyle = GUIDE
    ctx.lineWidth = 1
    ctx.setLineDash([4, 3])
    for (const g of guides) {
      ctx.beginPath()
      if (g.axis === 'x') {
        const x = Math.round(view.ox + g.at * view.scale) + 0.5
        ctx.moveTo(x, view.oy - 14)
        ctx.lineTo(x, view.oy + H + 14)
      } else {
        const y = Math.round(view.oy + g.at * view.scale) + 0.5
        ctx.moveTo(view.ox - 14, y)
        ctx.lineTo(view.ox + W + 14, y)
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
  }
}

function drawLock(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save()
  ctx.fillStyle = ACCENT
  ctx.strokeStyle = ACCENT
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.arc(x + 5, y - 2, 3.2, Math.PI, 0)
  ctx.stroke()
  ctx.beginPath()
  ctx.roundRect(x, y - 2, 10, 8, 1.5)
  ctx.fill()
  ctx.restore()
}

// ---------------- hit testing ----------------

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
const touchMode = ref(false)

function handlesFor(e: LabelElement): Handle[] {
  if (e.type === 'shape' && e.shape === 'HorizontalLine') return ['w', 'e']
  if (e.type === 'shape' && e.shape === 'VerticalLine') return ['n', 's']
  const r = toCss(e)
  const all: Handle[] = ['nw', 'ne', 'se', 'sw']
  const min = touchMode.value ? 56 : 34
  if (r.w >= min) all.push('n', 's')
  if (r.h >= min) all.push('e', 'w')
  return all
}

function handlePos(r: { x: number; y: number; w: number; h: number }, h: Handle) {
  const x = h.includes('w') ? r.x - 1 : h.includes('e') ? r.x + r.w + 1 : r.x + r.w / 2
  const y = h.includes('n') ? r.y - 1 : h.includes('s') ? r.y + r.h + 1 : r.y + r.h / 2
  return { x, y }
}

function hitHandle(e: LabelElement, px: number, py: number): Handle | null {
  const r = toCss(e)
  const tol = touchMode.value ? 18 : 8
  let best: Handle | null = null
  let bestD = Infinity
  for (const h of handlesFor(e)) {
    const p = handlePos(r, h)
    const d = Math.hypot(p.x - px, p.y - py)
    if (d <= tol && d < bestD) {
      best = h
      bestD = d
    }
  }
  return best
}

function hitElement(px: number, py: number): LabelElement | null {
  const els = doc.value.elements
  const tol = touchMode.value ? 8 : 3
  for (let i = els.length - 1; i >= 0; i--) {
    const r = toCss(els[i])
    if (px >= r.x - tol && px <= r.x + r.w + tol && py >= r.y - tol && py <= r.y + r.h + tol) return els[i]
  }
  return null
}

const CURSORS: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
}

// ---------------- snapping ----------------

interface Guide {
  axis: 'x' | 'y'
  at: number
}
let guides: Guide[] = []

function snapTargets(exclude: number) {
  const d = doc.value
  const band = bandMm()
  const xs = [0, d.widthMm / 2, d.widthMm]
  const ys = [0, d.heightMm / 2, d.heightMm, band.top, band.top + band.height]
  for (const e of d.elements) {
    if (e.id === exclude) continue
    xs.push(e.x, e.x + e.width / 2, e.x + e.width)
    ys.push(e.y, e.y + e.height / 2, e.y + e.height)
  }
  return { xs, ys }
}

/** Finds the smallest shift that puts one of `values` on one of `targets`, within the threshold. */
function snap1D(values: number[], targets: number[], thr: number): { delta: number; at: number } | null {
  let best: { delta: number; at: number } | null = null
  for (const v of values)
    for (const t of targets) {
      const delta = t - v
      if (Math.abs(delta) <= thr && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, at: t }
    }
  return best
}

// ---------------- gestures ----------------

type Gesture =
  | { kind: 'move'; id: number; sx: number; sy: number; ex: number; ey: number; started: boolean }
  | { kind: 'resize'; id: number; handle: Handle; sx: number; sy: number; r0: Box; started: boolean }
  | { kind: 'pan'; sx: number; sy: number; ox0: number; oy0: number }
  | { kind: 'pinch'; d0: number; mx0: number; my0: number; scale0: number; ox0: number; oy0: number }
interface Box {
  x: number
  y: number
  w: number
  h: number
}

let gesture: Gesture | null = null
const pointers = new Map<number, { x: number; y: number }>()
const hoverId = ref<number | null>(null)
let lastTap = { t: 0, id: -1 }

function local(e: PointerEvent | WheelEvent | MouseEvent) {
  const b = canvas.value!.getBoundingClientRect()
  return { x: e.clientX - b.left, y: e.clientY - b.top }
}
const toMm = (p: { x: number; y: number }) => ({ x: (p.x - view.ox) / view.scale, y: (p.y - view.oy) / view.scale })

function finishGesture() {
  if (gesture && (gesture.kind === 'move' || gesture.kind === 'resize') && gesture.started) endGesture()
  gesture = null
  if (guides.length) {
    guides = []
    invalidate()
  }
}

function onPointerDown(ev: PointerEvent) {
  const c = canvas.value!
  touchMode.value = ev.pointerType !== 'mouse'
  c.setPointerCapture(ev.pointerId)
  const p = local(ev)
  pointers.set(ev.pointerId, p)

  if (pointers.size === 2) {
    finishGesture()
    const [a, b] = [...pointers.values()]
    gesture = {
      kind: 'pinch',
      d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mx0: (a.x + b.x) / 2,
      my0: (a.y + b.y) / 2,
      scale0: view.scale,
      ox0: view.ox,
      oy0: view.oy,
    }
    return
  }
  if (pointers.size > 2) return

  if (ev.pointerType === 'mouse' && ev.button === 1) {
    ev.preventDefault()
    gesture = { kind: 'pan', sx: p.x, sy: p.y, ox0: view.ox, oy0: view.oy }
    return
  }
  if (ev.pointerType === 'mouse' && ev.button !== 0) {
    const hit = hitElement(p.x, p.y)
    selectedId.value = hit?.id ?? null
    return
  }

  const mm = toMm(p)
  const sel = selected.value
  if (sel && !sel.locked) {
    const h = hitHandle(sel, p.x, p.y)
    if (h) {
      gesture = { kind: 'resize', id: sel.id, handle: h, sx: mm.x, sy: mm.y, r0: { x: sel.x, y: sel.y, w: sel.width, h: sel.height }, started: false }
      return
    }
  }
  const hit = hitElement(p.x, p.y)
  if (hit) {
    // double tap on touch edits text
    const now = performance.now()
    if (touchMode.value && hit.type === 'text' && lastTap.id === hit.id && now - lastTap.t < 350) {
      emit('editText', hit.id)
      lastTap = { t: 0, id: -1 }
    } else lastTap = { t: now, id: hit.id }
    selectedId.value = hit.id
    if (!hit.locked) gesture = { kind: 'move', id: hit.id, sx: mm.x, sy: mm.y, ex: hit.x, ey: hit.y, started: false }
    return
  }
  selectedId.value = null
  gesture = { kind: 'pan', sx: p.x, sy: p.y, ox0: view.ox, oy0: view.oy }
}

function onPointerMove(ev: PointerEvent) {
  const p = local(ev)
  if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, p)
  const mm = toMm(p)
  emit('cursor', mm)

  if (!gesture) {
    if (ev.pointerType === 'mouse') updateHover(p)
    return
  }

  if (gesture.kind === 'pinch') {
    if (pointers.size < 2) return
    const [a, b] = [...pointers.values()]
    const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    const s = Math.max(1, Math.min(250, gesture.scale0 * (d / gesture.d0)))
    // keep the point that was under the fingers' midpoint under it
    const ux = (gesture.mx0 - gesture.ox0) / gesture.scale0
    const uy = (gesture.my0 - gesture.oy0) / gesture.scale0
    view.scale = s
    view.ox = mx - ux * s
    view.oy = my - uy * s
    fitMode.value = false
    return
  }

  if (gesture.kind === 'pan') {
    const dx = p.x - gesture.sx
    const dy = p.y - gesture.sy
    if (Math.abs(dx) + Math.abs(dy) < 3) return
    view.ox = gesture.ox0 + dx
    view.oy = gesture.oy0 + dy
    fitMode.value = false
    return
  }

  const gid = gesture.id
  const el = doc.value.elements.find((e) => e.id === gid)
  if (!el) return
  const dx = mm.x - gesture.sx
  const dy = mm.y - gesture.sy
  if (!gesture.started) {
    const slop = (touchMode.value ? 6 : 3) / view.scale
    if (Math.hypot(dx, dy) < slop) return
    gesture.started = true
    beginGesture()
  }
  const snapOn = settings.snap && !ev.altKey
  const thr = (touchMode.value ? 10 : 6) / view.scale
  const t = snapOn ? snapTargets(el.id) : { xs: [], ys: [] }
  guides = []

  if (gesture.kind === 'move') {
    let ddx = dx
    let ddy = dy
    if (ev.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) ddy = 0
      else ddx = 0
    }
    let nx = gesture.ex + ddx
    let ny = gesture.ey + ddy
    if (snapOn) {
      const sx = snap1D([nx, nx + el.width / 2, nx + el.width], t.xs, thr)
      const sy = snap1D([ny, ny + el.height / 2, ny + el.height], t.ys, thr)
      if (sx) {
        nx += sx.delta
        guides.push({ axis: 'x', at: sx.at })
      }
      if (sy) {
        ny += sy.delta
        guides.push({ axis: 'y', at: sy.at })
      }
    }
    el.x = sx_q(nx, snapOn && guides.some((g) => g.axis === 'x'))
    el.y = sx_q(ny, snapOn && guides.some((g) => g.axis === 'y'))
  } else {
    const h = gesture.handle
    const r0 = gesture.r0
    let { x, y, w, h: hh } = r0
    if (h.includes('e')) w = r0.w + dx
    if (h.includes('w')) {
      w = r0.w - dx
      x = r0.x + dx
    }
    if (h.includes('s')) hh = r0.h + dy
    if (h.includes('n')) {
      hh = r0.h - dy
      y = r0.y + dy
    }
    if (snapOn) {
      if (h.includes('e')) {
        const s = snap1D([x + w], t.xs, thr)
        if (s) {
          w += s.delta
          guides.push({ axis: 'x', at: s.at })
        }
      }
      if (h.includes('w')) {
        const s = snap1D([x], t.xs, thr)
        if (s) {
          x += s.delta
          w -= s.delta
          guides.push({ axis: 'x', at: s.at })
        }
      }
      if (h.includes('s')) {
        const s = snap1D([y + hh], t.ys, thr)
        if (s) {
          hh += s.delta
          guides.push({ axis: 'y', at: s.at })
        }
      }
      if (h.includes('n')) {
        const s = snap1D([y], t.ys, thr)
        if (s) {
          y += s.delta
          hh -= s.delta
          guides.push({ axis: 'y', at: s.at })
        }
      }
    }
    const keepAspect = el.type === 'matrix' || (ev.shiftKey && h.length === 2)
    if (keepAspect && r0.h > 0) {
      const aspect = r0.w / r0.h
      if (h.length === 2) {
        if (Math.abs(w / r0.w) >= Math.abs(hh / r0.h)) hh = w / aspect
        else w = hh * aspect
      } else if (h === 'e' || h === 'w') {
        hh = w / aspect
        y = r0.y + (r0.h - hh) / 2
      } else {
        w = hh * aspect
        x = r0.x + (r0.w - w) / 2
      }
      if (h.includes('w')) x = r0.x + r0.w - w
      if (h.includes('n')) y = r0.y + r0.h - hh
    }
    const min = minSize(el)
    if (w < min) {
      w = min
      if (h.includes('w')) x = r0.x + r0.w - min
    }
    if (hh < min) {
      hh = min
      if (h.includes('n')) y = r0.y + r0.h - min
    }
    el.x = quantize(x)
    el.y = quantize(y)
    el.width = Math.max(min, quantize(w))
    el.height = el.type === 'matrix' ? el.width : Math.max(min, quantize(hh))
  }
  invalidate()
}

/** Snapped positions are kept exact (they may sit between dots); free ones are quantised to dots. */
const sx_q = (v: number, snapped: boolean) => (snapped ? Math.round(v * 1000) / 1000 : quantize(v))

function onPointerUp(ev: PointerEvent) {
  pointers.delete(ev.pointerId)
  if (gesture?.kind === 'pinch') {
    if (pointers.size < 2) gesture = null
    return
  }
  finishGesture()
}

function updateHover(p: { x: number; y: number }) {
  const sel = selected.value
  const h = sel && !sel.locked ? hitHandle(sel, p.x, p.y) : null
  const hit = hitElement(p.x, p.y)
  const c = canvas.value!
  c.style.cursor = h ? CURSORS[h] : hit ? (hit.locked ? 'default' : 'move') : 'default'
  if (hoverId.value !== (hit?.id ?? null)) {
    hoverId.value = hit?.id ?? null
    invalidate()
  }
}

function onLeave() {
  emit('cursor', null)
  if (hoverId.value !== null) {
    hoverId.value = null
    invalidate()
  }
}

function onDblClick(ev: MouseEvent) {
  const p = local(ev)
  const hit = hitElement(p.x, p.y)
  if (hit?.type === 'text') emit('editText', hit.id)
}

function onWheel(ev: WheelEvent) {
  ev.preventDefault()
  const p = local(ev)
  if (ev.ctrlKey || ev.metaKey) {
    zoomAt(view.scale * Math.exp(-ev.deltaY * 0.0025), p.x, p.y)
  } else {
    const k = ev.deltaMode === 1 ? 16 : 1
    view.ox -= (ev.shiftKey ? ev.deltaY : ev.deltaX) * k
    view.oy -= (ev.shiftKey ? 0 : ev.deltaY) * k
    fitMode.value = false
  }
}

// ---------------- lifecycle ----------------

let ro: ResizeObserver | null = null
function resize() {
  const w = wrap.value
  const c = canvas.value
  if (!w || !c) return
  cssW = w.clientWidth
  cssH = w.clientHeight
  dpr = window.devicePixelRatio || 1
  c.width = Math.max(1, Math.round(cssW * dpr))
  c.height = Math.max(1, Math.round(cssH * dpr))
  c.style.width = `${cssW}px`
  c.style.height = `${cssH}px`
  if (fitMode.value) fit()
  invalidate()
}

onMounted(() => {
  ro = new ResizeObserver(resize)
  ro.observe(wrap.value!)
  canvas.value!.addEventListener('wheel', onWheel, { passive: false })
  resize()
})
onBeforeUnmount(() => {
  ro?.disconnect()
  if (raf) cancelAnimationFrame(raf)
})

watch([doc, selectedId, previewMode, editorVars, model, view, touchMode], invalidate, { deep: true })
watch(
  () => [doc.value.widthMm, doc.value.heightMm],
  () => fit(),
)
onFontLoaded(invalidate)
onImageDecoded(invalidate)
onCodesReady(invalidate)
</script>

<template>
  <div ref="wrap" class="canvas-wrap">
    <canvas
      ref="canvas"
      class="label-canvas"
      role="img"
      :aria-label="`Label editor, ${doc.widthMm} by ${doc.heightMm} millimetres, ${doc.elements.length} items`"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @pointerleave="onLeave"
      @dblclick="onDblClick"
      @contextmenu.prevent
    />
  </div>
</template>

<style scoped>
.canvas-wrap {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background:
    radial-gradient(circle at 1px 1px, var(--dots) 1px, transparent 0) 0 0 / 18px 18px,
    var(--canvas-bg);
}
.label-canvas {
  display: block;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
</style>
