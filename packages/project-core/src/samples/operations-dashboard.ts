import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  ...spaAppearance('sidebar'),
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"baseUrl\": $M{api.baseUrl},\n  \"mode\": $M{api.mode},\n  \"pageSize\": $M{table.pageSize},\n  \"allowExport\": $M{features.export}\n}\n",
  "forgekit.template.json": "{\n  \"schemaVersion\": 1,\n  \"variables\": {\n    \"app.name\": {\n      \"label\": \"应用名称\",\n      \"default\": \"运营工作台\"\n    },\n    \"api.baseUrl\": {\n      \"label\": \"接口地址\",\n      \"default\": \"https://api.example.com\",\n      \"validation\": {\n        \"format\": \"http-url\"\n      }\n    },\n    \"api.mode\": {\n      \"label\": \"接口模式\",\n      \"default\": \"mock\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"mock\",\n        \"live\"\n      ]\n    },\n    \"table.pageSize\": {\n      \"label\": \"每页条数\",\n      \"default\": 20,\n      \"type\": \"number\",\n      \"validation\": {\n        \"min\": 1,\n        \"max\": 100,\n        \"integer\": true\n      }\n    },\n    \"features.export\": {\n      \"label\": \"允许导出\",\n      \"default\": false,\n      \"type\": \"boolean\"\n    }\n  }\n}",
  'src/api/operations.ts': String.raw`import config from '../template-config.json'

export interface Order {
  id: string
  customer: string
  amount: number
  status: string
  channel?: string
  createdAt?: string
}
export interface Customer { id: string; name: string; email: string }
export interface OperationsData { orders: Order[]; users: Customer[] }

export const channels = ['web', 'app', 'store', 'partner']
const names = ['林晓', '陈宇', '周宁', '沈晴', '叶舟', '苏禾', '李晨', '徐望']
const demo: OperationsData = {
  orders: Array.from({ length: 180 }, (_, i) => ({
    id: 'DEMO-' + (1180 - i),
    customer: names[(i * 5 + Math.floor(i / 4)) % names.length]!,
    amount: 89 + i * 257 % 1800 + (i % 3) * .5,
    status: ['pending', 'paid', 'shipped', 'completed', 'paid', 'completed', 'refunded', 'completed', 'shipped'][i % 9]!,
    channel: channels[i % 10 < 4 ? 0 : i % 10 < 7 ? 1 : i % 10 < 9 ? 2 : 3]!,
    createdAt: new Date(Date.now() - (i * 4 + Math.sin(i / 4) * 10) * 3600000).toISOString()
  })),
  users: names.map((name, i) => ({ id: String(i), name, email: 'buyer' + i + '@example.com' }))
}

function validData(value: unknown): value is OperationsData {
  if (!value || typeof value !== 'object' || !('orders' in value) || !('users' in value)
    || !Array.isArray(value.orders) || !Array.isArray(value.users)) return false
  const ids = new Set<string>()
  return value.orders.every((row: Order) => {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || ids.has(row.id)) return false
    ids.add(row.id)
    return typeof row.customer === 'string' && Number.isFinite(row.amount) && typeof row.status === 'string'
      && (row.channel === undefined || typeof row.channel === 'string')
      && (row.createdAt === undefined || (typeof row.createdAt === 'string' && Number.isFinite(Date.parse(row.createdAt))))
  }) && value.users.every((row: Customer) => row && typeof row.id === 'string'
    && typeof row.name === 'string' && typeof row.email === 'string')
}

// 保持原有只读接口。生产写入与鉴权应由业务后端实现。
export async function loadOperations(): Promise<OperationsData> {
  if (config.mode === 'mock') return structuredClone(demo)
  const url = new URL(config.baseUrl)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('接口地址无效')
  const response = await fetch(url.href.replace(/\/$/, '') + '/operations', { signal: AbortSignal.timeout(10000), credentials: 'omit' })
  if (!response.ok) throw new Error('接口请求失败')
  const data: unknown = await response.json()
  if (!validData(data)) throw new Error('接口数据格式无效')
  return data
}
`,
  'src/domain.ts': String.raw`import type { Order } from './api/operations'
import config from './template-config.json'
import { Grid, List, User, Key, Menu, Document, Setting, Bell, DataAnalysis, Edit, Shop, Tickets } from '@element-plus/icons-vue'

export const icons = { Grid, List, User, Key, Menu, Document, Setting, Bell, DataAnalysis, Edit, Shop, Tickets }
export const builtin = {
  DashboardView: 'dashboard:view', OrdersView: 'orders:view', UsersView: 'users:view',
  RolesView: 'roles:view', MenusView: 'menus:view', AuditView: 'audit:view', SettingsView: 'settings:view'
}
export const templates = ['ConfigurableKpiPage','ConfigurableTablePage','ConfigurableFormPage','ConfigurableNoticePage'] as const
export type View = keyof typeof builtin | typeof templates[number]
export interface Label { zh: string; en: string }
export interface MenuEntry extends Label {
  id: string
  path: string
  component: View
  icon: keyof typeof icons
  sort: number
  visible: boolean
  keepAlive: boolean
  permission: string
}
export interface Role extends Label { id: string; permissions: string[] }
export interface Account { id: string; name: string; email: string; role: string; active: boolean }
export interface Audit {
  actor: string; role: string; time: string; category: string; action: Label; target: string
}
export interface Ticket { id: string; title: string; owner: string; done: boolean; readers?: string[] }
export interface Sale extends Order {
  channel: string
  history: { time?: string; status: string; actor?: string }[]
}
export function normalize(order: Order): Sale {
  const statuses = new Map([['待处理','pending'],['已支付','paid'],['已发货','shipped'],['已完成','completed'],['已退款','refunded']])
  const status = statuses.get(order.status) ?? order.status
  return { ...order, status, channel: order.channel || 'unknown', history: [{ time: order.createdAt, status }] }
}
export const workflow = [
  { from: ['pending'], to: 'paid', code: 'orders:approve', zh: '确认收款', en: 'Approve' },
  { from: ['paid'], to: 'shipped', code: 'orders:ship', zh: '发货', en: 'Ship' },
  { from: ['shipped'], to: 'completed', code: 'orders:ship', zh: '完成', en: 'Complete' },
  { from: ['paid','shipped'], to: 'refunded', code: 'orders:refund', zh: '退款', en: 'Refund' }
]
export const codes = [...Object.values(builtin), 'orders:create','orders:approve','orders:ship','orders:refund',
  'orders:export','users:manage','roles:manage','menus:manage','settings:manage']
export function basePermission(key: View) {
  return Object.hasOwn(builtin, key) ? builtin[key as keyof typeof builtin] : ''
}
export function validMenu(item: MenuEntry, menus: MenuEntry[]) {
  return !!item.zh.trim() && !!item.en.trim() && Object.hasOwn(icons, item.icon)
    && (basePermission(item.component) || templates.some(key => key === item.component))
    && /^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(item.path)
    && !['/login','/403','/404'].includes(item.path)
    && !menus.some(m => m.id !== item.id && m.path === item.path)
    && /^[a-z][a-z0-9_.-]*(?::[a-z][a-z0-9_.-]*)+$/.test(item.permission)
    && Number.isSafeInteger(item.sort) && item.sort >= 0
}
export const validEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,9)
export const now = () => new Date().toISOString()
export const demoRoles = ['super_admin','ops_manager','finance_auditor','support_agent']

export function defaults() {
  const roles: Role[] = [
    { id:'super_admin', zh:'超级管理员', en:'Super Admin', permissions:[...codes] },
    { id:'ops_manager', zh:'运营经理', en:'Ops Manager', permissions:codes.filter(c => !c.endsWith(':manage')) },
    { id:'finance_auditor', zh:'财务审计', en:'Finance Auditor', permissions:['dashboard:view','orders:view','orders:refund','orders:export','audit:view'] },
    { id:'support_agent', zh:'客服专员', en:'Support Agent', permissions:['dashboard:view','orders:view','orders:create','users:view'] }
  ]
  const users: Account[] = roles.map(({ id }, i) => ({
    id: String(i), role: id, name: ['Alex Chen','Mia Lin','Leo Wu','June Xu'][i]!,
    email: ['admin','ops','finance','support'][i] + '@example.com', active: true
  }))
  const entries: [keyof typeof builtin, string, string, string, keyof typeof icons][] = [
    ['DashboardView','运营概览','Overview','/dashboard','Grid'],
    ['OrdersView','订单管理','Orders','/orders','List'],
    ['UsersView','用户管理','Users','/system/users','User'],
    ['RolesView','角色权限','Roles','/system/roles','Key'],
    ['MenusView','菜单与页面','Menus & pages','/system/menus','Menu'],
    ['AuditView','审计日志','Audit logs','/system/audit','Document'],
    ['SettingsView','系统设置','Settings','/system/settings','Setting']
  ]
  const menus: MenuEntry[] = entries.map(([component,zh,en,path,icon], i) => ({
    id: component, component, path, zh, en, icon, permission: builtin[component],
    sort: (i+1)*10, visible: true, keepAlive: component === 'OrdersView'
  }))
  return {
    roles, users, menus, accountId: '0', logs: [] as Audit[], orders: [] as Sale[],
    pages: {} as Record<string, Ticket[]>,
    settings: { name: config.name, pageSize: config.pageSize, idle: 0, notifications: true }
  }
}
export type Workspace = ReturnType<typeof defaults>
`,
  'src/stores/admin.ts': String.raw`import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { loadOperations, type Customer } from '../api/operations'
import config from '../template-config.json'
import {
  basePermission, defaults, normalize, now, uid, validEmail, validMenu, workflow,
  type Account, type MenuEntry, type Role, type Sale, type Ticket, type View, type Workspace
} from '../domain'

const storageKey = 'ops:v3:' + location.pathname + ':' + config.name + ':' + config.mode
export const mock = config.mode === 'mock'

export const useAdmin = defineStore('admin', () => {
  const storageError = ref(false)
  function restore(): Workspace {
    try {
      const raw = localStorage.getItem(storageKey)
      if (!raw) return defaults()
      const saved: Workspace = JSON.parse(raw)
      if (!saved.menus.every(m => validMenu(m, saved.menus))
        || !saved.roles.every(r => Array.isArray(r.permissions)) || !saved.roles.some(r => r.id === 'super_admin')
        || !saved.users.some(u => u.id === '0' && u.active && u.role === 'super_admin')
        || !Array.isArray(saved.logs) || !Array.isArray(saved.orders) || !saved.pages || !saved.settings)
        throw new Error('无效的工作区快照')
      return saved
    } catch {
      storageError.value = true
      return defaults()
    }
  }
  const db = ref(restore())
  const session = ref(0)
  const customers = ref<Customer[]>([])
  const busy = ref(false)
  const error = ref('')
  const user = computed(() => db.value.users.find(u => u.id === db.value.accountId && u.active))
  const role = computed(() => db.value.roles.find(r => r.id === user.value?.role))
  const authenticated = computed(() => !!user.value && !!role.value)
  const can = (code: string) => !!role.value && (role.value.id === 'super_admin' || role.value.permissions.includes(code))
  const permitted = computed(() => [...db.value.menus].sort((a,b) => a.sort - b.sort)
    .filter(m => can(m.permission) && (!basePermission(m.component) || can(basePermission(m.component)))))
  const page = (key: View) => permitted.value.find(m => m.component === key)
  const home = computed(() => page('DashboardView')?.path ?? permitted.value[0]?.path ?? '/403')
  watch(db, value => {
    try {
      // 接口返回的订单和客户不写入本机存储。
      localStorage.setItem(storageKey, JSON.stringify(mock ? value : { ...value, orders: [] }))
    } catch { storageError.value = true }
  }, { deep:true })

  function log(category: string, zh: string, en: string, target = '') {
    db.value.logs.unshift({ category, action:{ zh,en }, target, time:now(),
      actor:user.value?.name ?? '—', role:role.value?.id ?? '—' })
    db.value.logs.splice(500)
  }
  let request = 0
  async function load() {
    if (!authenticated.value) return
    const current = ++request
    error.value = ''
    busy.value = true
    try {
      const data = await loadOperations()
      if (current !== request) return
      customers.value = data.users
      if (!mock || !db.value.orders.length) db.value.orders = data.orders.map(normalize)
    } catch (reason) {
      if (current === request) error.value = reason instanceof Error ? reason.message : '接口请求失败'
    } finally {
      if (current === request) busy.value = false
    }
  }
  function signIn(id: string) {
    const next = db.value.users.find(u => u.id === id && u.active)
    if (!next) return false
    if (user.value) log('auth','切换身份','Switch identity',next.name + ' · ' + next.role)
    else {
      db.value.accountId = id
      log('auth','登录','Sign in',next.email)
    }
    db.value.accountId = id
    session.value++
    return true
  }
  function signOut(expired = false) {
    log('auth',expired ? '会话超时' : '退出登录',expired ? 'Session expired' : 'Sign out')
    db.value.accountId = ''
    session.value++
    request++
    busy.value = false
    customers.value = []
    if (!mock) db.value.orders = []
  }
  function login(email: string, password: string) {
    const match = db.value.users.find(u => u.email.toLowerCase() === email.toLowerCase() && u.active)
    // 本地演示只检查格式，不接收或保存真实凭据。
    if (validEmail(email) && password.trim().length >= 6 && match) return signIn(match.id)
    log('auth','登录失败','Sign-in failed')
    return false
  }
  function saveUser(input: Account) {
    const target = db.value.users.find(u => u.id === input.id)
    if (!can('users:manage') || !input.name.trim() || !validEmail(input.email)
      || db.value.users.some(u => u.id !== input.id && u.email.toLowerCase() === input.email.toLowerCase())
      || !db.value.roles.some(r => r.id === input.role)
      || (target?.id === '0' && (!input.active || input.role !== 'super_admin'))
      || (role.value?.id !== 'super_admin' && [target?.role,input.role].includes('super_admin'))) return false
    const verb = !target ? ['创建用户','Create user'] : target.active !== input.active
      ? input.active ? ['启用账户','Enable account'] : ['停用账户','Disable account'] : ['编辑用户','Edit user']
    log('users',verb[0]!,verb[1]!,input.email + ' · ' + input.role)
    if (target) Object.assign(target,input)
    else db.value.users.push({ ...input,id:uid() })
    if (target && target.id === db.value.accountId && !target.active) signOut()
    return true
  }
  function saveRole(input: Role, creating: boolean) {
    const target = db.value.roles.find(r => r.id === input.id)
    if (!can('roles:manage') || input.id === 'super_admin' || !!target === creating
      || !/^[a-z][a-z0-9_-]*$/.test(input.id) || !input.zh.trim() || !input.en.trim()) return false
    log('roles',creating ? '创建角色' : '修改权限',creating ? 'Create role' : 'Edit permissions',
      input.id + ' · ' + input.permissions.join(', '))
    const copy = { ...input,permissions:[...input.permissions] }
    if (target) Object.assign(target,copy)
    else db.value.roles.push(copy)
    return true
  }
  function deleteRole(id: string) {
    if (!can('roles:manage') || id === 'super_admin' || db.value.users.some(u => u.role === id)) return
    db.value.roles = db.value.roles.filter(r => r.id !== id)
    log('roles','删除角色','Delete role',id)
  }
  function saveMenu(input: MenuEntry) {
    if (!can('menus:manage') || !validMenu(input,db.value.menus)
      || (input.id === 'MenusView' && input.component !== 'MenusView')) return false
    const entry = db.value.menus.find(m => m.id === input.id)
    if (entry) Object.assign(entry,input)
    else db.value.menus.push({ ...input,id:uid() })
    log('menus',entry ? '更新菜单' : '创建菜单',entry ? 'Update menu' : 'Create menu',
      [input.path,input.component,input.permission,input.sort,input.visible,input.keepAlive].join(' · '))
    return true
  }
  function moveMenu(id: string, delta: number) {
    const list = [...db.value.menus].sort((a,b) => a.sort-b.sort)
    const i = list.findIndex(m => m.id === id)
    if (!can('menus:manage') || i < 0 || !list[i+delta]) return
    const entry = list.splice(i,1)[0]!
    list.splice(i+delta,0,entry)
    list.forEach((m,index) => { m.sort = (index+1)*10 })
    log('menus','调整顺序','Reorder',entry.path + ' → ' + (i+delta+1))
  }
  function deleteMenu(entry: MenuEntry) {
    if (entry.id === 'MenusView' || !can('menus:manage')) return
    db.value.menus = db.value.menus.filter(m => m.id !== entry.id)
    delete db.value.pages[entry.id]
    log('menus','删除页面','Delete page',entry.path)
  }
  function addOrder(customer: string, amount: number, channel: string) {
    if (!mock || !can('orders:create') || !customer.trim() || !channel || !Number.isFinite(amount) || amount < .01) return false
    const id = 'ORD-' + uid().toUpperCase()
    const sale = normalize({ id,customer,amount,channel,status:'pending',createdAt:now() })
    sale.history[0]!.actor = user.value?.name
    db.value.orders.unshift(sale)
    log('orders','创建订单','Create order',id + ' · ¥' + amount)
    return true
  }
  function transition(rows: Sale[], to: string) {
    const step = workflow.find(s => s.to === to)
    if (!mock || !step || !can(step.code) || !rows.length ||
      !rows.every(o => db.value.orders.includes(o) && step.from.includes(o.status))) return false
    for (const row of rows) {
      row.status = to
      row.history.push({ status:to, actor:user.value?.name, time:now() })
      log('orders',step.zh,step.en,row.id)
    }
    return true
  }
  function saveTicket(id: string, ticket: Ticket) {
    const entry = permitted.value.find(m => m.id === id)
    if (!entry || !ticket.title.trim()) return
    const rows = db.value.pages[id] ??= []
    const old = rows.find(t => t.id === ticket.id)
    if (entry.component === 'ConfigurableNoticePage') {
      if (!can('menus:manage') || old) return
      rows.unshift({ ...ticket,id:uid(),readers:[] })
      log('pages','发布公告','Post notice',entry.path)
      return
    }
    if (old) Object.assign(old,ticket)
    else rows.unshift({ ...ticket,id:uid() })
    log('pages','保存记录','Save record',entry.path + ' · ' + ticket.title)
  }
  function acknowledge(id: string, ticketId: string) {
    const entry = permitted.value.find(m => m.id === id && m.component === 'ConfigurableNoticePage')
    const ticket = db.value.pages[id]?.find(t => t.id === ticketId)
    if (!entry || !ticket || !user.value) return
    const readers = ticket.readers ??= []
    if (readers.includes(user.value.id)) return
    readers.push(user.value.id)
    log('pages','确认已读','Acknowledge notice',entry.path + ' · ' + ticketId)
  }
  function saveSettings(input: Workspace['settings']) {
    if (!can('settings:manage') || !input.name.trim() || !Number.isInteger(input.pageSize)
      || input.pageSize < 1 || input.pageSize > 100 || !Number.isInteger(input.idle) || input.idle < 0) return false
    db.value.settings = { ...input }
    log('settings','更新工作区','Update workspace',input.name + ' · ' + input.pageSize + ' · ' + input.idle + ' min · ' + input.notifications)
    return true
  }
  function resetDemoData() {
    if (role.value?.id !== 'super_admin') return
    const actor = user.value?.name
    db.value = defaults()
    session.value++
    storageError.value = false
    log('settings','重置演示数据','Reset demo data',actor)
    void load()
  }
  if (authenticated.value && !db.value.logs.length) log('auth','工作区已就绪','Workspace ready')
  return { db, session, user, role, authenticated, can, permitted, page, home, log, storageError, busy, error, customers,
    load, signIn, login, signOut, saveUser, saveRole, deleteRole, saveMenu, moveMenu, deleteMenu, addOrder,
    transition, saveSettings, resetDemoData, saveTicket, acknowledge }
})
`,
  'src/composables/usePermission.ts': String.raw`import { watchEffect, type ObjectDirective } from 'vue'
import { useAdmin } from '../stores/admin'

export function usePermission() {
  const { can } = useAdmin()
  return { can, canAny: (codes: readonly string[]) => codes.some(can) }
}

// 权限变化可能不触发宿主组件渲染，单独监听并在元素卸载时释放。
const listeners = new WeakMap<HTMLElement, () => void>()
function bind(el: HTMLElement, code: string) {
  listeners.get(el)?.()
  const { can } = usePermission()
  listeners.set(el, watchEffect(() => el.toggleAttribute('hidden', !can(code))))
}
export const permission: ObjectDirective<HTMLElement,string> = {
  mounted: (el,b) => bind(el,b.value),
  updated(el,b) { if (b.oldValue !== b.value) bind(el,b.value) },
  unmounted(el) { listeners.get(el)?.(); listeners.delete(el) }
}
`,
  'src/composables/useLabels.ts': String.raw`import { computed } from 'vue'
import { ElMessage } from 'element-plus'
import { useAdmin } from '../stores/admin'
import type { Label } from '../domain'
import { useAppearance } from './useAppearance'

export function useLabels() {
  const admin = useAdmin()
  const { tr,en,state } = useAppearance()
  const title = (item?: Label) => item ? tr(item.zh,item.en) : '—'
  const workspace = computed(() => admin.db.settings.name === '运营工作台' ? tr('运营工作台','Operations') : admin.db.settings.name)
  const roleName = (id?: string) => title(admin.db.roles.find(r => r.id === id))
  const date = (time?: string) => time ? new Date(time).toLocaleString(en.value ? 'en-US' : 'zh-CN',{ dateStyle:'short',timeStyle:'medium' }) : '—'
  const money = (value: number) => '¥' + value.toLocaleString(en.value ? 'en-US' : 'zh-CN',{ maximumFractionDigits:2 })
  const labels = computed<Record<string,string>>(() => ({
    pending:tr('待处理','Pending'), paid:tr('已支付','Paid'), shipped:tr('已发货','Shipped'),
    completed:tr('已完成','Completed'), refunded:tr('已退款','Refunded'),
    web:tr('官网','Web'), app:tr('移动端','App'), store:tr('门店','Retail'), partner:tr('合作伙伴','Partner'),
    unknown:tr('未标注','Unknown'), auth:tr('身份','Identity'), settings:tr('设置','Settings'),
    orders:tr('订单','Orders'), users:tr('用户','Users'), roles:tr('角色','Roles'), menus:tr('菜单','Menus'),
    pages:tr('页面','Pages'), audit:tr('审计','Audit'), dashboard:tr('概览','Overview'),
    '接口数据格式无效':tr('接口数据格式无效','Invalid response'), '接口地址无效':tr('接口地址无效','Invalid API URL')
  }))
  function label(key: string) { return Object.hasOwn(labels.value,key) ? labels.value[key]! : key }
  function options(keys: string[], all: string): [string,string][] {
    return [['',all], ...[...new Set(keys)].map((k): [string,string] => [k,label(k)])]
  }
  function notify(success = true) {
    if (!success) ElMessage.error(tr('操作失败，请检查输入、权限或当前状态','Check the input, permissions or status'))
    else if (admin.db.settings.notifications) ElMessage.success(tr('操作成功','Done'))
    return success
  }
  return { tr,en,state,workspace,title,label,options,money,date,roleName,notify }
}
`,
  'src/main.ts': String.raw`import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import './style.css'
import App from './App.vue'
import { permission } from './composables/usePermission'
import { createAdminRouter } from './router'

const app = createApp(App)
app.use(createPinia())
app.use(ElementPlus)
app.directive('permission', permission)
app.use(createAdminRouter())
app.mount('#app')
`,
  'src/router/index.ts': String.raw`import { watch } from 'vue'
import { createRouter, createWebHashHistory, START_LOCATION } from 'vue-router'
import { useAdmin } from '../stores/admin'
import type { View } from '../domain'
import AdminLayout from '../layouts/AdminLayout.vue'
import ErrorPage from '../views/NotFoundView.vue'

const views = {
  DashboardView: () => import('../views/DashboardView.vue'),
  OrdersView: () => import('../views/OrdersView.vue'),
  UsersView: () => import('../views/UsersView.vue'),
  RolesView: () => import('../views/RolesView.vue'),
  MenusView: () => import('../views/MenusView.vue'),
  AuditView: () => import('../views/AuditView.vue'),
  SettingsView: () => import('../views/SettingsView.vue'),
  ConfigurableKpiPage: () => import('../views/ConfigurableKpiPage.vue'),
  ConfigurableTablePage: () => import('../views/ConfigurableTablePage.vue'),
  ConfigurableFormPage: () => import('../views/ConfigurableFormPage.vue'),
  ConfigurableNoticePage: () => import('../views/ConfigurableNoticePage.vue')
} satisfies Record<View, () => Promise<unknown>>

export function createAdminRouter() {
  const admin = useAdmin()
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [
      { path:'/login', component:() => import('../views/LoginView.vue') },
      { path:'/403', component:ErrorPage },
      { path:'/404', component:ErrorPage },
      { path:'/', name:'AdminLayout', component:AdminLayout },
      { path:'/:pathMatch(.*)*', name:'missing', component:ErrorPage }
    ],
    scrollBehavior: () => ({ top:0 })
  })
  const removers: (() => void)[] = []
  function syncDynamicRoutes() {
    removers.splice(0).forEach(remove => remove())
    for (const item of admin.permitted) {
      removers.push(router.addRoute('AdminLayout', {
        path:item.path, name:'page:' + item.id, component:views[item.component],
        props:{ pageId:item.id }, meta:{ id:item.id, permission:item.permission }
      }))
    }
  }
  router.beforeEach(to => {
    if (!admin.authenticated) return to.path === '/login' || '/login'
    if (to.path === '/' || to.path === '/login') return admin.home
    if (to.path === '/403' || to.path === '/404') return true
    const entry = admin.db.menus.find(m => m.path === to.path)
    if (!entry) return { path:'/404',query:{ from:to.path } }
    if (!admin.can(entry.permission) || !admin.permitted.some(m => m.id === entry.id))
      return { path:'/403',query:{ from:to.path } }
    if (to.meta.id !== entry.id) return to.fullPath
    return true
  })
  // 菜单隐藏只影响导航，权限变化才会撤销路由。重新解析当前地址，避免保留旧组件。
  watch(() => JSON.stringify([admin.session,admin.authenticated,admin.permitted.map(m =>
    [m.id,m.path,m.component,m.permission])]), () => {
    syncDynamicRoutes()
    const current = router.currentRoute.value
    if (current === START_LOCATION) return
    const renamed = admin.permitted.find(m => m.id === current.meta.id)
    const destination = !admin.authenticated ? '/login'
      : current.path === '/login' || current.path === '/403' ? admin.home
      : renamed?.path && renamed.path !== current.path ? renamed.path : current.fullPath
    void router.replace(destination)
  }, { immediate:true })
  return router
}
`,
  'src/App.vue': String.raw`<script setup lang="ts">
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { Menu } from '@element-plus/icons-vue'
import enLocale from 'element-plus/es/locale/lang/en'
import zhLocale from 'element-plus/es/locale/lang/zh-cn'
import AppearanceButton from './components/AppearanceButton.vue'
import IdentityMenu from './components/IdentityMenu.vue'
import { useAppearanceRuntime } from './composables/useAppearance'
import { useLabels } from './composables/useLabels'
import { mock, useAdmin } from './stores/admin'
import { icons } from './domain'

useAppearanceRuntime()
const admin = useAdmin()
const route = useRoute()
const { tr,en,state,title,workspace } = useLabels()
const mobile = ref(false)
const navList = ref<HTMLElement>()
const scrolling = ref(false)
// 常规图标栏使用原生 data-hint。菜单超出可用高度时，将提示传送到滚动区外。
watchEffect(cleanup => {
  const list = navList.value
  if (!list) return
  const measure = () => { scrolling.value = list.scrollHeight > list.clientHeight }
  const observer = new ResizeObserver(measure)
  const mutations = new MutationObserver(measure)
  observer.observe(list)
  mutations.observe(list,{ childList:true })
  measure()
  cleanup(() => { observer.disconnect(); mutations.disconnect() })
})
const rail = computed(() => state.value.layout === 'rail')
const nav = computed(() => admin.permitted.filter(m => m.visible)
  .map(m => ({ path:m.path, title:title(m), icon:icons[m.icon] })))
const current = computed(() => admin.permitted.find(m => m.path === route.path))
const heading = computed(() => current.value ? title(current.value)
  : route.path === '/login' ? tr('登录','Sign in') : route.path.slice(1))
watchEffect(() => { document.title = heading.value + ' · ' + workspace.value })
watch(() => route.path, () => { mobile.value = false })
watch(() => admin.authenticated, active => { if (active) void admin.load() }, { immediate:true })
watchEffect(cleanup => {
  const minutes = admin.db.settings.idle
  if (!admin.authenticated || !minutes) return
  let timer: number
  function reset() {
    clearTimeout(timer)
    timer = window.setTimeout(() => admin.signOut(true), minutes * 60000)
  }
  reset()
  window.addEventListener('pointerdown',reset)
  window.addEventListener('keydown',reset)
  cleanup(() => {
    clearTimeout(timer)
    window.removeEventListener('pointerdown',reset)
    window.removeEventListener('keydown',reset)
  })
})
</script>
<template>
  <el-config-provider :locale="en ? enLocale : zhLocale">
    <div :class="admin.authenticated ? 'operations' : 'signed-out'">
      <header class="ops-header">
        <router-link class="ops-brand" to="/" :aria-label="workspace">
          <svg class="ops-mark" viewBox="0 0 36 36" aria-hidden="true" fill="currentColor">
            <path d="M2 27 12 7h8L10 27zM14 27l9-18 4 8-5 10z"/><path d="m25 27 4-8 4 8z"/>
          </svg>
          <span class="brand-title">{{ workspace }}</span>
        </router-link>
        <nav v-if="admin.authenticated && state.layout === 'topnav'" class="ops-navigation" :aria-label="tr('主导航','Main navigation')">
          <router-link v-for="item in nav" :key="item.path" class="nav-entry" :to="item.path">{{ item.title }}</router-link>
        </nav>
        <div v-else-if="admin.authenticated" class="crumbs">
          {{ route.path.startsWith('/system/') ? tr('系统管理','System') : tr('工作空间','Workspace') }}
          <span class="separator">/</span> {{ heading }}
        </div>
        <span class="environment"><i class="live-indicator"></i>{{ mock ? tr('演示环境','Demo') : tr('实时只读','Live · read only') }}</span>
        <AppearanceButton />
        <IdentityMenu v-if="admin.authenticated" />
        <el-button v-if="admin.authenticated" class="mobile-nav" :icon="Menu" :aria-expanded="mobile" aria-controls="nav-dialog"
          :aria-label="tr('打开导航','Open navigation')" @click="mobile = true" />
      </header>
      <nav class="ops-navigation" v-if="admin.authenticated && state.layout !== 'topnav'" :aria-label="tr('主导航','Main navigation')">
        <el-button class="nav-edge-toggle" circle
          :aria-label="rail ? tr('展开导航','Expand navigation') : tr('折叠导航','Collapse navigation')"
          :aria-expanded="!rail" @click="state.layout = rail ? 'sidebar' : 'rail'">
          <svg class="nav-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </el-button>
        <span class="nav-caption">{{ tr('工作空间', 'Workspace') }}</span>
        <div ref="navList" class="nav-list" :class="{ scrolling }">
          <el-tooltip v-for="item in nav" :key="item.path" :content="item.title" :disabled="!rail || !scrolling" placement="right" :show-after="80">
            <router-link class="nav-entry" :to="item.path" :aria-label="item.title"
              :data-hint="rail ? item.title : undefined">
              <el-icon class="nav-icon" :size="19"><component :is="item.icon" /></el-icon>
              <span class="nav-title">{{ item.title }}</span>
            </router-link>
          </el-tooltip>
        </div>
        <IdentityMenu profile />
      </nav>
      <el-drawer v-model="mobile" :title="workspace" size="min(20rem,90%)" append-to-body>
        <nav id="nav-dialog">
          <router-link v-for="item in nav" :key="item.path" class="nav-entry" :to="item.path" @click="mobile = false">
            <el-icon :size="19"><component :is="item.icon" /></el-icon>{{ item.title }}
          </router-link>
        </nav>
      </el-drawer>
      <main class="ops-main">
        <el-alert v-if="admin.storageError" type="warning" :closable="false"
          :title="tr('无法恢复或保存本地数据，请检查浏览器存储','Could not restore or save data. Check browser storage.')" />
        <router-view :key="admin.session" />
      </main>
      <el-backtop :right="16" :bottom="20" :aria-label="tr('回到顶部','Back to top')" />
    </div>
  </el-config-provider>
</template>
`,
  'src/components/IdentityMenu.vue': String.raw`<script setup lang="ts">
import { ArrowDown } from '@element-plus/icons-vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
defineProps<{ profile?:boolean }>()
const admin = useAdmin()
const { title,tr,roleName } = useLabels()
function choose(id: string) {
  if (id === 'logout') admin.signOut()
  else admin.signIn(id)
}
</script>
<template>
  <div :class="profile ? 'ops-profile' : 'top-identity'">
    <el-dropdown trigger="click" :max-height="360" @command="choose">
      <button class="identity" :aria-label="tr('切换身份','Switch identity') + ' · ' + title(admin.role)">
        <span class="ops-avatar">{{ admin.user?.name.slice(0,2).toUpperCase() }}</span>
        <span class="nav-title">{{ profile ? admin.user?.name : title(admin.role) }}
          <small v-if="profile" class="identity-role">{{ title(admin.role) }}</small>
        </span>
        <el-icon v-if="!profile"><ArrowDown /></el-icon>
      </button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-for="u in admin.db.users" :key="u.id" :command="u.id" :disabled="!u.active || u.id === admin.user?.id">
            {{ roleName(u.role) }} · {{ u.name }}
          </el-dropdown-item>
          <el-dropdown-item divided command="logout">{{ tr('退出登录','Sign out') }}</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>
`,
  'src/views/LoginView.vue': String.raw`<script setup lang="ts">
import { ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { demoRoles, validEmail } from '../domain'
const admin = useAdmin()
const { tr,roleName } = useLabels()
const email = ref(admin.db.users[0]?.email ?? '')
const password = ref('')
const failed = ref(false)
const account = (id: string) => admin.db.users.find(u => u.active && u.role === id)
function submit() { failed.value = !admin.login(email.value,password.value) }
</script>
<template>
  <section class="ops-card auth-panel stack">
    <h1 class="ops-title">{{ tr('登录工作台','Sign in') }}</h1>
    <div class="ops-note">{{ tr('本地演示，请输入任意 6 位以上测试密码。请勿使用真实密码。','Local demo. Enter 6+ test characters. Never use a real password.') }}</div>
    <el-form label-position="top" @submit.prevent="submit">
      <el-form-item :label="tr('邮箱','Email')"><el-input v-model.trim="email" autocomplete="username" /></el-form-item>
      <el-form-item :label="tr('测试密码','Test password')">
        <el-input v-model="password" type="password" show-password autocomplete="off" />
      </el-form-item>
      <p v-if="failed" class="error" role="alert">{{ !validEmail(email) ? tr('邮箱格式无效','Invalid email') :
        password.trim().length < 6 ? tr('至少输入 6 位','Enter at least 6 characters') : tr('用户不存在或已停用','Unknown or disabled account') }}</p>
      <el-button class="full" type="primary" native-type="submit">{{ tr('登录','Sign in') }}</el-button>
    </el-form>
    <strong>{{ tr('快速体验角色','Try a demo role') }}</strong>
    <div class="pair">
      <el-button v-for="id in demoRoles" :key="id" :disabled="!account(id)" @click="admin.signIn(account(id)!.id)">{{ roleName(id) }}</el-button>
    </div>
  </section>
</template>
`,
  'src/views/NotFoundView.vue': String.raw`<script setup lang="ts">
import { useRoute } from 'vue-router'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const route = useRoute()
const admin = useAdmin()
const { tr,title } = useLabels()
</script>
<template>
  <section class="ops-card auth-panel stack">
    <strong class="error-code">{{ route.path.slice(1) }}</strong>
    <h1 class="ops-title">{{ route.path === '/403' ? tr('当前角色无权访问','Access denied') : tr('找不到此页面','Page not found') }}</h1>
    <div class="ops-note">{{ title(admin.role) }} · {{ route.query.from || '/' }}</div>
    <el-button type="primary" :disabled="admin.home === '/403'" @click="$router.replace(admin.home)">{{ tr('返回概览','Back to Dashboard') }}</el-button>
    <el-button @click="admin.signIn('0')">{{ tr('切换为超级管理员','Switch to Super Admin') }}</el-button>
  </section>
</template>
`,
  'src/layouts/AdminLayout.vue': String.raw`<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import TabsView from '../components/TabsView.vue'

const admin = useAdmin()
const route = useRoute()
const router = useRouter()
const { title,tr,label } = useLabels()
const paths = ref<string[]>([])
const versions = ref<Record<string,number>>({})
const tabs = computed(() => paths.value.flatMap(path => admin.permitted.filter(m => m.path === path)))
const current = computed(() => admin.permitted.find(m => m.path === route.path))
watch([current, () => admin.permitted], () => {
  const next = tabs.value.map(m => m.path)
  if (current.value && !next.includes(route.path)) next.push(route.path)
  paths.value = next
}, { immediate:true })
function close(path: string) {
  const index = paths.value.indexOf(path)
  paths.value = paths.value.filter(p => p !== path)
  if (route.path === path) {
    if (!paths.value.length && path === admin.home) paths.value = [path]
    else void router.push(paths.value[Math.max(0,index-1)] ?? admin.home)
  }
}
function closeAll() {
  paths.value = [admin.home]
  void router.push(admin.home)
}
function refresh() {
  versions.value[route.path] = (versions.value[route.path] ?? 0) + 1
  if (current.value && ['DashboardView','OrdersView'].includes(current.value.component)) void admin.load()
}
</script>
<template>
  <TabsView :tabs="tabs" @close="close" @others="paths = [route.path]" @all="closeAll" @refresh="refresh" />
  <h1 v-if="current?.component !== 'DashboardView'" class="ops-title">{{ title(current) }}</h1>
  <el-alert v-if="admin.error" type="error" :closable="false">
    {{ ['接口数据格式无效','接口地址无效'].includes(admin.error) ? label(admin.error) : tr('接口请求失败','Request failed') }}
    <el-button @click="admin.load">{{ tr('重试','Retry') }}</el-button>
  </el-alert>
  <el-skeleton v-if="admin.busy" animated :rows="3" />
  <router-view v-slot="{ Component }">
    <!-- 每个标签单独持有缓存。关闭或刷新只销毁对应实例。 -->
    <template v-for="tab in tabs" :key="tab.id + tab.component + (versions[tab.path] ?? 0)">
      <keep-alive v-if="tab.keepAlive">
        <component v-if="tab.path === route.path" :is="Component" />
      </keep-alive>
      <component v-else-if="tab.path === route.path" :is="Component" />
    </template>
  </router-view>
</template>
`,
  'src/components/TabsView.vue': String.raw`<script setup lang="ts">
import { nextTick,watch } from 'vue'
import { useRoute } from 'vue-router'
import { Close, MoreFilled, Refresh } from '@element-plus/icons-vue'
import type { MenuEntry } from '../domain'
import { useLabels } from '../composables/useLabels'
defineProps<{ tabs:MenuEntry[] }>()
defineEmits<{ close:[path:string]; others:[]; all:[]; refresh:[] }>()
const { title,tr } = useLabels()
const route = useRoute()
watch(() => route.path, () => nextTick(() => {
  document.querySelector('.tab.active')?.scrollIntoView({ block:'nearest',inline:'nearest' })
}))
</script>
<template>
  <div class="workspace-bar">
    <div class="tabs">
      <div v-for="tab in tabs" :key="tab.id" class="tab" :class="{ active:route.path === tab.path }">
        <router-link class="tab-label" :to="tab.path">{{ title(tab) }}</router-link>
        <el-button text circle size="small" :icon="Close" :aria-label="tr('关闭 ','Close ') + title(tab)" @click="$emit('close',tab.path)" />
      </div>
    </div>
    <el-button text circle :icon="Refresh" :aria-label="tr('刷新标签','Refresh tab')" @click="$emit('refresh')" />
    <el-dropdown trigger="click">
      <el-button text circle :icon="MoreFilled" :aria-label="tr('标签操作','Tab actions')" />
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item @click="$emit('others')">{{ tr('关闭其他','Close others') }}</el-dropdown-item>
          <el-dropdown-item @click="$emit('all')">{{ tr('关闭全部','Close all') }}</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>
`,
  'src/components/ResetDemo.vue': String.raw`<script setup lang="ts">
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const admin = useAdmin()
const { tr } = useLabels()
</script>
<template>
  <el-popconfirm v-if="admin.role?.id === 'super_admin'" width="260"
    :title="tr('清除本机订单、配置和日志，恢复示例？','Erase local orders, settings and logs and restore defaults?')" @confirm="admin.resetDemoData">
    <template #reference><el-button type="danger" plain>{{ tr('重置演示数据','Reset demo data') }}</el-button></template>
  </el-popconfirm>
</template>
`,
  'src/views/SettingsView.vue': String.raw`<script setup lang="ts">
import { reactive,watch } from 'vue'
import config from '../template-config.json'
import { useAdmin } from '../stores/admin'
import { usePermission } from '../composables/usePermission'
import { useLabels } from '../composables/useLabels'
import ResetDemo from '../components/ResetDemo.vue'
const admin = useAdmin()
const { can } = usePermission()
const { tr,notify } = useLabels()
const draft = reactive({ ...admin.db.settings })
watch(() => admin.db.settings, settings => Object.assign(draft,settings))
</script>
<template>
  <el-form class="ops-card stack" label-position="top" :disabled="!can('settings:manage')" @submit.prevent="notify(admin.saveSettings(draft))">
    <h2 class="ops-heading">{{ tr('工作空间','Workspace') }}</h2>
    <div class="pair">
      <el-form-item :label="tr('应用名称','Application name')"><el-input v-model.trim="draft.name" maxlength="50" /></el-form-item>
      <el-form-item :label="tr('每页订单数','Orders per page')"><el-input-number v-model="draft.pageSize" :min="1" :max="100" :precision="0" /></el-form-item>
    </div>
    <h2 class="ops-heading">{{ tr('安全与通知','Security & notifications') }}</h2>
    <div class="pair">
      <el-form-item :label="tr('闲置退出（分钟，0 关闭）','Idle sign-out (minutes, 0 disables)')">
        <el-input-number v-model="draft.idle" :min="0" :max="1440" :precision="0" />
      </el-form-item>
      <el-form-item :label="tr('操作成功通知','Success notifications')"><el-switch v-model="draft.notifications" /></el-form-item>
    </div>
    <div class="ops-note">{{ tr('接口地址','API URL') }} · {{ config.baseUrl }}<br>
      {{ tr('CSV 导出','CSV export') }} · {{ config.allowExport ? tr('已启用','Enabled') : tr('模板配置已关闭','Disabled by template') }}</div>
    <div class="actions">
      <el-button type="primary" native-type="submit" v-permission="'settings:manage'">{{ tr('保存设置','Save settings') }}</el-button>
      <ResetDemo />
    </div>
  </el-form>
</template>
`,
  'src/views/UsersView.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { Search, Plus } from '@element-plus/icons-vue'
