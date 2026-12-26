<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { prefersReducedMotion } from '../theme/theme';
import { useTheme } from '../theme/useTheme';

const props = defineProps<{
  label: string;
  value: number;
  hint: string;
  cue: string;
  active?: boolean;
}>();
const emit = defineEmits<{ select: [] }>();
const display = ref(0);
const tiltX = ref(0);
const tiltY = ref(0);
const spotX = ref('50%');
const spotY = ref('40%');
const { theme } = useTheme();

function animate(to: number): void {
  if (prefersReducedMotion() || theme.motion === 'reduced') { display.value = to; return; }
  const from = display.value;
  const start = performance.now();
  const duration = 760;
  const tick = (now: number) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - p) ** 3;
    display.value = Math.round(from + (to - from) * eased);
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function onMove(event: PointerEvent): void {
  const el = event.currentTarget as HTMLElement;
  const rect = el.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  spotX.value = `${x}px`;
  spotY.value = `${y}px`;
  if (theme.motion !== 'spring' || prefersReducedMotion()) { tiltX.value = 0; tiltY.value = 0; return; }
  tiltX.value = ((y / rect.height) - 0.5) * -6;
  tiltY.value = ((x / rect.width) - 0.5) * 8;
}

function onLeave(): void {
  tiltX.value = 0;
  tiltY.value = 0;
}

onMounted(() => animate(props.value));
watch(() => props.value, (value) => animate(value));
</script>

<template>
  <button
    type="button"
    class="metric-item"
    :class="{ 'is-active': active }"
    :style="{ '--tilt-x': `${tiltX}deg`, '--tilt-y': `${tiltY}deg`, '--spot-x': spotX, '--spot-y': spotY }"
    @pointermove="onMove"
    @pointerleave="onLeave"
    @click="emit('select')"
  >
    <span class="metric-top-row"><span class="metric-label"><i class="metric-icon" aria-hidden="true" />{{ label }}</span><span class="metric-cue">{{ cue }}</span></span>
    <span class="metric-value">{{ display.toLocaleString() }}</span>
    <span class="metric-foot">{{ hint }}</span>
  </button>
</template>
