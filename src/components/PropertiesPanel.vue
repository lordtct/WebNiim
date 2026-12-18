<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import {
  mdiAlignHorizontalCenter,
  mdiAlignVerticalCenter,
  mdiArrowExpandAll,
  mdiContentCopy,
  mdiDeleteOutline,
  mdiFormatAlignBottom,
  mdiFormatAlignCenter,
  mdiFormatAlignLeft,
  mdiFormatAlignMiddle,
  mdiFormatAlignRight,
  mdiFormatAlignTop,
  mdiFormatBold,
  mdiFormatItalic,
  mdiFormatUnderline,
  mdiInvertColors,
  mdiLockOpenVariantOutline,
  mdiLockOutline,
} from '@mdi/js'
import Icon from './Icon.vue'
import NumField from './NumField.vue'
import { alignSelected, deleteSelected, duplicateSelected, selected, setGeometry } from '../editor/store'
import { pickImage, toggleLock } from '../editor/actions'
import { kindName } from '../model/document'
import { BARCODE_KINDS, DITHER_MODES, MATRIX_KINDS, QR_ECC, SHAPE_KINDS, type HAlign, type VAlign } from '../model/types'
import { BUNDLED_FONTS, SYSTEM_FONTS, queryInstalledFonts } from '../render/fonts'

const el = computed(() => selected.value)
const textBox = ref<HTMLTextAreaElement>()

defineExpose({
  async focusText() {
    await nextTick()
    textBox.value?.focus()
    textBox.value?.select()
  },
})

const installed = ref<string[] | null>(null)
const canListFonts = 'queryLocalFonts' in window
async function loadInstalled() {
  installed.value = (await queryInstalledFonts()) ?? []
}
const fontOptions = computed(() => {
  const e = el.value
  const cur = e?.type === 'text' ? e.fontFamily : ''
  const known = new Set([...BUNDLED_FONTS, ...SYSTEM_FONTS, ...(installed.value ?? [])])
  return { cur, extra: cur && !known.has(cur) ? cur : null }
})

const H_ALIGNS: { v: HAlign; icon: string; label: string }[] = [
  { v: 'Left', icon: mdiFormatAlignLeft, label: 'Align left' },
  { v: 'Center', icon: mdiFormatAlignCenter, label: 'Centre' },
  { v: 'Right', icon: mdiFormatAlignRight, label: 'Align right' },
]
const V_ALIGNS: { v: VAlign; icon: string; label: string }[] = [
  { v: 'Top', icon: mdiFormatAlignTop, label: 'Top' },
  { v: 'Center', icon: mdiFormatAlignMiddle, label: 'Middle' },
  { v: 'Bottom', icon: mdiFormatAlignBottom, label: 'Bottom' },
]

function setW(v: number) {
  const e = el.value
  if (!e) return
  setGeometry(e, e.type === 'matrix' ? { width: v, height: v } : { width: v })
}
function setH(v: number) {
  const e = el.value
  if (!e) return
  setGeometry(e, e.type === 'matrix' ? { width: v, height: v } : { height: v })
}
</script>