import YkSelect from '../components/YkSelect.vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import type { Account } from '../domain'
const admin = useAdmin()
const { tr,title,roleName,notify } = useLabels()
const { can } = usePermission()
const keyword = ref(''), role = ref(''), status = ref('')
const roles = computed<[string,string][]>(() => admin.db.roles.map(r => [r.id,title(r)]))
const users = computed(() => admin.db.users.filter(u => (!role.value || role.value === u.role)
  && (!status.value || u.active === (status.value === 'active'))
  && (u.name + ' ' + u.email).toLowerCase().includes(keyword.value.trim().toLowerCase())))
const open = ref(false)
const draft = ref<Account>()
function edit(u?: Account) {
  draft.value = u ? { ...u } : { id:'',name:'',email:'',active:true,role:admin.db.roles.at(-1)!.id }
  open.value = true
}
function submit() {
  if (draft.value && notify(admin.saveUser(draft.value))) open.value = false
}
</script>
<template>
  <section class="ops-card">
    <div class="filters">
      <el-input v-model="keyword" clearable :prefix-icon="Search" :placeholder="tr('姓名或邮箱','Name or email')" />
      <YkSelect v-model="role" :label="tr('角色','Role')" :options="[['',tr('全部角色','All roles')],...roles]" />
      <YkSelect v-model="status" :label="tr('账户状态','Account status')" :options="[['',tr('全部状态','All statuses')],['active',tr('正常','Active')],['disabled',tr('停用','Disabled')]]" />
      <el-button type="primary" v-permission="'users:manage'" :icon="Plus" @click="edit()">{{ tr('新建用户','Create user') }}</el-button>
    </div>
    <el-table :data="users" :empty-text="tr('没有匹配的用户','No matching users')">
      <el-table-column :label="tr('用户','User')" min-width="195">
        <template #default="{ row }"><b>{{ row.name }}</b><div class="ops-note">{{ row.email }}</div></template>
      </el-table-column>
      <el-table-column :label="tr('角色','Role')" min-width="150"><template #default="{ row }">{{ roleName(row.role) }}</template></el-table-column>
      <el-table-column :label="tr('启用','Active')" width="100">
        <template #default="{ row }">
          <el-switch :model-value="row.active" :aria-label="row.name" :disabled="!can('users:manage') || row.id === '0'"
            @change="notify(admin.saveUser({ ...row,active:!row.active }))" />
        </template>
      </el-table-column>
      <el-table-column :label="tr('操作','Actions')" min-width="175">
        <template #default="{ row }">
          <el-button link type="primary" v-permission="'users:manage'" @click="edit(row)">{{ tr('编辑','Edit') }}</el-button>
          <el-button link type="primary" v-permission="'users:manage'" :disabled="!row.active || row.id === admin.user?.id"
            @click="admin.signIn(row.id)">{{ tr('以此身份登录','Sign in as user') }}</el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-dialog v-model="open" width="min(92vw,460px)" :title="draft?.id ? tr('编辑用户','Edit user') : tr('新建用户','Create user')" append-to-body>
      <el-form v-if="draft" label-position="top" @submit.prevent="submit">
        <el-form-item :label="tr('姓名','Name')"><el-input v-model.trim="draft.name" maxlength="40" /></el-form-item>
        <el-form-item :label="tr('邮箱（不可重复）','Email (unique)')"><el-input v-model.trim="draft.email" maxlength="120" /></el-form-item>
        <el-form-item :label="tr('角色','Role')">
          <el-select v-model="draft.role" :disabled="draft.id === '0'">
            <el-option v-for="[id,text] in roles" :key="id" :label="text" :value="id" />
          </el-select>
        </el-form-item>
        <el-button native-type="submit" type="primary" v-permission="'users:manage'">{{ tr('保存','Save') }}</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>
