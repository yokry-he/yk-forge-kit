import type { ProjectOptions } from './types.js';
import { renderVueWeb } from './vue-web.js';

/** A selectable integration fixture, deliberately separate from the six product samples. */
export function renderVariableFixture(options: ProjectOptions): Record<string, string> {
  const files = renderVueWeb({ ...options, features: [] });
  files['src/template-config.json'] = '{\n  "title": $M{app.name},\n  "message": $M{app.message},\n  "enabled": $M{display.enabled},\n  "theme": $M{display.theme},\n  "count": $M{display.count}\n}\n';
  files['forgekit.template.json'] = JSON.stringify({ schemaVersion: 1, variables: {
    'app.name': { label: '应用名称', default: '模板变量示例', validation: { maxLength: 80 } },
    'display.enabled': { label: '显示说明', type: 'boolean', required: false, default: true },
    'display.theme': { label: '配色', type: 'enum', options: ['light', 'dark'], default: 'light' },
    'display.count': { label: '示例数量', type: 'number', default: 3, validation: { min: 0, max: 100, integer: true } },
  } }, null, 2);
  files['src/App.vue'] = `<script setup lang="ts">
import config from './template-config.json';
</script>
<template>
  <main :data-theme="config.theme">
    <h1>{{ config.title }}</h1>
    <p>{{ config.message }}</p>
    <p v-if="config.enabled">模板变量示例 · {{ config.count }}</p>
  </main>
</template>
<style scoped>main { max-width: 48rem; margin: 4rem auto; padding: 2rem; } [data-theme="dark"] { background: #172033; color: #f1f5f9; }</style>
`;
  return files;
}
