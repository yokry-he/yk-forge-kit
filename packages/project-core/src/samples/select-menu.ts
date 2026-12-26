/** Nuxt 与 Vue 单页样板共用的选择器，随项目生成，不引入运行时依赖。 */
export const selectMenu = String.raw`<script setup lang="ts" generic="T extends string | boolean">
import { computed, nextTick, ref, useId, watch } from 'vue'

const props = defineProps<{ label: string; options: readonly (readonly [T, string])[] }>()
const model = defineModel<T>({ required: true })
const selected = computed(() => props.options.findIndex(([value]) => value === model.value))
const id = useId()
const trigger = ref<HTMLButtonElement>()
const list = ref<HTMLElement>()
const open = ref(false)
const above = ref(false)
const active = ref(0)

// 模态 dialog 外的节点会失去交互能力。菜单随按钮留在抽屉内，按实际可见区域翻转。
function position() {
  const button = trigger.value
  const menu = list.value
  if (!button || !menu || !open.value) return
  const rect = button.getBoundingClientRect()
  const drawer = button.closest('dialog')
  const top = Math.max(0, drawer?.querySelector('.drawer-head')?.getBoundingClientRect().bottom ?? 0)
  const bottom = Math.min(innerHeight, drawer?.getBoundingClientRect().bottom ?? innerHeight)
  if (rect.bottom <= top || rect.top >= bottom) {
    open.value = false
    return
  }
  const up = rect.top - top - 12
  const down = bottom - rect.bottom - 12
  above.value = down < menu.scrollHeight + 2 && up > down
  menu.style.maxHeight = Math.max(0, above.value ? up : down) + 'px'
}

function outside(event: PointerEvent) {
  if (!trigger.value?.parentElement?.contains(event.target as Node)) open.value = false
}

watch(open, (visible, _, cleanup) => {
  if (!visible) return
  document.addEventListener('pointerdown', outside, true)
  window.addEventListener('scroll', position, true)
  window.addEventListener('resize', position)
  cleanup(() => {
    document.removeEventListener('pointerdown', outside, true)
    window.removeEventListener('scroll', position, true)
    window.removeEventListener('resize', position)
  })
}, { flush: 'post' })

function highlight(index: number) {
  active.value = index
  nextTick(() => {
    const menu = list.value
    if (menu && menu.scrollHeight > menu.clientHeight)
      menu.children[index]?.scrollIntoView({ block: 'nearest' })
  })
}
function toggle() {
  trigger.value?.focus({ preventScroll: true })
  open.value = !open.value
  if (open.value) highlight(Math.max(0, selected.value))
}
function choose(index: number) {
  model.value = props.options[index]![0]
  toggle()
}
function onKey(event: KeyboardEvent) {
  const key = event.key
  if (key === 'Tab') {
    open.value = false
    return
  }
  if (!open.value && key === 'Escape') return
  if (!['Escape', 'Enter', ' ', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return
  // 阻止 Escape 同时触发 dialog 的默认关闭及桌面编辑器的重置。
  event.preventDefault()
  event.stopPropagation()
  if (key === 'Escape') return toggle()
  if (key === 'Enter' || key === ' ') return open.value ? choose(active.value) : toggle()
  if (!open.value) toggle()
  const last = props.options.length - 1
  if (key === 'Home') highlight(0)
  else if (key === 'End') highlight(last)
  else highlight(Math.max(0, Math.min(last, active.value + (key === 'ArrowDown' ? 1 : -1))))
}
</script>

<template>
  <div class="yk-select">
    <button ref="trigger" type="button" class="yk-trigger" role="combobox" :aria-label="label"
      aria-haspopup="listbox" :aria-controls="id" :aria-expanded="open"
      :aria-activedescendant="open ? id + '-' + active : undefined"
      @click="toggle" @keydown="onKey" @blur="open = false">
      {{ options[selected]?.[1] }}
      <svg class="yk-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
    </button>
    <!-- v-show 恢复 display 后才能测到列表高度，避免再次打开时误判下方空间。 -->
    <Transition name="yk-pop" @enter="position">
      <div v-show="open" :id="id" ref="list" role="listbox" :aria-label="label"
        class="yk-list" :class="{ above }" @mousedown.prevent>
        <div v-for="([value, text], index) in options" :id="id + '-' + index" :key="index"
          class="yk-option" role="option" :aria-selected="value === model" :class="{ active: index === active }"
          @pointermove="active = index" @click="choose(index)">
          {{ text }}
          <svg v-if="value === model" class="yk-check" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m3 8 3.2 3.2L13 4.6"/>
          </svg>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.yk-select {
  position: relative;
  font-size: var(--select-size, .88rem);
  --speed: min(220ms, var(--duration));
  --wash: color-mix(in srgb, var(--yk-primary) 12%, transparent);
}
.yk-trigger, .yk-list {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  background: var(--panel);
  backdrop-filter: var(--frost);
}
.yk-trigger, .yk-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .6rem;
}
.yk-trigger {
  width: 100%;
  min-height: 2.25rem;
  padding: var(--select-padding, .6rem .8rem);
  transition: border-color var(--speed) var(--ease), box-shadow var(--speed) var(--ease);
}
.yk-trigger:hover, .yk-trigger[aria-expanded=true] { border-color: var(--brand); }
.yk-trigger:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
.yk-trigger[aria-expanded=true] { box-shadow: 0 0 0 3px var(--wash); }
.yk-chevron, .yk-check {
  width: 1rem; height: 1rem; flex: none; fill: none; stroke: currentColor;
  stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round;
}
.yk-chevron { color: var(--muted); transition: transform var(--speed) var(--ease); }
.yk-trigger[aria-expanded=true] .yk-chevron { transform: rotate(180deg); color: var(--brand); }
.yk-list {
  position: absolute;
  z-index: 12;
  top: calc(100% + 6px);
  left: 0;
  min-width: max(100%, 8rem);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 5px;
  box-shadow: 0 12px 36px -10px #11172b42, 0 2px 6px #11172b0d;
  transform-origin: top center;
  --offset: -4px;
}
.yk-list.above {
  top: auto;
  bottom: calc(100% + 6px);
  transform-origin: bottom center;
  --offset: 4px;
}
.yk-option {
  padding: .5rem .65rem;
  border-radius: max(3px, calc(var(--radius) - 4px));
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}
.yk-option.active { background: color-mix(in srgb, var(--yk-primary) 7%, transparent); }
.yk-option[aria-selected=true] { color: var(--brand); background: var(--wash); font-weight: 600; }
.yk-pop-enter-active, .yk-pop-leave-active {
  transition: opacity var(--speed) var(--ease), transform var(--speed) var(--ease);
}
/* 测量后可能翻转方向，起点校正无需额外过渡。 */
.yk-pop-enter-from { transition: none; }
.yk-pop-leave-active { pointer-events: none; }
.yk-pop-enter-from, .yk-pop-leave-to { opacity: 0; transform: translateY(var(--offset)) scale(.98); }
</style>
`;