`,
  'src/views/RolesView.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { Plus } from '@element-plus/icons-vue'
import { codes, type Role } from '../domain'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
const admin = useAdmin()
const { tr,title,label,notify } = useLabels()
const { can } = usePermission()
const open = ref(false), creating = ref(false)
const draft = ref<Role>({ id:'',zh:'',en:'',permissions:[] })
const locked = computed(() => !can('roles:manage') || (!creating.value && draft.value.id === 'super_admin'))
const groups = computed(() => {
  const result = new Map<string,string[]>()
  for (const code of new Set([...codes,...admin.db.menus.map(m => m.permission),...draft.value.permissions])) {
    const name = codes.includes(code) ? code.split(':')[0]! : 'pages'
    result.set(name,[...(result.get(name) ?? []),code])
  }
  return result
})
function edit(role?: Role) {
  creating.value = !role
  draft.value = role ? { ...role, permissions:[...role.permissions] } : { id:'',zh:'',en:'',permissions:[] }
  if (role?.id === 'super_admin') draft.value.permissions = [...groups.value.values()].flat()
  open.value = true
}
function submit() {
  if (!locked.value && notify(admin.saveRole(draft.value,creating.value))) open.value = false
}
const actions = computed<Record<string,string>>(() => ({
  view:tr('查看','View'), manage:tr('管理','Manage'), create:tr('创建','Create'),
  approve:tr('确认收款','Approve'), ship:tr('发货及完成','Ship and complete'),
  refund:tr('退款','Refund'), export:tr('导出','Export')
}))
const members = (id:string) => admin.db.users.filter(u => u.role === id).length
</script>
<template>
  <section class="ops-card">
    <div class="section-heading">
      <h2 class="ops-heading">{{ tr('权限矩阵','Permission matrix') }}</h2>
      <el-button type="primary" :icon="Plus" v-permission="'roles:manage'" @click="edit()">{{ tr('创建角色','Create role') }}</el-button>
    </div>
    <el-table :data="admin.db.roles">
      <el-table-column :label="tr('角色','Role')" min-width="175">
        <template #default="{ row }"><strong>{{ title(row) }}</strong><div class="ops-note">{{ row.id }}</div></template>
      </el-table-column>
      <el-table-column :label="tr('成员','Members')" width="110"><template #default="{ row }">{{ members(row.id) }}</template></el-table-column>
      <el-table-column :label="tr('权限','Permissions')" width="130">
        <template #default="{ row }">{{ row.id === 'super_admin' ? tr('全部','All') : row.permissions.length }}</template>
      </el-table-column>
      <el-table-column :label="tr('操作','Actions')" min-width="180">
        <template #default="{ row }">
          <el-button link type="primary" @click="edit(row)">{{ row.id === 'super_admin' || !can('roles:manage') ? tr('查看','Inspect') : tr('编辑权限','Edit permissions') }}</el-button>
          <el-popconfirm :title="tr('删除角色？','Delete role?')" @confirm="admin.deleteRole(row.id)">
            <template #reference>
              <el-button link type="danger" v-permission="'roles:manage'" :disabled="!!members(row.id)">{{ tr('删除','Delete') }}</el-button>
            </template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>
    <p class="ops-note">{{ tr('删除前请先转移成员。超级管理员保留全部权限。','Reassign members before deletion. Super Admin retains all permissions.') }}</p>
    <el-drawer v-model="open" size="min(94vw,650px)" :title="tr('权限矩阵','Permission matrix')" append-to-body>
      <el-form :disabled="locked" label-position="top" @submit.prevent="submit">
        <el-form-item :label="tr('角色标识（小写字母开头）','Role ID (start with a lowercase letter)')">
          <el-input v-model.trim="draft.id" :disabled="!creating" maxlength="48" />
        </el-form-item>
        <div class="pair">
          <el-form-item label="简体中文"><el-input v-model.trim="draft.zh" maxlength="40" /></el-form-item>
          <el-form-item label="English"><el-input v-model.trim="draft.en" maxlength="40" /></el-form-item>
        </div>
        <el-checkbox-group v-model="draft.permissions">
          <div class="matrix-row" v-for="[name,list] in groups" :key="name">
            <strong>{{ label(name) }}</strong>
            <div class="actions"><el-checkbox v-for="code in list" :key="code" :value="code">
            {{ codes.includes(code) ? actions[code.split(':')[1]!] : '' }} <span class="ops-note">{{ code }}</span></el-checkbox></div>
          </div>
        </el-checkbox-group>
      </el-form>
      <template #footer><el-button v-if="!locked" type="primary" v-permission="'roles:manage'" @click="submit">{{ tr('保存','Save') }}</el-button></template>
    </el-drawer>
  </section>
</template>
`,
  'src/views/MenusView.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUp, ArrowDown, Plus } from '@element-plus/icons-vue'
