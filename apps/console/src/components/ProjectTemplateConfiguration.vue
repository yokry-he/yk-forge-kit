<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { TemplateConfiguration, TemplateDescriptor } from '@forgekit/contracts';
import type { ProjectFeature, ProjectOptions } from '@forgekit/project-core';
import TemplateVariablesForm from './TemplateVariablesForm.vue';
import { getTemplateConfiguration, updateTemplateConfiguration } from '../api/template-variables';
const props = defineProps<{ slug: string; templateId: string; features: ProjectFeature[]; canManage: boolean }>();
const configuration = ref<TemplateConfiguration>(), descriptor = ref<TemplateDescriptor>(), saving = ref(false), error = ref(''), status = ref('');
const draft = ref<Pick<ProjectOptions, 'templateVariables'> | undefined>();
onMounted(async () => {
  try { const result = await getTemplateConfiguration(props.slug); if (result) { configuration.value = result.configuration; descriptor.value = result.descriptor; } }
  catch (reason) { error.value = reason instanceof Error ? reason.message : '模板配置加载失败。'; }
});
async function save() {
  if (!configuration.value || !draft.value?.templateVariables || saving.value) return;
  saving.value = true; error.value = ''; status.value = '';
  try {
    configuration.value = await updateTemplateConfiguration(props.slug, configuration.value.revision, draft.value.templateVariables);
    status.value = `已保存修订 ${configuration.value.revision}。请在构建页面手动发起重新构建；已排队任务与已有产物保持原配置。`;
  } catch (reason) { error.value = reason instanceof Error ? reason.message : '模板配置保存失败。'; }
  finally { saving.value = false; }
}
</script>
<template>
  <section v-if="descriptor?.groups.length || error" class="panel" aria-label="编辑模板变量">
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="configuration && descriptor">
      <TemplateVariablesForm :template-id="templateId" :features="features" :descriptor="descriptor" :initial-values="configuration.templateVariables" :disabled="!canManage || saving" @change="draft = $event" />
      <p>当前修订：{{ configuration.revision }}。保存后需要手动重新构建。</p>
      <button v-if="canManage" type="button" :disabled="saving || !draft" @click="save">{{ saving ? '正在保存…' : '保存公开配置' }}</button>
      <p v-if="status" role="status">{{ status }}</p>
    </template>
  </section>
</template>
