<script setup lang="ts">
import {
  mdiBarcode,
  mdiEllipseOutline,
  mdiFormatText,
  mdiImageOutline,
  mdiMinus,
  mdiQrcode,
  mdiRectangleOutline,
  mdiShapeOutline,
} from '@mdi/js'
import Icon from './Icon.vue'
import DropMenu from './DropMenu.vue'
import { addBarcode, addMatrix, addShape, addText, pickImage } from '../editor/actions'
</script>

<template>
  <div class="addbar" role="toolbar" aria-label="Add to label">
    <button @click="addText()"><Icon :path="mdiFormatText" /><span>Text</span></button>
    <button @click="addBarcode"><Icon :path="mdiBarcode" /><span>Barcode</span></button>
    <button @click="addMatrix"><Icon :path="mdiQrcode" /><span>QR</span></button>
    <button @click="pickImage()"><Icon :path="mdiImageOutline" /><span>Image</span></button>
    <DropMenu label="Add shape" align="right" class="shape">
      <template #button><Icon :path="mdiShapeOutline" /><span>Shape</span></template>
      <button role="menuitem" @click="addShape('Rectangle')"><Icon :path="mdiRectangleOutline" :size="18" /> Rectangle</button>
      <button role="menuitem" @click="addShape('Ellipse')"><Icon :path="mdiEllipseOutline" :size="18" /> Ellipse</button>
      <button role="menuitem" @click="addShape('HorizontalLine')"><Icon :path="mdiMinus" :size="18" /> Horizontal line</button>
      <button role="menuitem" @click="addShape('VerticalLine')"><Icon :path="mdiMinus" :size="18" style="transform: rotate(90deg)" /> Vertical line</button>
    </DropMenu>
  </div>
</template>

<style scoped>
.addbar {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  background: var(--card);
  border-top: 1px solid var(--line);
}
.addbar > button,
.shape :deep(> .icon-btn) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 100%;
  border: 0;
  background: none;
  padding: 8px 0 6px;
  border-radius: 0;
  cursor: pointer;
  color: var(--text);
  font-size: 11.5px;
}
.addbar > button:active,
.shape :deep(> .icon-btn:active) { background: var(--hover); }
.shape { display: flex; }
</style>