import { builtin, basePermission, icons, templates, validMenu, type MenuEntry } from '../domain'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import { useAdmin } from '../stores/admin'
import ResetDemo from '../components/ResetDemo.vue'
const admin = useAdmin()
const { tr,title,notify } = useLabels()
const { can } = usePermission()
const menus = computed(() => [...admin.db.menus].sort((a,b) => a.sort-b.sort))
const open = ref(false)
const draft = ref<MenuEntry>()
function edit(entry?: MenuEntry) {
  draft.value = entry ? { ...entry } : {
    id:'', zh:'', en:'', path:'/custom/', component:'ConfigurableKpiPage', icon:'DataAnalysis',
    sort:(menus.value.at(-1)?.sort ?? 0)+10, visible:true, keepAlive:true, permission:'custom:kpi'
  }
  open.value = true
}
function submit() {
  if (draft.value && notify(admin.saveMenu(draft.value))) open.value = false
}
</script>
<template>
  <section class="ops-card">
    <div class="section-heading">
      <el-button type="primary" :icon="Plus" v-permission="'menus:manage'" @click="edit()">{{ tr('新增页面','Add page') }}</el-button>
      <ResetDemo />
    </div>
    <el-table :data="menus">
      <el-table-column :label="tr('页面','Page')" min-width="175">
        <template #default="{ row }">
          <div class="actions"><el-icon><component :is="icons[row.icon as keyof typeof icons]" /></el-icon>
            <router-link class="ops-link" :to="row.path">{{ title(row) }}</router-link>
          </div>
          <div class="ops-note">{{ row.path }}</div>
        </template>
      </el-table-column>
      <el-table-column :label="tr('组件与权限','View & permission')" min-width="191">
        <template #default="{ row }">{{ row.component }}<div class="ops-note">{{ row.permission }}</div></template>
      </el-table-column>
      <el-table-column :label="tr('排序','Sort')" width="129">
        <template #default="{ row,$index }">
          {{ row.sort }}
          <el-button :icon="ArrowUp" circle text size="small" v-permission="'menus:manage'" :disabled="$index === 0" :aria-label="tr('上移','Move up')" @click="admin.moveMenu(row.id,-1)" />
          <el-button :icon="ArrowDown" circle text size="small" v-permission="'menus:manage'" :disabled="$index === menus.length-1" :aria-label="tr('下移','Move down')" @click="admin.moveMenu(row.id,1)" />
        </template>
      </el-table-column>
      <el-table-column v-for="field in (['visible','keepAlive'] as const)" :key="field" :label="field === 'visible' ? tr('显示','Visible') : tr('缓存','Cache')" width="82">
        <template #default="{ row }">
          <el-switch :model-value="row[field]" :disabled="!can('menus:manage')" :aria-label="title(row) + field" @change="admin.saveMenu({ ...row,[field]:!row[field] })" />
        </template>
      </el-table-column>
      <el-table-column :label="tr('操作','Actions')" min-width="130">
        <template #default="{ row }">
          <el-button link type="primary" v-permission="'menus:manage'" @click="edit(row)">{{ tr('编辑','Edit') }}</el-button>
          <el-popconfirm width="240" :title="tr('删除菜单和页面记录？','Delete page and records?')" @confirm="admin.deleteMenu(row)">
            <template #reference><el-button link type="danger" v-permission="'menus:manage'" :disabled="row.id === 'MenusView'">{{ tr('删除','Delete') }}</el-button></template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>
    <p class="ops-note">{{ tr('隐藏仅影响导航。新权限可在角色矩阵中分配；内置页面同时校验原有查看权限。','Hidden pages remain routable. Assign new codes in Roles. Built-in views also require their own view permission.') }}</p>
    <el-dialog v-model="open" :title="tr('页面配置','Page configuration')" width="min(94vw,620px)" append-to-body>
      <el-form v-if="draft" label-position="top" @submit.prevent="submit">
        <div class="pair">
          <el-form-item label="简体中文 · zh-CN"><el-input v-model.trim="draft.zh" maxlength="48" /></el-form-item>
          <el-form-item label="English · en-US"><el-input v-model.trim="draft.en" maxlength="48" /></el-form-item>
        </div>
        <el-form-item :label="tr('路由路径（小写且唯一）','Route path (lowercase, unique)')">
          <el-input v-model.trim="draft.path" maxlength="120" placeholder="/custom/campaign-kpi" />
        </el-form-item>
        <el-form-item :label="tr('组件','Component')">
          <el-select v-model="draft.component" :disabled="draft.id === 'MenusView'">
            <el-option v-for="key in [...Object.keys(builtin),...templates]" :key="key" :value="key" :label="key" />
          </el-select>
        </el-form-item>
        <el-form-item :label="tr('权限码','Permission code') + (basePermission(draft.component) ? ' + ' + basePermission(draft.component) : '')">
          <el-input v-model.trim="draft.permission" maxlength="80" placeholder="campaign:view" />
        </el-form-item>
        <div class="pair">
          <el-form-item :label="tr('图标','Icon')">
            <el-select v-model="draft.icon"><el-option v-for="(icon,key) in icons" :key="key" :value="key" :label="key">
              <el-icon><component :is="icon" /></el-icon> {{ key }}
            </el-option></el-select>
          </el-form-item>
          <el-form-item :label="tr('排序','Sort')"><el-input-number v-model="draft.sort" :min="0" :precision="0" /></el-form-item>
          <el-checkbox v-model="draft.visible">{{ tr('显示在导航','Show in navigation') }}</el-checkbox>
          <el-checkbox v-model="draft.keepAlive">{{ tr('缓存页面','Keep alive') }}</el-checkbox>
        </div>
        <el-button type="primary" native-type="submit" v-permission="'menus:manage'" :disabled="!validMenu(draft,menus)">{{ tr('保存','Save') }}</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>
