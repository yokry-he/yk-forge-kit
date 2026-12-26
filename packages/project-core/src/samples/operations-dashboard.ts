import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  ...spaAppearance('sidebar'),
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"baseUrl\": $M{api.baseUrl},\n  \"mode\": $M{api.mode},\n  \"pageSize\": $M{table.pageSize},\n  \"allowExport\": $M{features.export}\n}\n",
  "src/api/operations.ts": "import config from '../template-config.json'\nexport interface Order { id: string; customer: string; amount: number; status: string }\nexport interface Customer { id: string; name: string; email: string }\nexport interface OperationsData { orders: Order[]; users: Customer[] }\nconst demo: OperationsData = { orders: Array.from({ length: 32 }, (_, i) => ({ id: 'DEMO-' + (1000 + i), customer: ['林晓', '陈宇', '周宁'][i % 3]!, amount: 128 + i * 10, status: i % 2 ? '待处理' : '已完成' })), users: [{ id: '1', name: '林晓', email: 'lin@example.com' }, { id: '2', name: '陈宇', email: 'chen@example.com' }] }\nfunction validData(value: unknown): value is OperationsData {\n  if (!value || typeof value !== 'object' || !('orders' in value) || !('users' in value) || !Array.isArray(value.orders) || !Array.isArray(value.users)) return false\n  return value.orders.every((row: unknown) => !!row && typeof row === 'object' && 'id' in row && typeof row.id === 'string' && 'customer' in row && typeof row.customer === 'string' && 'amount' in row && typeof row.amount === 'number' && Number.isFinite(row.amount) && 'status' in row && typeof row.status === 'string') && value.users.every((row: unknown) => !!row && typeof row === 'object' && 'id' in row && typeof row.id === 'string' && 'name' in row && typeof row.name === 'string' && 'email' in row && typeof row.email === 'string')\n}\n// Replace this capability adapter to match your backend contract. No credentials are embedded.\nexport async function loadOperations(): Promise<OperationsData> {\n  if (config.mode === 'mock') return structuredClone(demo)\n  const url = new URL(config.baseUrl)\n  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('接口地址无效')\n  const response = await fetch(url.href.replace(/\\/$/, '') + '/operations', { signal: AbortSignal.timeout(10000), credentials: 'omit' })\n  if (!response.ok) throw new Error('接口请求失败')\n  const data: unknown = await response.json()\n  if (!validData(data)) throw new Error('接口数据格式无效')\n  return data\n}\n",
  "src/main.ts": "import { createApp } from 'vue'\nimport ElementPlus from 'element-plus'\nimport zhCn from 'element-plus/es/locale/lang/zh-cn'\nimport 'element-plus/dist/index.css'\nimport './style.css'\nimport App from './App.vue'\ncreateApp(App).use(ElementPlus, { locale: zhCn }).mount('#app')\n",
  "forgekit.template.json": "{\n  \"schemaVersion\": 1,\n  \"variables\": {\n    \"app.name\": {\n      \"label\": \"应用名称\",\n      \"default\": \"运营工作台\"\n    },\n    \"api.baseUrl\": {\n      \"label\": \"接口地址\",\n      \"default\": \"https://api.example.com\",\n      \"validation\": {\n        \"format\": \"http-url\"\n      }\n    },\n    \"api.mode\": {\n      \"label\": \"接口模式\",\n      \"default\": \"mock\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"mock\",\n        \"live\"\n      ]\n    },\n    \"table.pageSize\": {\n      \"label\": \"每页条数\",\n      \"default\": 20,\n      \"type\": \"number\",\n      \"validation\": {\n        \"min\": 1,\n        \"max\": 100,\n        \"integer\": true\n      }\n    },\n    \"features.export\": {\n      \"label\": \"允许导出\",\n      \"default\": false,\n      \"type\": \"boolean\"\n    }\n  }\n}",
  'src/App.vue': String.raw`<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowRight, Download, Grid, List, Menu, Refresh, Search, Setting, User } from '@element-plus/icons-vue'
import enLocale from 'element-plus/es/locale/lang/en'
import zhLocale from 'element-plus/es/locale/lang/zh-cn'
import AppearanceButton from './components/AppearanceButton.vue'
import OrderInsights from './components/OrderInsights.vue'
import { useAppearance, useAppearanceRuntime } from './composables/useAppearance'
import { loadOperations, type OperationsData } from './api/operations'
import config from './template-config.json'

useAppearanceRuntime()
const { tr, en, state } = useAppearance()
const demo = config.mode === 'mock'
const name = computed(() => config.name === '运营工作台' ? tr(config.name, 'Operations') : config.name)
const nav = computed(() => [
  { path: '/', title: tr('运营概览', 'Overview'), icon: Grid },
  { path: '/orders', title: tr('订单管理', 'Orders'), icon: List },
  { path: '/users', title: tr('用户管理', 'Users'), icon: User },
  { path: '/settings', title: tr('系统设置', 'Settings'), icon: Setting }
])
const path = ref(location.hash.slice(1))
const current = computed(() => nav.value.find(item => item.path === path.value) ?? nav.value[0]!)
const mobile = ref(false)
const compact = window.matchMedia('(max-width: 600px)')
const narrow = ref(compact.matches)
function resize() { narrow.value = compact.matches }
const rail = computed(() => state.value.layout === 'rail')
const data = ref<OperationsData>({ orders: [], users: [] })
const loading = ref(false), error = ref('')
const pageSize = ref(config.pageSize), page = ref(1)
const query = ref(''), status = ref('')
const statuses = computed(() => [...new Set(data.value.orders.map(row => row.status))])
const statusText = (key: string) => key === '已完成' ? tr(key, 'Completed') : key === '待处理' ? tr(key, 'Pending') : key
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return data.value.orders.filter(row =>
    (!status.value || row.status === status.value) && (row.id + ' ' + row.customer).toLowerCase().includes(q))
})
const overview = computed(() => current.value.path === '/')
const rows = computed(() => overview.value ? data.value.orders.slice(0, 5)
  : filtered.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value))
watch([query, status, pageSize], () => { page.value = 1 })
watch([current, name], () => { document.title = current.value.title + ' · ' + name.value }, { immediate: true })
function navigate() {
  mobile.value = false
  path.value = location.hash.slice(1)
  window.scrollTo(0, 0)
}
function searchOrder(id: string) {
  query.value = id
  status.value = ''
  location.hash = '/orders'
}
async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    data.value = await loadOperations()
    if (!statuses.value.includes(status.value)) status.value = ''
    page.value = 1
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : '接口请求失败'
  } finally {
    loading.value = false
  }
}
const errors = computed(() => new Map([
  ['接口数据格式无效', tr('接口数据格式无效', 'Invalid response format')],
  ['接口地址无效', tr('接口地址无效', 'Invalid API address')]
]))
function exportOrders() {
  if (!config.allowExport) return
  const url = URL.createObjectURL(new Blob([JSON.stringify(filtered.value, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'orders.json'
  link.click()
  URL.revokeObjectURL(url)
}
onMounted(() => {
  compact.addEventListener('change', resize)
  window.addEventListener('hashchange', navigate)
  void load()
})
onBeforeUnmount(() => {
  compact.removeEventListener('change', resize)
  window.removeEventListener('hashchange', navigate)
})
</script>

<template>
  <el-config-provider :locale="en ? enLocale : zhLocale">
    <div class="operations">
      <header class="ops-header">
        <a class="ops-brand" href="#/" :aria-label="name">
          <svg class="ops-mark" viewBox="0 0 36 36" aria-hidden="true" fill="currentColor">
            <path d="M2 27 12 7h8L10 27zM14 27l9-18 4 8-5 10z"/><path d="m25 27 4-8 4 8z"/>
          </svg>
          <span class="brand-title">{{ name }}</span>
        </a>
        <span class="environment"><i class="live-indicator"></i>{{ demo ? tr('演示环境', 'Demo') : tr('实时接口', 'Live') }}</span>
        <AppearanceButton />
        <el-button class="mobile-nav" :icon="Menu" :aria-expanded="mobile" aria-controls="nav-dialog"
          :aria-label="tr('打开导航', 'Open navigation')" @click="mobile = true" />
      </header>

      <nav class="ops-navigation" :aria-label="tr('主导航','Main navigation')">
        <el-button v-if="state.layout !== 'topnav'" class="nav-edge-toggle" circle
          :aria-label="rail ? tr('展开导航','Expand navigation') : tr('折叠导航','Collapse navigation')"
          :aria-expanded="!rail" @click="state.layout = rail ? 'sidebar' : 'rail'">
          <svg class="nav-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </el-button>
        <span class="nav-caption">{{ tr('工作空间', 'Workspace') }}</span>
        <a v-for="item in nav" :key="item.path" class="nav-entry" :href="'#' + item.path"
          :aria-label="item.title" :aria-current="item.path === current.path ? 'page' : undefined"
          :data-hint="rail ? item.title : undefined">
          <el-icon class="nav-icon" :size="19"><component :is="item.icon" /></el-icon><span class="nav-title">{{ item.title }}</span>
        </a>
        <div class="ops-profile">
          <span class="ops-avatar">OP</span>
          <div class="nav-title"><strong>{{ tr('运营团队', 'Operations') }}</strong>
            <div class="ops-note">{{ tr('访客视图', 'Guest view') }}</div>
          </div>
        </div>
      </nav>
      <el-drawer v-model="mobile" :title="name" size="min(20rem,90%)" append-to-body>
        <nav id="nav-dialog">
          <a v-for="item in nav" :key="item.path" class="nav-entry" :href="'#' + item.path"
            :aria-current="item.path === current.path ? 'page' : undefined" @click="mobile = false">
            <el-icon :size="19"><component :is="item.icon" /></el-icon>{{ item.title }}
          </a>
        </nav>
      </el-drawer>

      <main class="ops-main">
        <div class="section-heading">
          <h1 class="ops-title">{{ current.title }}</h1>
          <el-button v-if="current.path !== '/settings'" class="refresh-data" type="primary" :icon="Refresh" :loading="loading" @click="load">{{ tr('刷新数据','Refresh') }}</el-button>
        </div>
        <section v-if="current.path === '/settings'" class="ops-card">
          <h2 class="ops-heading">{{ tr('会话设置','Session settings') }}</h2>
          <label class="ops-pref">{{ tr('每页订单数','Orders per page') }}
            <el-input-number v-model="pageSize" :min="1" :max="100" :precision="0" :value-on-clear="config.pageSize" />
          </label>
          <p>{{ tr('数据导出','Export') }} · {{ config.allowExport ? tr('开启','Enabled') : tr('关闭','Disabled') }}</p>
          <p>{{ tr('接口地址','API URL') }} · {{ config.baseUrl }}</p>
          <p class="ops-note">{{ demo ? tr('当前使用内存演示数据，刷新页面后重置。','Demo data resets on page reload.') :
            tr('接口已接入，样板未提供身份验证。','Live API connected without authentication.') }}</p>
        </section>
        <div v-else-if="loading" role="status" class="ops-card">{{ tr('正在加载…','Loading…') }}</div>
        <div v-else-if="error" role="alert" class="ops-card">
          {{ errors.get(error) ?? tr('接口请求失败','Request failed') }}
          <el-button @click="load">{{ tr('重试','Retry') }}</el-button>
        </div>
        <section v-else-if="current.path === '/users'" class="ops-card">
          <el-table :data="data.users">
            <el-table-column prop="name" :label="tr('姓名','Name')" width="106" />
            <el-table-column prop="email" :label="tr('邮箱','Email')" />
          </el-table>
        </section>
        <template v-else>
          <OrderInsights v-if="overview" :data="data" :status-text="statusText" @search="searchOrder" />
          <section class="ops-card">
            <div v-if="overview" class="section-heading">
              <h2 class="ops-heading">{{ tr('订单速览','Order preview') }}</h2>
              <a class="ops-link" href="#/orders">{{ tr('全部订单','All orders') }} <el-icon><ArrowRight /></el-icon></a>
            </div>
            <div v-else class="filters">
              <el-input v-model="query" clearable :prefix-icon="Search" :aria-label="tr('搜索订单','Search')"
                :placeholder="tr('搜索订单号或客户','Order ID or customer')" />
              <el-select class="orders-select" v-model="status" :aria-label="tr('订单状态','Order status')" :placeholder="tr('全部状态','All statuses')" clearable>
                <el-option v-for="s in statuses" :key="s" :label="statusText(s)" :value="s" />
              </el-select>
              <el-button v-if="config.allowExport" :icon="Download" :disabled="!filtered.length" @click="exportOrders">{{ tr('导出 JSON','Export JSON') }}</el-button>
            </div>
            <el-table class="order-table" :data="rows" :empty-text="tr('暂无匹配订单','No matching orders')">
              <el-table-column prop="id" :label="tr('订单号','Order ID')" min-width="112">
                <template #default="{ row }">{{ row.id }}<div v-if="narrow" class="ops-note">{{ row.customer }}</div></template>
              </el-table-column>
              <el-table-column v-if="!narrow" prop="customer" :label="tr('客户','Buyer')" min-width="60" />
              <el-table-column v-if="!narrow" prop="amount" :label="tr('金额','Amount')" min-width="90">
                <template #default="{ row }"><b class="order-amount">¥{{ row.amount.toFixed(2) }}</b></template>
              </el-table-column>
              <el-table-column prop="status" :label="narrow ? tr('金额与状态','Amount & status') : tr('状态','Status')" min-width="120" align="right">
                <template #default="{ row }">
                  <b v-if="narrow" class="order-amount">¥{{ row.amount.toFixed(2) }}</b>
                  <span class="order-tag" :class="{ complete: row.status === '已完成', pending: row.status === '待处理' }">
                    {{ statusText(row.status) }}
                  </span>
                </template>
              </el-table-column>
            </el-table>
            <div v-if="!overview" class="pager">
              <span class="ops-note">{{ tr('共 ', '') }}{{ filtered.length }}{{ tr(' 条订单',' orders') }}</span>
              <el-pagination v-model:current-page="page" :page-size="pageSize" :total="filtered.length" :pager-count="5" layout="prev, pager, next" />
            </div>
          </section>
        </template>
      </main>
      <el-backtop :right="16" :bottom="20" :aria-label="tr('回到顶部','Back to top')" />
    </div>
  </el-config-provider>
</template>
`,
  'src/components/OrderInsights.vue': String.raw`<script setup lang="ts">
import { computed } from 'vue'
import { Coin, List, Timer, User } from '@element-plus/icons-vue'
import { useAppearance } from '../composables/useAppearance'
import type { OperationsData } from '../api/operations'

const props = defineProps<{ data: OperationsData; statusText: (key: string) => string }>()
defineEmits<{ search: [id: string] }>()
const { tr } = useAppearance()
const metrics = computed(() => {
  const { orders, users } = props.data
  return [
    { title: tr('订单总额','Order value'), value: '¥' + orders.reduce((n, item) => n + item.amount, 0).toLocaleString('en-US', { maximumFractionDigits: 2 }), icon: Coin },
    { title: tr('订单总量','Orders'), value: orders.length, icon: List },
    { title: tr('待处理订单','Pending'), value: orders.filter(row => row.status === '待处理').length, icon: Timer },
    { title: tr('用户总数','Users'), value: users.length, icon: User }
  ]
})
// 接口没有时间戳，按订单金额排名，避免将订单序号误作日期。
const ranking = computed(() => [...props.data.orders].sort((a, b) => b.amount - a.amount).slice(0, 16))
const scale = computed(() => Math.max(1, ...ranking.value.map(row => Math.abs(row.amount))))
const groups = computed(() => {
  const counts = new Map<string, number>()
  for (const { customer } of props.data.orders) counts.set(customer, (counts.get(customer) ?? 0) + 1)
  const rows = [...counts].sort((a, b) => b[1] - a[1])
  if (rows.length > 4) rows.push([tr('其他','Others'), rows.splice(3).reduce((n, entry) => n + entry[1], 0)])
  let offset = 0
  return rows.map(([name, count], index) => {
    const ratio = count / props.data.orders.length * 100
    const result = { name, count, ratio, offset, color: 'var(--series' + index + ')' }
    offset += ratio
    return result
  })
})
function spotlight(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  const el = event.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  el.style.setProperty('--x', (event.clientX - rect.left) / rect.width * 100 + '%')
  el.style.setProperty('--y', (event.clientY - rect.top) / rect.height * 100 + '%')
}
</script>
<template>
  <section class="stats">
    <div v-for="metric in metrics" :key="metric.title" class="ops-card kpi" @pointermove="spotlight">
      <div><div class="kpi-name">{{ metric.title }}</div><strong class="kpi-value">{{ metric.value }}</strong></div>
      <el-icon class="kpi-icon" :size="23"><component :is="metric.icon" /></el-icon>
    </div>
  </section>
  <section v-if="ranking.length" class="insights">
    <div class="ops-card">
      <div class="section-heading">
        <h2 class="ops-heading">{{ tr('订单金额排行','Top orders') }}</h2>
        <span class="ops-note">{{ tr('前 ','Top ') }}{{ ranking.length }}{{ tr(' 笔','') }} · CNY</span>
      </div>
      <div class="plot">
        <div class="axis">
          <span v-for="n in [1,.75,.5,.25,0]" :key="n">{{ +(scale*n).toFixed(1) }}</span>
        </div>
        <div class="bars">
          <el-tooltip v-for="(row,index) in ranking" :key="index" placement="top" effect="light"
            :content="row.id + ' · ' + row.customer + ' · ¥' + row.amount.toFixed(2) + ' · ' + statusText(row.status)">
            <button class="rank" :aria-label="tr('查看订单 ','View order ') + row.id + ', ¥' + row.amount"
              @click="$emit('search', row.id)">
              <span class="bar" :class="{ negative: row.amount < 0 }" :style="{ height: Math.abs(row.amount)/scale*100+'%' }"></span>
              <span class="rank-number">{{ index+1 }}</span>
            </button>
          </el-tooltip>
        </div>
      </div>
    </div>
    <div class="ops-card">
      <h2 class="ops-heading">{{ tr('客户订单占比','Orders by customer') }}</h2>
      <div class="distribution">
        <div class="donut">
          <svg class="donut-ring" viewBox="0 0 100 100" aria-hidden="true">
            <circle v-for="(row,i) in groups" :key="i" cx="50" cy="50" r="43" fill="none" :stroke="row.color"
              stroke-width="12" pathLength="100" :stroke-dasharray="Math.max(0,row.ratio - (groups.length>1 ? .8 : 0)) + ' 100'" :stroke-dashoffset="-row.offset" />
          </svg>
          <strong class="kpi-value">{{ data.orders.length }}</strong><span class="ops-note">{{ tr('订单数','Orders') }}</span>
        </div>
        <div class="legend">
          <div v-for="(row,i) in groups" :key="i" class="legend-item">
            <i class="series-dot" :style="{ background: row.color }"></i><span>{{ row.name }}</span><b>{{ row.ratio.toFixed(1) }}%</b>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
`,
  'src/style.css': String.raw`@import './appearance.css';

html:root {
  --el-color-primary: var(--brand);
  --el-color-primary-light-9: var(--tint);
  --el-bg-color: var(--surface);
  --el-bg-color-overlay: var(--surface);
  --el-bg-color-page: var(--paper);
  --el-text-color-primary: var(--ink);
  --el-text-color-regular: var(--ink);
  --el-text-color-secondary: var(--muted);
  --el-text-color-placeholder: var(--muted);
  --el-border-color: var(--line);
  --el-border-color-light: var(--line);
  --el-border-color-lighter: var(--line);
  --el-fill-color: var(--tint);
  --el-fill-color-light: var(--tint);
  --el-fill-color-blank: var(--panel);
  --el-border-radius-base: var(--radius);
  --el-transition-duration: var(--duration);
  --tint: color-mix(in srgb,var(--yk-primary) 10%,var(--surface));
  --series0: var(--yk-primary);
  --series1: var(--yk-secondary);
  --series2: #f8a641;
  --series3: #e774a4;
  --side: 228px;
  --nav-motion: var(--duration) var(--ease);
  --header: 68px;
  --gap: 1.25rem;
}
html[data-density='compact'] { --gap: .85rem; }
html[data-density='spacious'] { --gap: 1.6rem; }
html[data-layout='rail'] { --side: 72px; }
html[data-layout='topnav'] { --side: 0px; }
.operations {
  padding: var(--header) 0 0 var(--side); font-variant-numeric: tabular-nums; font-size: .93rem;
  transition:padding-left var(--nav-motion);
}
.ops-header,.ops-navigation,.ops-card {
  background:var(--panel); backdrop-filter:var(--frost); border:1px solid var(--line);
}
.ops-header,.ops-brand,.nav-entry,.ops-profile,.section-heading,.environment,.ops-link,.ops-pref,.filters,.pager,.kpi,.distribution,.legend-item {
  display:flex; align-items:center; gap:.75rem;
}
.ops-header {
  position:fixed; inset:0 0 auto; height:var(--header); z-index:5; border-width:0 0 1px;
  padding-right:clamp(1rem,2.4vw,2.25rem);
}
.ops-brand {
  width:var(--side); padding:0 19px; gap:.45rem; font-weight:750; font-size:1.18rem; min-width:0;
  transition:width var(--nav-motion),gap var(--nav-motion);
}
.brand-title,.nav-caption,.nav-title {
  white-space:nowrap; overflow:hidden; max-width:228px; opacity:1;
  transition:max-width var(--nav-motion),opacity var(--nav-motion);
}
.brand-title { text-overflow:ellipsis; }
.ops-mark { width:34px; height:34px; flex:none; color:var(--yk-primary); }
.environment { color:var(--muted); font-size:.82rem; margin-left:auto; margin-right:.5rem; gap:.5rem; white-space:nowrap; }
.live-indicator { background:#10b889; height:8px; width:8px; border-radius:50%; box-shadow:0 0 0 4px #10b8891f; }
.ops-header .mobile-nav { display:none; }
.ops-navigation {
  position:fixed; top:var(--header); bottom:0; left:0; width:var(--side); z-index:6;
  /* 右侧边框占 1px，图标栏保留居中的 44px 点击区。 */
  display:flex; flex-direction:column; gap:.4rem; padding:1.7rem 13px 1.7rem 14px; border-width:0 1px 0 0;
  overflow:visible; transition:width var(--nav-motion);
}
.ops-navigation .nav-edge-toggle {
  position:absolute; right:-14px; top:18px; z-index:20;
  width:28px; height:28px; padding:0; border-radius:999px; border:1px solid var(--line);
  background:var(--surface); color:var(--muted); box-shadow:0 2px 6px #10142714,0 1px 2px #1014270a;
  transition:background-color var(--nav-motion),border-color var(--nav-motion),color var(--nav-motion);
}
.nav-edge-toggle:is(:hover,:focus-visible) {
  border-color:var(--yk-primary); color:var(--brand); background:var(--tint);
}
.nav-edge-toggle:focus-visible { outline:2px solid var(--brand); outline-offset:3px; }
.nav-chevron { transition:transform var(--nav-motion); }
.nav-edge-toggle[aria-expanded='false'] .nav-chevron { transform:rotate(180deg); }
.nav-caption { font-size:.8rem; color:var(--muted); margin:0 1rem .4rem; }
.nav-entry {
  position:relative; border-radius:var(--radius); min-height:44px; padding:.55rem 1rem; color:var(--muted); font-weight:550;
  transition:background var(--duration) var(--ease),color var(--duration) var(--ease),
    padding-inline var(--nav-motion),gap var(--nav-motion);
}
.nav-icon,.ops-avatar { flex:none; }
.nav-entry:hover,.nav-entry[aria-current] { background:var(--tint); color:var(--brand); }
.ops-profile {
  margin-top:auto; padding:1.2rem .55rem 0; border-top:1px solid var(--line);
  transition:padding-inline var(--nav-motion),gap var(--nav-motion);
}
.ops-avatar {
  display:grid; place-items:center; width:36px; height:36px; border-radius:50%;
  font-size:.82rem; font-weight:700; color:var(--brand); background:var(--tint);
}
@media (width > 1000px) and (height > 500px) {
  [data-layout='rail'] :is(.nav-caption,.brand-title,.nav-title) { max-width:0; opacity:0; }
  [data-layout='rail'] :is(.ops-brand,.nav-entry,.ops-profile) { gap:0; }
  [data-layout='rail'] .nav-entry { padding-inline:12.5px; }
  [data-layout='rail'] .ops-profile { padding-inline:4px; }
}
.nav-entry[data-hint]::after {
  inset:50% auto auto calc(100% + 12px); transform:translateY(-50%) translateX(-5px);
  width:max-content; border:1px solid var(--line); border-radius:999px;
  color:color-mix(in srgb,var(--ink) 65%,var(--brand)); background:var(--tint);
  box-shadow:0 4px 14px #1014271a,0 1px 3px #1014270d;
}
.nav-entry[data-hint]:is(:hover,:focus-visible)::after {
  transform:translateY(-50%);
  transition:opacity var(--nav-motion),transform var(--nav-motion);
}
[data-layout='topnav'] .ops-brand { width:210px; }
[data-layout='topnav'] .ops-navigation {
  flex-direction:row; align-items:center; inset:0 auto auto 210px; height:calc(var(--header) - 1px);
  width:auto; border:0; padding:0; background:transparent; backdrop-filter:none;
}
[data-layout='topnav'] :is(.nav-caption,.ops-profile) { display:none; }
.ops-main {
  padding:1.65rem clamp(1rem,2.4vw,2.25rem) 3rem; max-width:var(--yk-content); margin:auto;
  display:grid; grid-template-columns:minmax(0,1fr); gap:var(--gap);
}
.section-heading,.kpi,.pager { justify-content:space-between; }
.ops-title,.ops-heading { margin:0; line-height:1.4; font-weight:700; }
.ops-title { font-size:1.65rem; }
.refresh-data {
  --el-button-bg-color:var(--fill);
  --el-button-border-color:var(--fill);
  --el-button-hover-bg-color:color-mix(in srgb,var(--fill) 90%,black);
  --el-button-hover-border-color:var(--el-button-hover-bg-color);
  min-height:38px;
}
.ops-heading { font-size:1.06rem; }
.ops-card { min-width:0; padding:var(--gap); border-radius:calc(var(--radius) * 1.2); box-shadow:var(--shadow); }
.ops-note { font-size:.8rem; color:var(--muted); }
.ops-link { color:var(--brand); font-size:.85rem; font-weight:600; gap:.2rem; }
.ops-pref,.pager { margin-top:var(--gap); }
.filters { flex-wrap:wrap; }
.filters .el-input { max-width:21rem; flex:1 1 12rem; }
.filters .orders-select { width:10rem; }
/* Element Plus 将订单、角色菜单挂到 body，限定为本样板的选择弹层，升级时复查状态类。 */
.el-select__popper.el-popper {
  --el-bg-color-overlay: var(--panel);
  --el-popper-border-radius: var(--radius);
  backdrop-filter: var(--frost);
}
.el-select__popper .el-select-dropdown__list { padding: 5px; }
.el-select__popper .el-select-dropdown__item {
  border-radius: max(3px, calc(var(--radius) - 4px));
  padding-inline: .7rem 2rem;
}
.el-select__popper .el-select-dropdown__item.is-hovering {
  background: color-mix(in srgb, var(--yk-primary) 7%, transparent);
}
.el-select__popper .el-select-dropdown__item.is-selected {
  background: var(--tint);
  color: var(--brand);
}
.el-select__popper .el-select-dropdown__item.is-selected::after {
  content: '';
  position: absolute;
  right: .85rem;
  top: 50%;
  width: 6px;
  height: 11px;
  border: solid currentColor;
  border-width: 0 2px 2px 0;
  transform: translateY(-65%) rotate(45deg);
}
.ops-card .el-table { margin-top:1rem; --el-table-bg-color:transparent; --el-table-tr-bg-color:transparent; --el-table-header-bg-color:color-mix(in srgb,var(--ink) 4%,transparent); --el-table-header-text-color:var(--muted); }
.order-amount { display:block; }
.order-tag { color:var(--brand); padding:.3rem .6rem; border-radius:calc(var(--radius)*.65); background:var(--tint); font-size:.78rem; }
.complete { background:#0db7881c; color:#057458; }
.pending { background:#ffb12924; color:#985407; }
[data-mode='dark'] .complete { color:#57e8c0; }
[data-mode='dark'] .pending { color:#ffcf83; }
.stats,.insights { display:grid; gap:var(--gap); grid-template-columns:repeat(4,minmax(0,1fr)); }
.insights { grid-template-columns:minmax(0,1.55fr) minmax(340px,1fr); }
.kpi { --tone:var(--series0); transition:transform var(--duration) var(--ease); position:relative; }
.kpi:nth-child(2) { --tone:var(--series1); }
.kpi:nth-child(3) { --tone:var(--series2); }
.kpi:nth-child(4) { --tone:#1db883; }
.kpi:hover { transform:translateY(var(--lift)); }
.kpi:hover::after {
  content:''; position:absolute; inset:0; border-radius:inherit;
  background:radial-gradient(circle at var(--x) var(--y),color-mix(in srgb,var(--tone) 11%,transparent),transparent 74%);
}
.kpi-name { color:var(--muted); font-size:.88rem; }
.kpi-value { display:block; margin-top:.3rem; font-size:1.75rem; line-height:1.25; letter-spacing:-.03em; }
.kpi .kpi-icon { width:44px; height:44px; flex:none; border-radius:var(--radius); background:color-mix(in srgb,var(--tone) 12%,transparent); color:var(--tone); }
.plot { display:flex; height:9rem; margin:1.7rem 0 1.55rem; gap:1rem; font-size:.74rem; color:var(--muted); }
.axis { display:flex; flex-direction:column; justify-content:space-between; line-height:0; text-align:right; }
.bars {
  flex:1; display:flex; justify-content:space-around; border-bottom:1px solid var(--line);
  background:linear-gradient(to bottom,var(--line) 1px,transparent 1px) 0 0/100% 25%;
}
.rank { height:100%; flex:1; max-width:3rem; display:flex; align-items:end; justify-content:center; position:relative; }
.bar {
  width:62%; border-radius:5px 5px 0 0;
  background:linear-gradient(to bottom,var(--series0),color-mix(in srgb,var(--series0) 46%,var(--surface)));
  transition:transform var(--duration) var(--ease); transform-origin:bottom;
}
.rank:hover .bar,.rank:focus-visible .bar { background:var(--series1); transform:translateY(var(--lift)); }
.negative { background:var(--series3); }
.rank-number { position:absolute; top:calc(100% + .35rem); }
.distribution { justify-content:space-around; height:10.55rem; margin-top:1.7rem; }
.donut { display:grid; align-content:center; justify-items:center; width:min(46%,10rem); aspect-ratio:1; position:relative; flex:none; }
.donut-ring { position:absolute; inset:0; width:100%; transform:rotate(-90deg); }
.legend { display:grid; gap:.8rem; }
.legend-item { font-size:.85rem; gap:.5rem; }
.legend-item b { margin-left:auto; }
.series-dot { width:9px; height:9px; flex:none; border-radius:50%; }
@media (max-width:1150px) {
  .stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .insights { grid-template-columns:minmax(0,1fr); }
  .distribution { justify-content:center; gap:9%; }
}
@media (max-width:1000px),(max-height:500px) {
  .operations { padding-left:0; }
  .ops-header .mobile-nav { display:flex; width:42px; height:42px; }
  .ops-navigation,[data-layout='topnav'] .ops-navigation { display:none; }
  .ops-header .ops-brand { width:auto; padding:0 0 0 1rem; }
}
@media (max-width:600px) {
  .operations { --gap:.85rem; }
  .ops-header { gap:.55rem; }
  .environment { display:none; }
  .ops-brand { margin-right:auto; }
  .ops-main { padding-top:1rem; }
  .ops-title { font-size:1.35rem; }
  .kpi-value { font-size:1.36rem; }
  .kpi .kpi-icon { width:32px; height:32px; }
  .kpi { gap:.25rem; }
  .distribution { height:auto; margin-top:1rem; }
  .filters .orders-select { width:100%; }
  .pager { flex-wrap:wrap; }
  .ops-card .order-table { font-size:.84rem; }
  .order-tag { padding:.2rem .45rem; font-size:.76rem; }
}
@media (max-width:380px) {
  .kpi .kpi-icon { display:none; }
  .ops-card { padding:.65rem; }
  .ops-main { padding-inline:.6rem; }
}
`,
  'README.md': '# 运营工作台\n\n运行 `pnpm install`、`pnpm dev`，使用 `pnpm build` 执行类型检查并构建。\n\n应用从 src/App.vue 进入，按 URL 哈希切换概览、订单、用户与会话设置。概览按订单金额降序显示前 16 笔，点击柱子查看匹配订单。桌面端可点击侧栏右边缘的箭头切换到 72px 图标栏，悬停或用键盘聚焦图标即可查看导航名称。布局、外观与语言在本机保存。\n\nsrc/template-config.json 仅供公开配置使用。mock 模式直接展示内存数据。live 模式通过 src/api/operations.ts 读取 GET /operations，预期 orders 与 users 两个数组。没有身份验证。允许导出时，可将筛选后的全部订单导出为 JSON。\n'
};