<template>
  <section class="panel props">
    <template v-if="el">
      <header class="panel-head">
        <h2>{{ kindName(el) }}</h2>
        <div class="tools">
          <button class="icon-btn" title="Duplicate (Ctrl+D)" aria-label="Duplicate" @click="duplicateSelected">
            <Icon :path="mdiContentCopy" :size="18" />
          </button>
          <button
            class="icon-btn"
            :class="{ on: el.locked }"
            :title="el.locked ? 'Unlock' : 'Lock position'"
            :aria-label="el.locked ? 'Unlock' : 'Lock position'"
            :aria-pressed="el.locked"
            @click="toggleLock"
          >
            <Icon :path="el.locked ? mdiLockOutline : mdiLockOpenVariantOutline" :size="18" />
          </button>
          <button class="icon-btn danger" title="Delete (Del)" aria-label="Delete" @click="deleteSelected">
            <Icon :path="mdiDeleteOutline" :size="18" />
          </button>
        </div>
      </header>

      <!-- TEXT -->
      <template v-if="el.type === 'text'">
        <label class="field">
          <span>Text</span>
          <textarea ref="textBox" v-model="el.text" rows="2" spellcheck="false" class="text-input" />
        </label>
        <label class="field">
          <span>Font</span>
          <select v-model="el.fontFamily">
            <optgroup label="Included (same on every device)">
              <option v-for="f in BUNDLED_FONTS" :key="f" :value="f" :style="{ fontFamily: f }">{{ f }}</option>
            </optgroup>
            <optgroup label="System">
              <option v-for="f in SYSTEM_FONTS" :key="f" :value="f">{{ f }}</option>
            </optgroup>
            <optgroup v-if="installed?.length" label="Installed on this computer">
              <option v-for="f in installed" :key="'i' + f" :value="f">{{ f }}</option>
            </optgroup>
            <option v-if="fontOptions.extra" :value="fontOptions.extra">{{ fontOptions.extra }}</option>
          </select>
        </label>
        <button v-if="canListFonts && installed === null" class="link small" @click="loadInstalled">Show installed fonts…</button>

        <div class="field">
          <span>Style</span>
          <div class="seg">
            <button :class="{ on: el.bold }" :aria-pressed="el.bold" title="Bold" aria-label="Bold" @click="el.bold = !el.bold">
              <Icon :path="mdiFormatBold" :size="18" />
            </button>
            <button :class="{ on: el.italic }" :aria-pressed="el.italic" title="Italic" aria-label="Italic" @click="el.italic = !el.italic">
              <Icon :path="mdiFormatItalic" :size="18" />
            </button>
            <button :class="{ on: el.underline }" :aria-pressed="el.underline" title="Underline" aria-label="Underline" @click="el.underline = !el.underline">
              <Icon :path="mdiFormatUnderline" :size="18" />
            </button>
            <button :class="{ on: el.invert }" :aria-pressed="el.invert" title="White on black" aria-label="White on black" @click="el.invert = !el.invert">
              <Icon :path="mdiInvertColors" :size="18" />
            </button>
          </div>
        </div>

        <div class="grid2">
          <div class="field">
            <span>Horizontal</span>
            <div class="seg">
              <button v-for="a in H_ALIGNS" :key="a.v" :class="{ on: el.hAlign === a.v }" :aria-pressed="el.hAlign === a.v" :title="a.label" :aria-label="a.label" @click="el.hAlign = a.v">
                <Icon :path="a.icon" :size="18" />
              </button>
            </div>
          </div>
          <div class="field">
            <span>Vertical</span>
            <div class="seg">
              <button v-for="a in V_ALIGNS" :key="a.v" :class="{ on: el.vAlign === a.v }" :aria-pressed="el.vAlign === a.v" :title="a.label" :aria-label="a.label" @click="el.vAlign = a.v">
                <Icon :path="a.icon" :size="18" />
              </button>
            </div>
          </div>
        </div>

        <label class="check"><input v-model="el.autoFit" type="checkbox" /> Fit text to the box</label>
        <NumField v-if="!el.autoFit" v-model="el.fontSize" label="Size (pt)" :min="2" :max="400" :step="1" :decimals="1" />
      </template>

      <!-- BARCODE -->
      <template v-else-if="el.type === 'barcode'">
        <label class="field">
          <span>Content</span>
          <input v-model="el.content" spellcheck="false" />
        </label>
        <label class="field">
          <span>Type</span>
          <select v-model="el.format">
            <option v-for="k in BARCODE_KINDS" :key="k.value" :value="k.value">{{ k.label }}</option>
          </select>
        </label>
        <label class="check"><input v-model="el.showText" type="checkbox" /> Show text under the bars</label>
      </template>

      <!-- MATRIX -->
      <template v-else-if="el.type === 'matrix'">
        <label class="field">
          <span>Content</span>
          <textarea v-model="el.content" rows="2" spellcheck="false" />
        </label>
        <div class="grid2">
          <label class="field">
            <span>Type</span>
            <select v-model="el.format">
              <option v-for="k in MATRIX_KINDS" :key="k.value" :value="k.value">{{ k.label }}</option>
            </select>
          </label>
          <label v-if="el.format === 'QrCode'" class="field">
            <span>Error correction</span>
            <select v-model="el.errorCorrection">
              <option v-for="k in QR_ECC" :key="k.value" :value="k.value">{{ k.label }}</option>
            </select>
          </label>
        </div>
      </template>

      <!-- IMAGE -->
      <template v-else-if="el.type === 'image'">
        <div class="row">
          <button class="btn small" @click="pickImage(el)">Replace image…</button>
          <span class="muted small ellipsis">{{ el.sourceName }}</span>
        </div>
        <label class="field">
          <span>Brightness cut-off: {{ Math.round(el.threshold) }}</span>
          <input v-model.number="el.threshold" type="range" min="1" max="254" step="1" />
        </label>
        <label class="field">
          <span>Shading</span>
          <select v-model="el.dither">
            <option v-for="k in DITHER_MODES" :key="k.value" :value="k.value">{{ k.label }}</option>
          </select>
        </label>
        <label class="check"><input v-model="el.invert" type="checkbox" /> Invert (negative)</label>
        <label class="check"><input v-model="el.keepAspect" type="checkbox" /> Keep proportions</label>
      </template>

      <!-- SHAPE -->
      <template v-else-if="el.type === 'shape'">
        <label class="field">
          <span>Shape</span>
          <select v-model="el.shape">
            <option v-for="k in SHAPE_KINDS" :key="k.value" :value="k.value">{{ k.label }}</option>
          </select>
        </label>
        <div class="grid2">
          <NumField v-model="el.stroke" label="Line width (mm)" :min="0.125" :max="20" :step="0.125" />
          <NumField v-if="el.shape === 'Rectangle'" v-model="el.cornerRadius" label="Corner radius (mm)" :min="0" :max="50" :step="0.25" />
        </div>
        <label v-if="el.shape === 'Rectangle' || el.shape === 'Ellipse'" class="check">
          <input v-model="el.filled" type="checkbox" /> Filled
        </label>
      </template>

      <p v-if="el.type === 'text' || el.type === 'barcode' || el.type === 'matrix'" class="muted small vars">
        Placeholders: <code>{date}</code> <code>{time}</code> <code>{counter:000}</code> and batch columns like <code>{Name}</code>.
      </p>

      <h3 class="sub">Position (mm)</h3>
      <div class="grid4">
        <NumField :model-value="el.x" label="X" :step="0.125" :disabled="el.locked" @update:model-value="setGeometry(el, { x: $event })" />
        <NumField :model-value="el.y" label="Y" :step="0.125" :disabled="el.locked" @update:model-value="setGeometry(el, { y: $event })" />
        <NumField :model-value="el.width" label="W" :min="0.25" :step="0.125" :disabled="el.locked" @update:model-value="setW" />
        <NumField :model-value="el.height" label="H" :min="0.25" :step="0.125" :disabled="el.locked" @update:model-value="setH" />
      </div>
      <div class="align-row" role="group" aria-label="Align on label">
        <button class="icon-btn" title="Align left" aria-label="Align left" :disabled="el.locked" @click="alignSelected('left')"><Icon :path="mdiFormatAlignLeft" :size="18" /></button>
        <button class="icon-btn" title="Centre horizontally" aria-label="Centre horizontally" :disabled="el.locked" @click="alignSelected('hcenter')"><Icon :path="mdiAlignHorizontalCenter" :size="18" /></button>
        <button class="icon-btn" title="Align right" aria-label="Align right" :disabled="el.locked" @click="alignSelected('right')"><Icon :path="mdiFormatAlignRight" :size="18" /></button>
        <button class="icon-btn" title="Top of printable area" aria-label="Align top" :disabled="el.locked" @click="alignSelected('top')"><Icon :path="mdiFormatAlignTop" :size="18" /></button>
        <button class="icon-btn" title="Centre vertically" aria-label="Centre vertically" :disabled="el.locked" @click="alignSelected('vcenter')"><Icon :path="mdiAlignVerticalCenter" :size="18" /></button>
        <button class="icon-btn" title="Bottom of printable area" aria-label="Align bottom" :disabled="el.locked" @click="alignSelected('bottom')"><Icon :path="mdiFormatAlignBottom" :size="18" /></button>
        <button class="icon-btn" title="Fill the printable area" aria-label="Fill printable area" :disabled="el.locked" @click="alignSelected('fill')"><Icon :path="mdiArrowExpandAll" :size="18" /></button>
      </div>
    </template>

    <template v-else>
      <header class="panel-head"><h2>Properties</h2></header>
      <p class="muted small">Select something on the label to change it, or add text, a code, an image or a shape from the toolbar.</p>
    </template>
  </section>
</template>

<style scoped>
.tools { display: flex; gap: 2px; }
.text-input { font-size: 17px; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 10px; }
.grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0 6px; }
.grid4 :deep(.field) { margin-top: 6px; }
.check { display: flex; gap: 8px; align-items: center; margin-top: 12px; font-size: 14px; cursor: pointer; }
.sub { font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 18px 0 0; border-top: 1px solid var(--line); padding-top: 14px; }
.align-row { display: flex; justify-content: space-between; margin-top: 10px; }
.vars code { font-size: 11.5px; background: var(--bg); border: 1px solid var(--line); border-radius: 4px; padding: 0 3px; }
.vars { margin-top: 12px; line-height: 1.7; }
.ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }
.row { align-items: center; }
</style>