`,
  'src/views/AuditView.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import type { Audit } from '../domain'
import YkSelect from '../components/YkSelect.vue'
const admin = useAdmin()
const { tr,title,label,date,options } = useLabels()
const keyword = ref(''), category = ref('')
const selected = ref<Audit>(), open = ref(false)
const rows = computed(() => admin.db.logs.filter(l => (!category.value || category.value === l.category)
  && [l.actor,l.target,l.role,title(l.action)].join(' ').toLowerCase().includes(keyword.value.trim().toLowerCase())))
</script>
<template>
  <section class="ops-card">
    <div class="filters">
      <el-input v-model="keyword" clearable :placeholder="tr('搜索操作者、动作或对象','Actor, action or target')" />
      <YkSelect v-model="category" :label="tr('事件类型','Event type')" :options="options(admin.db.logs.map(l => l.category),tr('所有模块','All modules'))" />
    </div>
    <el-table :data="rows" :empty-text="tr('暂无日志','No events')">
      <el-table-column :label="tr('时间','Time')" min-width="180"><template #default="{ row }">{{ date(row.time) }}</template></el-table-column>
      <el-table-column prop="actor" :label="tr('操作者','Actor')" min-width="115" />
      <el-table-column :label="tr('模块','Module')" min-width="100"><template #default="{ row }">{{ label(row.category) }}</template></el-table-column>
      <el-table-column :label="tr('动作','Action')" min-width="155"><template #default="{ row }">{{ title(row.action) }}</template></el-table-column>
      <el-table-column :label="tr('详情','Details')" width="100">
        <template #default="{ row }"><el-button link type="primary" @click="selected=row; open=true">{{ tr('查看','Inspect') }}</el-button></template>
      </el-table-column>
    </el-table>
    <el-drawer v-model="open" size="min(92vw,460px)" :title="tr('事件详情','Event details')" append-to-body>
      <div v-if="selected" class="stack">
        <strong>{{ title(selected.action) }}</strong>
        {{ date(selected.time) }} · {{ label(selected.category) }}
        <div>{{ selected.actor }} · {{ selected.role }}</div>
        <div class="ops-note">{{ selected.target || '—' }}</div>
      </div>
    </el-drawer>
  </section>
</template>
`,
  'src/components/OrderActions.vue': String.raw`<script setup lang="ts">
import { computed } from 'vue'
import { workflow, type Sale } from '../domain'
import { useAdmin, mock } from '../stores/admin'
import { usePermission } from '../composables/usePermission'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ rows:Sale[] }>()
const emit = defineEmits<{ done:[] }>()
const admin = useAdmin()
const { can } = usePermission()
const { tr,title,notify } = useLabels()
const available = computed(() => mock && props.rows.length ? workflow.filter(step =>
  can(step.code) && props.rows.every(row => step.from.includes(row.status))) : [])
function apply(to: string) {
  if (notify(admin.transition(props.rows,to))) emit('done')
}
</script>
<template>
  <template v-for="step in available" :key="step.to">
    <el-popconfirm v-if="step.to === 'refunded' || rows.length > 1" width="220"
      :title="tr('确认操作','Confirm') + ' · ' + title(step) + ' × ' + rows.length + '?'" @confirm="apply(step.to)">
      <template #reference>
        <el-button v-permission="step.code" link :type="step.to === 'refunded' ? 'danger' : 'primary'">{{ title(step) }}</el-button>
      </template>
    </el-popconfirm>
    <el-button v-else v-permission="step.code" link type="primary" @click="apply(step.to)">{{ title(step) }}</el-button>
  </template>
  <span v-if="rows.length > 1 && !available.length" class="ops-note">{{ tr('无共同操作','No shared action') }}</span>
</template>
`,
  'src/views/OrdersView.vue': String.raw`<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Download, Search, Plus } from '@element-plus/icons-vue'
import config from '../template-config.json'
import { channels } from '../api/operations'
import type { Sale } from '../domain'
import { mock,useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import OrderActions from '../components/OrderActions.vue'
import YkSelect from '../components/YkSelect.vue'

const compact = matchMedia('(max-width: 760px)')
const narrow = ref(compact.matches)
function resize() { narrow.value = compact.matches }
compact.addEventListener('change',resize)
onBeforeUnmount(() => compact.removeEventListener('change',resize))

const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr,options,label,date,money,notify } = useLabels()
const { can,canAny } = usePermission()
const route = useRoute(), router = useRouter()
const keyword = ref(''), status = ref(''), channel = ref('')
const page = ref(1), size = computed(() => admin.db.settings.pageSize)
const selected = ref<Sale[]>([]), detail = ref<Sale>()
const drawer = ref(false), creating = ref(false)
const buyer = ref(''), amount = ref(100), source = ref('web')
const table = ref<{ clearSelection:() => void }>()
const statuses = computed(() => options(admin.db.orders.map(o => o.status),tr('全部状态','All statuses')))
const sources = computed(() => options(admin.db.orders.map(o => o.channel),tr('全部渠道','All channels')))
const filtered = computed(() => admin.db.orders.filter(o => (!status.value || o.status === status.value)
  && (!channel.value || o.channel === channel.value)
  && (o.id + ' ' + o.customer).toLowerCase().includes(keyword.value.trim().toLowerCase())))
const rows = computed(() => filtered.value.slice((page.value-1)*size.value,page.value*size.value))
watch([keyword,status,channel,size], () => { page.value = 1 })
watch(rows, () => table.value?.clearSelection())
function create() {
  buyer.value = ''
  amount.value = 100
  source.value = 'web'
  creating.value = true
}
function submit() {
  if (!notify(admin.addOrder(buyer.value,amount.value,source.value))) return
  creating.value = false
  status.value = keyword.value = channel.value = ''
  page.value = 1
}
watch(() => route.fullPath, () => {
  if (props.pageId !== route.meta.id || !Object.keys(route.query).length) return
  keyword.value = String(route.query.q ?? '')
  status.value = String(route.query.status ?? '')
  channel.value = String(route.query.channel ?? '')
  if (route.query.create && mock && can('orders:create')) create()
  void router.replace({ path:route.path })
}, { immediate:true })

// 引号转义并防止表格软件将外部文本当公式运行。
function cell(value: string | number) {
  const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(value) ? "'" + value : String(value)
  return '"' + safe.replaceAll('"','""') + '"'
}
function exportOrders() {
  if (!config.allowExport || !can('orders:export')) return
  const data = selected.value.length ? selected.value : filtered.value
  const header = [tr('订单号','Order ID'),tr('客户','Customer'),tr('金额','Amount'),tr('状态','Status'),tr('渠道','Channel'),tr('时间','Time')]
  const lines = [header,...data.map(o => [o.id,o.customer,o.amount,label(o.status),label(o.channel),o.createdAt ?? ''])]
  const csv = lines.map(line => line.map(cell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{ type:'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'orders-' + Date.now() + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url),1000)
  admin.log('orders','导出 CSV','Export CSV',String(data.length))
}
</script>
<template>
  <section class="ops-card">
    <div class="filters">
      <el-input v-model="keyword" clearable :prefix-icon="Search" :placeholder="tr('搜索订单号或客户','Order ID or customer')" />
      <YkSelect v-model="status" :label="tr('订单状态','Order status')" :options="statuses" />
      <YkSelect v-model="channel" :label="tr('渠道','Channel')" :options="sources" />
      <el-button v-if="mock" type="primary" v-permission="'orders:create'" :icon="Plus" @click="create">{{ tr('创建订单','Create order') }}</el-button>
      <el-button v-if="config.allowExport" v-permission="'orders:export'" :disabled="!filtered.length" :icon="Download" @click="exportOrders">
        {{ selected.length ? tr('导出选中','Export selected') : tr('导出 CSV','Export CSV') }}
      </el-button>
    </div>
    <div v-if="selected.length" class="actions selection">
      {{ tr('已选','Selected') }} {{ selected.length }}
      <OrderActions :rows="selected" @done="table?.clearSelection()" />
      <el-button link @click="table?.clearSelection()">{{ tr('清空','Clear') }}</el-button>
    </div>
    <el-table class="order-table" ref="table" :data="rows" :empty-text="tr('暂无匹配订单','No matching orders')" @selection-change="selected = $event">
      <el-table-column v-if="(mock && canAny(['orders:approve','orders:ship','orders:refund'])) || (config.allowExport && can('orders:export'))" type="selection" width="44" />
      <el-table-column :label="tr('订单号 / 客户','Order / Customer')" min-width="130">
        <template #default="{ row }">
          <button class="order-id" @click="detail=row; drawer=true">{{ row.id }}</button>
          <div class="ops-note">{{ row.customer }}{{ narrow ? " · " + label(row.channel) : "" }}</div>
        </template>
      </el-table-column>
      <el-table-column v-if="!narrow" :label="tr('渠道','Channel')" min-width="100"><template #default="{ row }">{{ label(row.channel) }}</template></el-table-column>
      <el-table-column v-if="!narrow" :label="tr('金额','Amount')" min-width="115"><template #default="{ row }"><b>{{ money(row.amount) }}</b></template></el-table-column>
      <el-table-column :label="narrow ? tr('金额与状态','Amount / Status') : tr('状态','Status')" min-width="108">
        <template #default="{ row }"><b v-if="narrow" class="order-amount">{{ money(row.amount) }}</b>
          <span class="order-tag" :data-status="row.status">{{ label(row.status) }}</span></template>
      </el-table-column>
      <el-table-column v-if="!narrow" :label="tr('操作','Actions')" min-width="225">
        <template #default="{ row }">
          <el-button link type="primary" @click="detail=row; drawer=true">{{ tr('详情','Details') }}</el-button>
          <OrderActions :rows="[row]" />
        </template>
      </el-table-column>
    </el-table>
    <p v-if="narrow" class="ops-note">{{ tr('点订单号查看详情和可用操作','Tap an order ID for details and actions') }}</p>
    <div class="pager">
      <span class="ops-note">{{ tr('共计','Total') }} {{ filtered.length }}</span>
      <el-pagination v-model:current-page="page" :page-size="size" :total="filtered.length" layout="prev, pager, next" :pager-count="5" />
    </div>
    <el-dialog v-model="creating" width="min(92vw,460px)" :title="tr('创建订单','Create order')" append-to-body>
      <el-form label-position="top" @submit.prevent="submit">
        <el-form-item :label="tr('客户','Customer')"><el-input v-model.trim="buyer" maxlength="80" /></el-form-item>
        <el-form-item :label="tr('金额（元）','Amount (CNY)')"><el-input-number v-model="amount" :precision="2" :min="0.01" :step="0.01" :max="99999999" /></el-form-item>
        <el-form-item :label="tr('渠道','Channel')">
          <el-select v-model="source"><el-option v-for="key in channels" :key="key" :label="label(key)" :value="key" /></el-select>
        </el-form-item>
        <el-button native-type="submit" type="primary" v-permission="'orders:create'" :disabled="!buyer">{{ tr('创建','Create') }}</el-button>
      </el-form>
    </el-dialog>
    <el-drawer v-model="drawer" size="min(92vw,460px)" :title="tr('订单详情','Order details')" append-to-body>
      <div v-if="detail" class="stack">
        <strong>{{ detail.id }} · {{ money(detail.amount) }}</strong>
        <div>{{ detail.customer }} · {{ label(detail.channel) }}</div>
        <div class="actions"><OrderActions :rows="[detail]" /></div>
        <el-timeline>
          <el-timeline-item v-for="event in detail.history" :key="event.status" :timestamp="date(event.time)" type="primary">
            {{ label(event.status) }} {{ event.actor }}
          </el-timeline-item>
        </el-timeline>
      </div>
    </el-drawer>
  </section>
</template>
`,
  'src/components/KpiCard.vue': String.raw`<script setup lang="ts">
import { ref, watch, type Component } from 'vue'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ name:string; value:number; icon:Component; currency?:boolean; hint:string; interactive:boolean }>()
const { money,state } = useLabels()
const count = ref(0)
watch(() => props.value, (end,_,cleanup) => {
  if (state.value.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    count.value = end
    return
  }
  const start = performance.now(), from = count.value
  let frame = 0
  function tick(time:number) {
    const t = Math.min(1,Math.max(0,(time-start)/650))
    count.value = t === 1 ? end : Math.round(from + (end-from)*(1-(1-t)**3))
    if (t < 1) frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
  cleanup(() => cancelAnimationFrame(frame))
}, { immediate:true })
function spotlight(event:PointerEvent) {
  if (event.pointerType !== 'mouse') return
  const el = event.currentTarget as HTMLElement
  const rect = el.getBoundingClientRect()
  const x = (event.clientX-rect.left)/rect.width, y = (event.clientY-rect.top)/rect.height
  el.style.setProperty('--x',x*100+'%')
  el.style.setProperty('--y',y*100+'%')
  el.style.setProperty('--rx',(0.5-y)*7+'deg')
  el.style.setProperty('--ry',(x-0.5)*7+'deg')
}
</script>
<template>
  <component :is="interactive ? 'button' : 'article'" class="ops-card kpi" @pointermove="spotlight">
    <span class="kpi-head">{{ name }}<el-icon class="kpi-icon" :size="20"><component :is="icon" /></el-icon></span>
    <strong class="kpi-value">{{ currency ? money(count) : count.toLocaleString() }}</strong>
    <small class="ops-note">{{ hint }}</small>
  </component>
</template>
`,
  'src/components/TrendChart.vue': String.raw`<script setup lang="ts">
import { computed,ref,useId,watch } from 'vue'
import { useLabels } from '../composables/useLabels'
import type { Sale } from '../domain'
const props = defineProps<{ orders:Sale[] }>()
const { tr,money } = useLabels()
const days = ref(7), hover = ref<number>()
const revenue = ref(true)
const id = 'fill-' + useId()
watch(days,() => { hover.value = undefined })
function dayKey(d:Date) { return d.getFullYear() + '/' + (d.getMonth()+1) + '/' + d.getDate() }
const points = computed(() => {
  const daily = new Map<string,{ amount:number; count:number }>()
  for (const row of props.orders) {
    if (!row.createdAt) continue
    const key = dayKey(new Date(row.createdAt))
    const sum = daily.get(key) ?? { amount:0,count:0 }
    sum.count++
    if (['paid','shipped','completed'].includes(row.status)) sum.amount += row.amount
    daily.set(key,sum)
  }
  return Array.from({ length:days.value },(_,i) => {
    const d = new Date()
    d.setDate(d.getDate()-days.value+1+i)
    const key = dayKey(d)
    const { amount,count } = daily.get(key) ?? { amount:0,count:0 }
    return { date:key.slice(5), amount,count, value:revenue.value ? amount : count, x:i*100/(days.value-1) }
  })
})
const scale = computed(() => Math.ceil(Math.max(1,...points.value.map(p => p.value))/4)*4)
const coords = computed(() => points.value.map(p => ({ ...p, y:100-p.value/scale.value*100 })))
const line = computed(() => coords.value.map(p => (p.x*6) + ',' + (p.y*2)).join(' '))
const active = computed(() => hover.value == null ? undefined : coords.value[hover.value])
function track(event:PointerEvent) {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  hover.value = Math.round((event.clientX-rect.left)/rect.width*(days.value-1))
}
</script>
<template>
  <section class="ops-card stack">
    <div class="section-heading">
      <h2 class="ops-heading">{{ tr('经营趋势','Performance') }}</h2>
      <div class="segment">
        <button v-for="n in [7,14,30]" :key="n" class="segment-option" :aria-pressed="days === n" @click="days=n">{{ n }}{{ tr('天','d') }}</button>
      </div>
    </div>
    <div class="actions">
      <button class="metric" :aria-pressed="revenue" @click="revenue=true">{{ tr('净收入','Revenue') }}</button>
      <button class="metric" :aria-pressed="!revenue" @click="revenue=false">{{ tr('订单量','Orders') }}</button>
    </div>
    <div v-if="points.some(p => p.count)" class="plot" :class="{ secondary:!revenue }">
      <div class="axis"><span v-for="i in 5" :key="i">{{ (scale*(5-i)/4).toLocaleString() }}</span></div>
      <div class="graph" @pointermove="track" @pointerleave="hover=undefined">
        <svg class="trend" viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient :id="id" x2="0" y2="1">
            <stop stop-color="currentColor" stop-opacity=".26" /><stop offset="100%" stop-color="currentColor" stop-opacity=".01" />
          </linearGradient></defs>
          <path v-for="i in 5" :key="i" :d="'M0 '+(i-1)*50+'h600'" stroke="var(--line)" stroke-dasharray="4 4" />
          <polygon :points="'0,200 '+line+' 600,200'" :fill="'url(#'+id+')'" />
          <polyline :points="line" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="3" vector-effect="non-scaling-stroke" fill="none" />
        </svg>
        <template v-for="(p,i) in coords" :key="p.date">
          <button class="point" :class="{ highlighted:hover===i, dense:days>14 }" :style="{ left:p.x+'%',top:p.y+'%' }"
            :aria-label="p.date+' · '+money(p.amount)+' · '+p.count" @focus="hover=i" @blur="hover=undefined" @click="hover=i" />
          <span v-if="i % Math.ceil((days-1)/5)===0 || i===days-1" class="tick" :style="{ left:p.x+'%' }">{{ p.date }}</span>
        </template>
        <div v-if="active" class="hover-line" :style="{ left:active.x+'%' }">
          <div class="plot-tip" :class="{ flip:active.x>50 }">
            {{ active.date }}<br><b>{{ money(active.amount) }}</b><br>{{ tr('订单量','Orders') }} · {{ active.count }}
          </div>
        </div>
      </div>
    </div>
    <el-empty v-else :description="tr('时段内无带日期的订单','No dated orders in this period')" />
  </section>
</template>
`,
  'src/components/ChannelChart.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { useLabels } from '../composables/useLabels'
