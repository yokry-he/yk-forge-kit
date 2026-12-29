<script setup lang="ts">
import { ElFormItem, ElInput, ElInputNumber, ElOption, ElSelect } from 'element-plus';
import 'element-plus/theme-chalk/el-select.css';
import 'element-plus/theme-chalk/el-option.css';
import { DeployModeSchema, type DeployMode, type DeployConfig } from '@forgekit/contracts';
import { useI18n } from '../../i18n/useI18n';

defineProps<{ disabled: boolean; immutable: boolean }>();
const mode = defineModel<DeployMode>('mode', { required: true });
const config = defineModel<DeployConfig>('config', { required: true });
const { t } = useI18n();
</script>

<template>
  <ElFormItem :label="t('deploy.mode')">
    <ElSelect v-model="mode" :aria-label="t('deploy.mode')" :disabled="disabled || immutable">
      <ElOption v-for="value in DeployModeSchema.options" :key="value" :value="value" :label="t('deploy.mode.' + value)" />
    </ElSelect>
  </ElFormItem>
  <template v-if="mode !== 'static'">
    <p class="deploy-note">{{ t('deploy.hint.trust') }}</p>
    <p v-if="mode === 'compose'" class="deploy-note">{{ t('deploy.hint.compose') }}</p>
    <ElFormItem v-if="mode === 'container'" :label="t('deploy.imageRef')">
      <ElInput v-model.trim="config.imageRef" :aria-label="t('deploy.imageRef')" :disabled="disabled" placeholder="registry.example.com/team/app:1.0" />
      <span class="deploy-note">{{ t('deploy.buildImage') }}</span>
    </ElFormItem>
    <div v-else class="mode-grid">
      <ElFormItem :label="t('deploy.composeFile')">
        <ElInput v-model.trim="config.composeFile" :aria-label="t('deploy.composeFile')" :disabled="disabled" />
      </ElFormItem>
      <ElFormItem :label="t('deploy.service')">
        <ElInput v-model.trim="config.service" :aria-label="t('deploy.service')" :disabled="disabled" />
      </ElFormItem>
    </div>
    <div class="mode-grid">
      <ElFormItem :label="t('deploy.containerPort')">
        <ElInputNumber v-model="config.containerPort" :aria-label="t('deploy.containerPort')" :min="1" :max="65535" :precision="0" :disabled="disabled" />
      </ElFormItem>
      <ElFormItem :label="t('deploy.healthPath')">
        <ElInput v-model.trim="config.healthPath" :aria-label="t('deploy.healthPath')" :disabled="disabled" />
      </ElFormItem>
      <ElFormItem :label="t('deploy.healthTimeout')">
        <ElInputNumber v-model="config.healthTimeout" :aria-label="t('deploy.healthTimeout')" :min="1" :max="10" :precision="0" :disabled="disabled" />
      </ElFormItem>
      <ElFormItem :label="t('deploy.healthRetries')">
        <ElInputNumber v-model="config.healthRetries" :aria-label="t('deploy.healthRetries')" :min="1" :max="20" :precision="0" :disabled="disabled" />
      </ElFormItem>
    </div>
    <p class="deploy-note">{{ t(mode === 'compose' ? 'deploy.split' : 'deploy.hint.containerSplit') }}</p>
    <div class="mode-grid">
      <ElFormItem :label="t('deploy.staticDir')">
        <ElInput v-model.trim="config.staticDir" :aria-label="t('deploy.staticDir')" :disabled="disabled || (mode === 'compose' && !!config.frontendService)" placeholder="dist" />
      </ElFormItem>
      <ElFormItem v-if="mode === 'compose'" :label="t('deploy.frontendService')">
        <ElInput v-model.trim="config.frontendService" :aria-label="t('deploy.frontendService')" :disabled="disabled || !!config.staticDir" placeholder="web" />
      </ElFormItem>
      <ElFormItem v-if="mode === 'compose' && config.frontendService" :label="t('deploy.frontendPort')">
        <ElInputNumber v-model="config.frontendPort" :aria-label="t('deploy.frontendPort')" :min="1" :max="65535" :precision="0" :disabled="disabled" />
      </ElFormItem>
      <ElFormItem :label="t('deploy.proxyPrefix')">
        <ElInput v-model.trim="config.proxyPrefix" :aria-label="t('deploy.proxyPrefix')" :disabled="disabled" />
      </ElFormItem>
    </div>
  </template>
</template>

<style scoped>
.mode-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); column-gap: var(--gap); }
</style>
