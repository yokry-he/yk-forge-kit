<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  modelValue: string;
  options: { id: string; label: string }[];
  label: string;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const index = computed(() => Math.max(0, props.options.findIndex((option) => option.id === props.modelValue)));
const thumbStyle = computed(() => ({
  width: `calc((100% - 6px) / ${props.options.length})`,
  transform: `translateX(${index.value * 100}%)`,
}));
</script>

<template>
  <div class="slide-seg" role="radiogroup" :aria-label="label">
    <span class="slide-thumb" aria-hidden="true" :style="thumbStyle" />
    <button
      v-for="option in options"
      :key="option.id"
      type="button"
      role="radio"
      class="slide-seg-btn"
      :aria-checked="option.id === modelValue"
      :aria-label="option.label"
      @click="emit('update:modelValue', option.id)"
    >
      <span class="slide-seg-icon" aria-hidden="true"><slot name="icon" :id="option.id" /></span>
      <span>{{ option.label }}</span>
    </button>
  </div>
</template>