import type { Sale } from '../domain'
const props = defineProps<{ orders:Sale[] }>()
const { tr,label } = useLabels()
const active = ref('')
const slices = computed(() => {
  const counts = new Map<string,number>()
  for (const row of props.orders) counts.set(row.channel,(counts.get(row.channel) ?? 0)+1)
  let offset = 0
  return [...counts].sort((a,b) => b[1]-a[1]).map(([key,count],i) => {
    const ratio = 100*count/props.orders.length
    const slice = { key,count,ratio,offset,color:'var(--series'+i%4+')' }
    offset += ratio
    return slice
  })
})
const chosen = computed(() => slices.value.find(s => s.key === active.value))
</script>
<template>
  <section class="ops-card stack">
    <h2 class="ops-heading">{{ tr('订单渠道','Order channels') }}</h2>
    <div class="donut">
      <svg class="donut-ring" viewBox="0 0 120 120" @pointerleave="active=''">
        <circle v-for="s in slices" :key="s.key" cx="60" cy="60" r="48" fill="none" pathLength="100"
          :stroke="s.color" :stroke-width="active === s.key ? 17 : 13" :stroke-dashoffset="-s.offset"
          :stroke-dasharray="Math.max(s.ratio*.7,s.ratio-.7)+' 100'" @pointerenter="active=s.key" />
      </svg>
      <strong class="donut-value">{{ chosen?.count ?? orders.length }}</strong>
      <span class="ops-note">{{ chosen ? label(chosen.key) : tr('订单总量','All orders') }}</span>
    </div>
    <div class="legend">
      <button v-for="s in slices" :key="s.key" class="legend-item" @focus="active=s.key" @blur="active=''"
        @pointerenter="active=s.key" @pointerleave="active=''" @click="active=s.key">
        <i class="series-dot" :style="{ background:s.color }"></i>{{ label(s.key) }}<b class="share">{{ s.ratio.toFixed(1) }}%</b>
      </button>
    </div>
  </section>
</template>
`,
  'src/views/DashboardView.vue': String.raw`<script setup lang="ts">
import { computed } from 'vue'
import { Coin,List,Timer,TrendCharts,Plus } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import { mock,useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import KpiCard from '../components/KpiCard.vue'
import TrendChart from '../components/TrendChart.vue'
import ChannelChart from '../components/ChannelChart.vue'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const router = useRouter()
const { tr,title,money,label,date } = useLabels()
const { can } = usePermission()
const orders = computed(() => admin.db.orders)
const destination = computed(() => admin.page('OrdersView')?.path)
const paid = computed(() => orders.value.filter(o => ['paid','shipped','completed'].includes(o.status)))
const revenue = computed(() => paid.value.reduce((n,o) => n+o.amount,0))
const metrics = computed(() => [
  { name:tr('净收入','Net revenue'), value:revenue.value, currency:true, icon:Coin, hint:tr('已扣除退款','Excludes refunds'), status:'' },
  { name:tr('订单总量','Total orders'), value:orders.value.length, icon:List, hint:tr('全部渠道','All channels'), status:'' },
  { name:tr('待处理','Pending'), value:orders.value.filter(o => o.status==='pending').length, icon:Timer, hint:tr('等待确认收款','Awaiting payment'), status:'pending' },
  { name:tr('平均客单价','Avg. order'), value:paid.value.length ? revenue.value/paid.value.length : 0, currency:true, icon:TrendCharts, hint:tr('按有效支付计算','Per paid order'), status:'' }
])
const stages = computed(() => [
  { name:tr('下单','Placed'), count:orders.value.length },
  { name:tr('有效支付','Net paid'), count:paid.value.length },
  { name:tr('发货','Dispatched'), count:paid.value.filter(o => o.status !== 'paid').length },
  { name:tr('完成','Completed'), count:paid.value.filter(o => o.status === 'completed').length }
].map(s => ({ ...s, rate:s.count/Math.max(1,orders.value.length) })))
function go(query: Record<string,string>) {
  if (destination.value) void router.push({ path:destination.value, query })
}
</script>
<template>
  <div class="stack">
    <div class="section-heading">
      <h1 class="ops-title">{{ title(admin.permitted.find(m => m.id === props.pageId)) }}</h1>
      <div v-if="destination || (can('users:manage') && admin.page('UsersView'))" class="actions quick">
        <el-button v-if="mock && destination" type="primary" :icon="Plus" v-permission="'orders:create'" @click="go({create:'1'})">{{ tr('创建订单','Create order') }}</el-button>
        <el-button v-if="destination" v-permission="'orders:view'" @click="go({status:'pending'})">{{ tr('查看待处理','Review pending') }}</el-button>
        <el-button v-if="admin.page('UsersView')" v-permission="'users:manage'" @click="router.push(admin.page('UsersView')!.path)">{{ tr('管理用户','Manage users') }}</el-button>
      </div>
    </div>
    <div class="stats">
      <KpiCard v-for="m in metrics" :key="m.name" :name="m.name" :value="m.value" :icon="m.icon" :currency="m.currency" :hint="m.hint" :interactive="!!destination" @click="go({status:m.status})" />
    </div>
    <div class="insights">
      <TrendChart :orders="orders" />
      <ChannelChart :orders="orders" />
    </div>
    <div class="insights">
      <section v-if="can('orders:view')" class="ops-card">
        <div class="section-heading">
          <h2 class="ops-heading">{{ tr('最近订单','Recent orders') }}</h2>
          <router-link v-if="destination" class="ops-link" :to="{path:destination,query:{status:''}}">{{ tr('全部订单','All orders') }} →</router-link>
        </div>
        <el-table :data="orders.slice(0,5)">
          <el-table-column :label="tr('订单号','Order ID')" min-width="126">
            <template #default="{ row }">
              <button class="order-id" :disabled="!destination" @click="go({q:row.id})">{{ row.id }}</button>
              <div class="ops-note">{{ row.customer }}</div>
            </template>
          </el-table-column>
          <el-table-column :label="tr('金额','Amount')" min-width="90"><template #default="{ row }">{{ money(row.amount) }}</template></el-table-column>
          <el-table-column :label="tr('状态','Status')" min-width="108" align="right">
            <template #default="{ row }"><span class="order-tag" :data-status="row.status">{{ label(row.status) }}</span></template>
          </el-table-column>
        </el-table>
      </section>
      <section class="ops-card stack">
        <h2 class="ops-heading">{{ tr('转化漏斗','Conversion funnel') }}</h2>
        <div v-for="(s,i) in stages" :key="s.name">
          <div class="section-heading">{{ s.name }} <strong>{{ s.count }} · {{ (s.rate*100).toFixed(1) }}%</strong></div>
          <svg class="funnel" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true">
            <polygon :points="[50-s.rate*50,0,50+s.rate*50,0,50+s.rate*46,10,50-s.rate*46,10].join(' ')" :fill="'var(--series'+i+')'" />
          </svg>
        </div>
      </section>
    </div>
    <section class="ops-card stack" v-if="can('audit:view')">
      <div class="section-heading"><h2 class="ops-heading">{{ tr('最近动态','Recent activity') }}</h2>
        <router-link class="ops-link" v-if="admin.page('AuditView')" :to="admin.page('AuditView')!.path">{{ tr('审计日志','Audit logs') }} →</router-link>
      </div>
      <div class="section-heading" v-for="(event,i) in admin.db.logs.slice(0,4)" :key="i">
        <span>{{ event.actor }} · {{ title(event.action) }}</span><time class="ops-note">{{ date(event.time) }}</time>
      </div>
    </section>
  </div>
</template>
`,
  'src/views/ConfigurableKpiPage.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import TrendChart from '../components/TrendChart.vue'
import YkSelect from '../components/YkSelect.vue'
const admin = useAdmin()
const { tr,options } = useLabels()
const channel = ref('')
const orders = computed(() => admin.db.orders.filter(o => !channel.value || o.channel === channel.value))
</script>
<template>
  <section v-if="admin.can('dashboard:view')" class="stack">
    <div class="section-heading">
      <strong>{{ tr('订单量','Orders') }} · {{ orders.length }}</strong>
      <YkSelect v-model="channel" :label="tr('渠道','Channel')" :options="options(admin.db.orders.map(o => o.channel),tr('全部渠道','All channels'))" />
    </div>
    <TrendChart :orders="orders" />
  </section>
  <el-empty v-else :description="tr('需要概览权限','Dashboard access required')" />
</template>
`,
  'src/views/ConfigurableTablePage.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr } = useLabels()
const query = ref(''), task = ref('')
const rows = computed(() => (admin.db.pages[props.pageId] ?? []).filter(r => r.title.includes(query.value)))
function add() {
  admin.saveTicket(props.pageId,{ id:'',title:task.value,owner:admin.user!.name,done:false })
  task.value = ''
}
</script>
<template>
  <section class="ops-card">
    <div class="filters">
      <el-input v-model="query" clearable :placeholder="tr('搜索任务','Search tasks')" />
      <el-input v-model.trim="task" maxlength="120" :placeholder="tr('任务名称','Task name')" @keyup.enter="add" />
      <el-button type="primary" :disabled="!task" @click="add">{{ tr('添加任务','Add task') }}</el-button>
    </div>
    <el-table :data="rows">
      <el-table-column prop="title" sortable :label="tr('任务','Task')" />
      <el-table-column prop="owner" :label="tr('负责人','Owner')" />
      <el-table-column :label="tr('完成','Done')"><template #default="{ row }">
        <el-switch :model-value="row.done" :aria-label="row.title" @change="admin.saveTicket(pageId,{...row,done:!row.done})" />
      </template></el-table-column>
    </el-table>
  </section>
</template>
`,
  'src/views/ConfigurableFormPage.vue': String.raw`<script setup lang="ts">
import { ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr,notify } = useLabels()
const content = ref(''), owner = ref(admin.user?.name ?? '')
function submit() {
  if (!content.value || !owner.value) return
  admin.saveTicket(props.pageId,{ id:'',title:content.value,owner:owner.value,done:false })
  content.value = ''
  notify()
}
</script>
<template>
  <section class="ops-card stack">
    <el-form label-position="top" @submit.prevent="submit">
      <el-form-item :label="tr('申请人','Applicant')"><el-input v-model.trim="owner" maxlength="60" /></el-form-item>
      <el-form-item :label="tr('申请内容','Request')"><el-input v-model.trim="content" type="textarea" :rows="4" maxlength="500" /></el-form-item>
      <el-button type="primary" native-type="submit" :disabled="!content || !owner">{{ tr('提交','Submit') }}</el-button>
    </el-form>
    <h2 class="ops-heading">{{ tr('提交记录','Submissions') }}</h2>
    <div v-for="item in admin.db.pages[pageId]" :key="item.id">{{ item.owner }} · {{ item.title }}</div>
  </section>
</template>
`,
  'src/views/ConfigurableNoticePage.vue': String.raw`<script setup lang="ts">
import { ref } from 'vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr } = useLabels()
const message = ref('')
function publish() {
  admin.saveTicket(props.pageId,{ id:'',title:message.value,owner:admin.user!.name,done:false })
  message.value = ''
}
</script>
<template>
  <section class="ops-card stack">
    <div v-if="admin.can('menus:manage')" class="filters">
      <el-input v-model.trim="message" maxlength="300" :placeholder="tr('公告内容','Notice text')" />
      <el-button type="primary" :disabled="!message" @click="publish">{{ tr('发布公告','Post notice') }}</el-button>
    </div>
    <el-empty v-if="!admin.db.pages[pageId]?.length" :description="tr('暂无公告','No notices')" />
    <article class="section-heading" v-for="item in admin.db.pages[pageId]" :key="item.id">
      <div><strong>{{ item.title }}</strong><div class="ops-note">{{ item.owner }}</div></div>
      <el-button :disabled="item.readers?.includes(admin.db.accountId)" @click="admin.acknowledge(pageId,item.id)">
        {{ item.readers?.includes(admin.db.accountId) ? tr('已确认','Acknowledged') : tr('确认已读','Acknowledge') }}
      </el-button>
    </article>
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
  --header: 62px;
  --ops-gutter: clamp(1rem,2.4vw,2.25rem);
  scroll-padding-top:calc(var(--header) + 1rem);
  --gap: 1.25rem;
}
html[data-density='compact'] { --gap: .85rem; }
html[data-density='spacious'] { --gap: 1.6rem; }
html[data-layout='rail'] { --side: 72px; }
html[data-layout='topnav'] { --side: 0px; }
.operations {
  padding-left:var(--side); font-variant-numeric:tabular-nums; font-size:.93rem;
  transition:padding-left var(--nav-motion);
}
.ops-navigation,.ops-card {
  background:var(--panel); backdrop-filter:var(--frost); border:1px solid var(--line);
}
.ops-header,.ops-brand,.nav-entry,.ops-profile,.section-heading,.environment,.ops-link,.filters,.pager,.legend-item {
  display:flex; align-items:center; gap:.75rem;
}
.ops-header {
  position:sticky; top:0; z-index:40; height:var(--header);
  background:color-mix(in srgb, var(--panel) 82%, transparent);
  -webkit-backdrop-filter:blur(16px) saturate(1.3);
  backdrop-filter:blur(16px) saturate(1.3);
  border-bottom:1px solid var(--line); padding-right:var(--ops-gutter);
}
.ops-header :is(.appearance-btn,.ops-avatar,.mobile-nav) { flex:none; width:34px; height:34px; }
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
  position:fixed; top:var(--header); bottom:0; left:0; width:var(--side); z-index:15;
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
.ops-header .ops-navigation {
  position:static; flex-direction:row; align-items:center; gap:4px; min-width:0;
  overflow-x:auto; scrollbar-width:thin; width:auto; padding:6px; border:0;
  background:none; backdrop-filter:none;
}
.ops-header .nav-entry { min-height:0; height:32px; padding:0 12px; font-size:.875rem; font-weight:500; white-space:nowrap; }
.ops-header .nav-entry:hover:not([aria-current]) { background:color-mix(in srgb,var(--ink) 5%,transparent); }
.ops-main {
  padding:1.15rem var(--ops-gutter) 3rem; max-width:var(--yk-content); margin:auto;
  display:grid; grid-template-columns:minmax(0,1fr); gap:var(--gap);
}
.section-heading,.pager { justify-content:space-between; }
.ops-title,.ops-heading { margin:0; line-height:1.4; font-weight:700; }
.ops-title { font-size:1.65rem; }

.ops-heading { font-size:1.06rem; }
.ops-card { min-width:0; padding:var(--gap); border-radius:calc(var(--radius) * 1.2); box-shadow:var(--shadow); }
.ops-note { font-size:.8rem; color:var(--muted); }
.ops-link { color:var(--brand); font-size:.85rem; font-weight:600; gap:.2rem; }
.pager { margin-top:var(--gap); }
.filters { flex-wrap:wrap; }
.filters .el-input { max-width:21rem; flex:1 1 12rem; }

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
.order-id { color:var(--brand); font-weight:600; overflow-wrap:anywhere; white-space:normal; text-align:left; min-height:26px; }
.order-id:hover { text-decoration:underline; }
.order-amount { display:block; }
.order-tag { color:var(--brand); padding:.3rem .6rem; border-radius:calc(var(--radius)*.65); background:var(--tint); font-size:.78rem; }
.order-tag[data-status='completed'] { background:#0db7881c; color:#057458; }
.order-tag[data-status='pending'] { background:#ffb12924; color:#985407; }
[data-mode='dark'] .order-tag[data-status='completed'] { color:#57e8c0; }
[data-mode='dark'] .order-tag[data-status='pending'] { color:#ffcf83; }
.stats,.insights { display:grid; gap:var(--gap); grid-template-columns:repeat(4,minmax(0,1fr)); }
.insights { grid-template-columns:minmax(0,1.55fr) minmax(340px,1fr); }
.kpi { --tone:var(--series0); transition:transform var(--duration) var(--ease); position:relative; }
.kpi:nth-child(2) { --tone:var(--series1); }
.kpi:nth-child(3) { --tone:var(--series2); }
.kpi:nth-child(4) { --tone:#1db883; }

.kpi:hover::after {
  content:''; position:absolute; inset:0; border-radius:inherit;
  pointer-events:none; background:radial-gradient(circle at var(--x,50%) var(--y,50%),color-mix(in srgb,var(--tone) 11%,transparent),transparent 74%);
}
.kpi-value { display:block; margin-top:.3rem; font-size:1.75rem; line-height:1.25; letter-spacing:-.03em; }
.kpi .kpi-icon { width:36px; height:36px; flex:none; border-radius:var(--radius); background:color-mix(in srgb,var(--tone) 12%,transparent); color:var(--tone); }
.donut { display:grid; align-content:center; justify-items:center; width:min(100%,10rem); justify-self:center; aspect-ratio:1; position:relative; flex:none; }
.donut-ring { position:absolute; inset:0; width:100%; transform:rotate(-90deg); }
.legend { display:grid; gap:.8rem; }
.legend-item { font-size:.85rem; gap:.5rem; }

.series-dot { width:9px; height:9px; flex:none; border-radius:50%; }
@media (max-width:1150px) {
  .stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .insights { grid-template-columns:minmax(0,1fr); }
}
@media (max-width:1000px),(max-height:500px) {
  .operations { padding-left:0; }
  .ops-header .mobile-nav { display:flex; padding:0; }
  .ops-navigation,.ops-header .ops-navigation { display:none; }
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

  .pager { flex-wrap:wrap; }
  .ops-card .order-table { font-size:.84rem; }
  .order-tag { padding:.2rem .45rem; font-size:.76rem; }
}
@media (max-width:380px) {
  .kpi .kpi-icon { display:none; }
  .ops-card { padding:.65rem; }
  .ops-main { padding-inline:.6rem; }
}

html:root {
  --el-fill-color-lighter:var(--tint);
  --el-fill-color-dark:var(--line);
  --el-disabled-bg-color:color-mix(in srgb,var(--surface) 85%,var(--ink));
  --el-disabled-text-color:var(--muted);
  --el-color-primary-light-3:color-mix(in srgb,var(--brand) 85%,var(--surface));
  --el-color-primary-light-5:color-mix(in srgb,var(--brand) 60%,var(--surface));
  --el-color-primary-light-7:color-mix(in srgb,var(--brand) 30%,var(--surface));
  --el-color-primary-light-8:var(--tint);
  --el-color-primary-dark-2:var(--fill);
}
[hidden] { display:none !important; }
.el-button--primary:not(.is-link,.is-text,.is-plain) {
  --el-button-bg-color:var(--fill); --el-button-border-color:var(--fill);
  --el-button-hover-bg-color:color-mix(in srgb,var(--fill) 90%,black);
  --el-button-hover-border-color:var(--el-button-hover-bg-color);
}
.nav-list { display:flex; flex-direction:column; gap:.38rem; min-height:0; scrollbar-width:none; }
.nav-list.scrolling { overflow-y:auto; }
.nav-list::-webkit-scrollbar { display:none; }
/* 可滚动的图标栏通过 Element Plus 的传送弹层显示提示，避免被滚动边界裁剪。 */
.nav-list.scrolling .nav-entry[data-hint]::after { content:none; }
.nav-title,.tab-label { text-overflow:ellipsis; }
.ops-brand { flex:none; }
.nav-entry { flex:none; }
.crumbs { color:var(--muted); font-size:.86rem; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.separator { padding:0 .6rem; opacity:.6; }
.identity { display:flex; align-items:center; gap:.55rem; font-weight:600; text-align:left; max-width:100%; color:var(--ink); }
.identity-role { display:block; margin-top:.24rem; color:var(--muted); font-weight:400; }
.identity .nav-title { max-width:128px; }
.top-identity { flex:none; }
.signed-out { --side:228px; }
.auth-panel { width:min(100%,440px); margin:6vh auto; padding:clamp(1.3rem,3vw,2.2rem); }
.error-code { color:var(--brand); font-size:4rem; letter-spacing:-.05em; line-height:1; }
.error { color:var(--el-color-danger); }
.stack,.pair { display:grid; gap:var(--gap); min-width:0; grid-template-columns:minmax(0,1fr); align-content:start; }
.pair { grid-template-columns:repeat(2,minmax(0,1fr)); gap:.8rem; }
.full { width:100%; }
.section-heading,.pager { flex-wrap:wrap; }
.actions,.workspace-bar,.tabs,.tab,.kpi-head,.segment { display:flex; align-items:center; gap:.55rem; }
.actions { flex-wrap:wrap; }
:is(.actions,.filters,.pair,.stack) > .el-button + .el-button { margin-left:0; }
.workspace-bar { min-width:0; border-bottom:1px solid var(--line); padding-bottom:.85rem; }
.tabs { margin-right:auto; min-width:0; overflow:auto; scrollbar-width:thin; }
.tab { flex:none; padding:3px 4px 3px .75rem; color:var(--muted); border:1px solid var(--line); border-radius:var(--radius); font-size:.84rem; background:var(--panel); }
.tab.active { color:var(--brand); background:var(--tint); border-color:color-mix(in srgb,var(--brand) 24%,transparent); }
.tab-label { overflow:hidden; max-width:13rem; white-space:nowrap; }
.ops-card:has(.yk-trigger[aria-expanded=true]) { position:relative; z-index:4; }
.tab-label:focus-visible { outline-offset:-1px; }
.filters { gap:.65rem; --select-padding:.4rem .75rem; }
.filters .yk-select { min-width:9rem; max-width:100%; }
.filters .el-input,.filters .el-button { min-height:36px; }
.matrix-row { display:grid; gap:.55rem; padding:1rem 0; border-top:1px solid var(--line); font-size:.9rem; }
.matrix-row .el-checkbox { margin-right:.5rem; white-space:normal; height:auto; min-height:30px; }
.selection { padding:.7rem; background:var(--tint); border-radius:var(--radius); margin-top:1rem; }
.order-tag[data-status='refunded'] { background:#ea53601c; color:color-mix(in srgb,#e95360 70%,var(--ink)); }
.order-tag[data-status='shipped'] { background:#009ac91c; color:color-mix(in srgb,#009ac9 55%,var(--ink)); }
.kpi { text-align:left; display:grid; gap:.25rem; white-space:normal; }
.kpi-head { font-size:.9rem; justify-content:space-between; color:var(--muted); }
.kpi-value { font-variant-numeric:tabular-nums; }
@media (hover:hover) and (prefers-reduced-motion:no-preference) {
  html:not([data-motion='reduced']) .kpi:hover {
    transform:perspective(720px) translateY(var(--lift)) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg));
  }
}
.segment { gap:.2rem; padding:3px; background:var(--paper); border-radius:var(--radius); }
.segment-option,.metric { font-weight:600; font-size:.81rem; color:var(--muted); }
.segment-option { padding:.22rem .6rem; border-radius:max(3px,calc(var(--radius) - 3px)); }
.segment-option[aria-pressed=true] { color:var(--brand); background:var(--surface); box-shadow:var(--shadow); }
.metric { display:flex; align-items:center; gap:.35rem; margin-right:.55rem; }
.metric::before { content:''; width:9px; height:9px; border-radius:50%; background:var(--series0); }
.metric + .metric::before { background:var(--series1); }
.metric[aria-pressed=true] { color:var(--ink); }
.metric[aria-pressed=false] { font-weight:400; }
.plot { display:flex; height:12rem; margin:.6rem 1.25rem 1.7rem 0; gap:1.25rem; color:var(--muted); font-size:.72rem; }
.axis { display:flex; flex-direction:column; justify-content:space-between; line-height:0; text-align:right; }
.graph { flex:1; position:relative; color:var(--series0); }
.secondary .graph { color:var(--series1); }
.trend { width:100%; height:100%; overflow:visible; }
.point { position:absolute; transform:translate(-50%,-50%); border:2px solid var(--surface); background:currentColor; width:10px; height:10px; border-radius:100%; }
.point.dense { opacity:0; }
.point.highlighted { opacity:1; box-shadow:0 0 0 4px color-mix(in srgb,currentColor 20%,transparent); }
.tick { position:absolute; top:calc(100% + .7rem); color:var(--muted); transform:translateX(-50%); white-space:nowrap; }
.hover-line { position:absolute; top:0; bottom:0; border-left:1px dashed currentColor; pointer-events:none; }
.plot-tip { position:absolute; top:10%; left:.5rem; padding:.55rem .85rem; color:var(--ink); background:var(--surface); box-shadow:var(--shadow); border:1px solid var(--line); border-radius:var(--radius); white-space:nowrap; font-size:.83rem; }
.plot-tip.flip { left:auto; right:.5rem; }
.donut-value { font-size:1.65rem; font-weight:750; line-height:1.2; }
.legend { grid-template-columns:repeat(2,minmax(0,1fr)); gap:.6rem 1rem; }
.legend-item { white-space:normal; text-align:left; }
.legend-item:hover { color:var(--brand); }
.share { margin-left:auto; font-size:.8rem; }
.funnel { width:100%; height:1.6rem; display:block; margin-top:.45rem; }
@media (width > 1000px) and (height > 500px) {
  [data-layout='rail'] .ops-profile .identity { gap:0; }
  [data-layout='rail'] .top-identity .nav-title { max-width:128px; opacity:1; }
  /* 顶栏跨过左侧导航占位，折叠动画与正文保持同步。 */
  .operations .ops-header { margin-left:calc(-1 * var(--side)); transition:margin-left var(--nav-motion); }
  [data-layout='topnav'] .ops-header { padding-inline:calc(max(0px,(100% - var(--yk-content)) / 2) + var(--ops-gutter)); }
  [data-layout='topnav'] .ops-brand { width:auto; max-width:16%; padding:0; }
  .signed-out .brand-title { max-width:160px; opacity:1; }
}
@media (max-width:1000px),(max-height:500px) {
  .ops-header .ops-brand { flex:0 1 auto; }
  .crumbs { display:none; }
}
@media (max-width:700px) {
  .pair { grid-template-columns:minmax(0,1fr); }
  .top-identity .nav-title,.top-identity .el-icon,.environment { display:none; }
  .ops-header { padding-right:.75rem; gap:.35rem; }
  .ops-header .ops-brand { margin-right:auto; }
  .filters .el-input { max-width:100%; flex-basis:100%; }
  .filters .yk-select { flex:1 1 8rem; min-width:0; }
  .kpi .ops-note { font-size:.73rem; }
  .plot { height:10rem; font-size:.65rem; margin-right:.8rem; gap:1rem; }
  .pager { justify-content:center; }
  .workspace-bar { gap:.15rem; }
}
@media (max-width:420px) {
  .ops-header .brand-title { font-size:1rem; }
  .legend { grid-template-columns:1fr; }
  .kpi .kpi-icon { display:none; }
  .kpi-value { font-size:1.22rem; }
  .tick:nth-of-type(even):not(:last-of-type) { display:none; }
}
`,
  'README.md': String.raw`# 运营工作台

使用 pnpm install 安装，pnpm dev 启动，pnpm build 执行严格类型检查和 Vite 构建。公开配置位于 src/template-config.json，不要写入密钥。

## 入口与数据

- src/main.ts 注册 Pinia、Element Plus、路由和权限指令。App.vue 管理外观、身份和导航，layouts/AdminLayout.vue 管理标签和按页缓存。
- src/stores/admin.ts 维护工作区。本地存储按路径、应用名和接口模式隔离。首次进入为超级管理员，可切换身份或退出后用已启用账户邮箱及至少 6 位测试字符登录。请勿使用真实密码。超级管理员可在设置或菜单页重置本机数据。
- src/router/index.ts 只注册当前身份允许的页面。菜单隐藏保留直达能力。更改角色权限会更新路由和操作；删除角色前请转移成员。新增页面后在角色矩阵中勾选对应权限。内置视图还会校验其基础权限。KPI 页读取概览数据，表格、表单和公告按菜单 ID 保存记录。
- mock 使用本地订单。订单可收款、发货、完成或退款。模板允许导出并具有 orders:export 时，CSV 导出当前选择或全部筛选结果。
- live 通过 src/api/operations.ts 匿名读取 GET /operations。返回 orders 数组（唯一 id、customer、数值 amount、status，可选 channel 和 ISO 时间 createdAt）和 users 客户数组（id、name、email）。客户与管理账户分开。接口订单只读，趋势只统计有时间的订单。净收入排除待处理和已退款订单。
- 侧栏右边缘可切换 72px 图标栏。右上角外观面板可切换主题、布局、语言与动效，偏好独立保存。

## 上线前

身份切换、格式校验、前端权限和最近 500 条本地审计记录仅用于演示。请替换为服务端登录、会话、授权、审计以及订单写入接口，移除演示身份入口。请勿将敏感数据写入本地存储。
`,
};
