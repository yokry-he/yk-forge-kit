import { spaAppearance } from './spa-appearance.js';

export const files: Record<string, string> = {
  "index.html": "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n  <head>\n    <meta charset=\"UTF-8\" />\n    <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n    <title>运营工作台</title>\n    <script>\n      (function () {\n        try {\n          var s = JSON.parse(localStorage.getItem('yk-theme-i18n') || '{}') || {};\n          var n = s.contentWidthPct;\n          var pct = typeof n === 'number' && isFinite(n) ? Math.min(100, Math.max(60, Math.round(n)))\n            : s.width === 'centered' ? 85 : 100;\n          document.documentElement.style.setProperty('--yk-content-pct', pct + '%');\n          var h = s.headerWidthPct;\n          var hpct = typeof h === 'number' && isFinite(h) ? Math.min(100, Math.max(60, Math.round(h))) : 100;\n          document.documentElement.style.setProperty('--yk-header-pct', hpct + '%');\n        } catch (e) {}\n      })();\n    </script>\n  </head>\n  <body>\n    <div id=\"app\"></div>\n    <script type=\"module\" src=\"/src/main.ts\"></script>\n  </body>\n</html>\n",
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
  'src/composables/useNavEdge.ts': String.raw`import { ref } from 'vue'
import config from '../template-config.json'
import { useAdmin } from '../stores/admin'

const key = ['ops:nav-edge',location.pathname,config.name,config.mode].join(':')
const inset = 12

export function useNavEdge(toggle:() => void) {
  const admin = useAdmin()
  const ratio = ref(.06)
  try {
    const raw = localStorage.getItem(key)
    if (raw !== null) {
      const saved = Number(raw)
      if (raw.trim() && saved >= 0 && saved <= 1) ratio.value = saved
      else admin.storageError = true
    }
  } catch { admin.storageError = true }

  const dragging = ref(false)
  let start: { id:number; x:number; y:number; ratio:number } | undefined
  let moved = false
  function down(event:PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || start) return
    const button = event.currentTarget as HTMLElement
    button.setPointerCapture(event.pointerId)
    start = { id:event.pointerId, x:event.clientX, y:event.clientY, ratio:ratio.value }
    moved = false
  }
  function move(event:PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    const dy = event.clientY - start.y
    if (!moved && Math.hypot(event.clientX - start.x,dy) <= 4) return
    moved = true
    dragging.value = true
    const button = event.currentTarget as HTMLElement
    const travel = (button.offsetParent?.clientHeight ?? 0) - button.offsetHeight - 2 * inset
    if (travel > 0) ratio.value = Math.min(1,Math.max(0,start.ratio + dy / travel))
  }
  function up(event:PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    move(event)
    start = undefined
    dragging.value = false
    if (!moved) return
    try { localStorage.setItem(key,String(ratio.value)) }
    catch { admin.storageError = true }
  }
  function cancel(event:PointerEvent) {
    if (!start || event.pointerId !== start.id) return
    ratio.value = start.ratio
    start = undefined
    dragging.value = false
    moved = true
  }
  function click(event:MouseEvent) {
    // 捕获指针后，拖动结束也可能产生 click。键盘和辅助技术激活的 detail 为 0。
    if (!moved || event.detail === 0) toggle()
  }
  return { ratio, inset, dragging, down, move, up, cancel, click }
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
import { useNavEdge } from './composables/useNavEdge'
import { useAppearanceRuntime } from './composables/useAppearance'
import { useLabels } from './composables/useLabels'
import { mock, useAdmin } from './stores/admin'
import { icons } from './domain'

useAppearanceRuntime()
const admin = useAdmin()
const route = useRoute()
const { tr,en,state,title,workspace } = useLabels()
const mobile = ref(false)
const rail = computed(() => state.value.layout === 'rail')
const edge = useNavEdge(() => { state.value.layout = rail.value ? 'sidebar' : 'rail' })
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
        <el-button class="nav-edge-toggle" circle :class="{ dragging:edge.dragging.value }"
          :style="{ '--edge-ratio':edge.ratio.value, '--edge-inset':edge.inset + 'px' }"
          @pointerdown="edge.down" @pointermove="edge.move" @pointerup="edge.up"
          @pointercancel="edge.cancel" @lostpointercapture="edge.cancel" @click="edge.click"
          :aria-label="rail ? tr('展开导航','Expand navigation') : tr('折叠导航','Collapse navigation')"
          :aria-expanded="!rail">
          <svg class="nav-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" stroke-width="1.8"
              stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </el-button>
        <span v-if="!rail" class="nav-caption">{{ tr('工作空间', 'Workspace') }}</span>
        <div class="nav-list">
          <!-- 将提示传送到滚动区外，保留链接原生的 Enter 跳转。 -->
          <el-tooltip v-for="item in nav" :key="item.path" :content="item.title" :disabled="!rail"
            :trigger="['hover','focus']" :trigger-keys="[]" placement="right" :offset="32" :show-after="80">
            <router-link class="nav-entry" :to="item.path" :aria-label="item.title">
              <el-icon class="nav-icon" :size="19"><component :is="item.icon" /></el-icon>
              <span class="nav-title">{{ item.title }}</span>
            </router-link>
          </el-tooltip>
        </div>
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
const admin = useAdmin()
const { title,tr,roleName } = useLabels()
function choose(id: string) {
  if (id === 'logout') admin.signOut()
  else admin.signIn(id)
}
</script>
<template>
  <div class="top-identity">
    <el-dropdown trigger="click" :max-height="360" @command="choose">
      <button class="identity" :aria-label="tr('切换身份','Switch identity') + ' · ' + title(admin.role)">
        <span class="ops-avatar">{{ admin.user?.name.slice(0,2).toUpperCase() }}</span>
        <span class="nav-title">{{ title(admin.role) }}</span>
        <el-icon><ArrowDown /></el-icon>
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
import config from '../template-config.json'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import TabsView from '../components/TabsView.vue'

const admin = useAdmin()
const route = useRoute()
const router = useRouter()
const { title,tr,label } = useLabels()
const versions = ref<Record<string,number>>({})
const current = computed(() => admin.permitted.find(m => m.path === route.path))
const listPage = computed(() => current.value &&
  ['OrdersView','UsersView','RolesView','AuditView'].includes(current.value.component))

// 菜单路径可编辑，按身份和菜单 ID 保存固定项，恢复时仍以当前权限为准。
const pinKey = ['ops:pins',location.pathname,config.name,config.mode,admin.db.accountId].join(':')
function restorePins(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(pinKey) ?? '[]')
    if (Array.isArray(ids) && ids.every(id => typeof id === 'string')) return [...new Set<string>(ids)]
    admin.storageError = true
  } catch { admin.storageError = true }
  return []
}
const pins = ref(restorePins())
const opened = ref([...pins.value])
const tabs = computed(() => {
  const entries = opened.value.flatMap(id => admin.permitted.filter(m => m.id === id))
  return entries.sort((a,b) => Number(pins.value.includes(b.id)) - Number(pins.value.includes(a.id)))
})
watch([current, () => admin.permitted], () => {
  const next = opened.value.filter(id => admin.permitted.some(m => m.id === id))
  if (current.value && !next.includes(current.value.id)) next.push(current.value.id)
  opened.value = next
}, { immediate:true })

function togglePin(id: string) {
  pins.value = pins.value.includes(id) ? pins.value.filter(key => key !== id) : [...pins.value,id]
  try { localStorage.setItem(pinKey,JSON.stringify(pins.value)) }
  catch { admin.storageError = true }
}
function close(ids: string[], destination?: string) {
  const before = tabs.value
  const keep = before.filter(tab => pins.value.includes(tab.id) || !ids.includes(tab.id))
  if (!keep.length && !destination) return
  opened.value = keep.map(tab => tab.id)
  if (destination) void router.push(destination)
  else if (!keep.some(tab => tab.path === route.path)) {
    const index = before.findIndex(tab => tab.path === route.path)
    const previous = before.slice(0,index).reverse().find(tab => keep.includes(tab))
    void router.push(previous?.path ?? keep[0]?.path ?? admin.home)
  }
}
async function refresh(path: string) {
  if (route.path !== path) await router.push(path)
  if (route.path !== path || !current.value) return
  versions.value[path] = (versions.value[path] ?? 0) + 1
  if (['DashboardView','OrdersView'].includes(current.value.component)) void admin.load()
}
</script>
<template>
  <TabsView :tabs="tabs" :pins="pins" :home="admin.home" @close="close" @pin="togglePin" @refresh="refresh" />
  <el-alert v-if="admin.error" type="error" :closable="false">
    {{ ['接口数据格式无效','接口地址无效'].includes(admin.error) ? label(admin.error) : tr('接口请求失败','Request failed') }}
    <el-button @click="admin.load">{{ tr('重试','Retry') }}</el-button>
  </el-alert>
  <el-skeleton v-if="admin.busy && !listPage" animated :rows="3" />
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
  'src/components/dataTable.ts': String.raw`export type Option = [string,string]
export type Criteria = Record<string,string>
export interface Field {
  key:string
  label:string
  type:'text' | 'select' | 'number-range' | 'date-range'
  options?:Option[]
  placeholder?:string
}
export interface Filter<T> extends Field { value:(row:T) => string | number }
export type ColumnKind = 'text' | 'time' | 'number' | 'status' | 'switch' | 'selection' | 'index' | 'expand' | 'icon' | 'avatar' | 'actions'
export interface Column<T> {
  key:string
  kind?:ColumnKind
  label:string
  width:number
  compactWidth?:number
  value?:(row:T) => string | number
  sortable?:boolean
  filterable?:boolean
  options?:Option[]
  hidden?:boolean
}
// 金额、计数和百分比统一使用 number，订单号等标识即使全是数字也按文本展示。
export function columnPresentation({ key,kind }:Pick<Column<unknown>,'key'|'kind'>) {
  const type = kind ?? (key === 'actions' ? 'actions' : 'text')
  const actions = type === 'actions'
  const align = type === 'number' ? 'right' : actions || type === 'time' || type === 'text' ? 'left' : 'center'
  return { align,tabular:type === 'number' || type === 'time',actions }
}

export function scrollEdges({ scrollLeft,scrollWidth,clientWidth }:Pick<HTMLElement,'scrollLeft'|'scrollWidth'|'clientWidth'>) {
  // scrollLeft 可含小数，宽度则按整像素取整，避免滚到尽头仍残留阴影。
  const max = scrollWidth - clientWidth
  return { left:max > 0 && scrollLeft > 0.5,right:max > 0 && max - scrollLeft > 0.5 }
}

export interface RowAction {
  key:string
  label:string
  kind?:'view' | 'workflow' | 'danger'
  permission?:string
  visible?:boolean
  disabled?:boolean
  confirm?:string
  run:() => void
}
export function visibleActions(actions:RowAction[], can:(code:string) => boolean) {
  const rank = { view:0,workflow:1,danger:2 }
  return actions.filter(a => a.visible !== false && (!a.permission || can(a.permission)))
    .sort((a,b) => rank[a.kind ?? 'workflow'] - rank[b.kind ?? 'workflow'])
}

export interface Preference {
  fixedAction:boolean
  key:string
  visible:boolean
  pin:'' | 'left' | 'right'
}

export const contains = (value:string | number, query:string) =>
  String(value).toLowerCase().includes(query.trim().toLowerCase())

// 区间上限使用独立的 .end 键。日期按用户所在时区的自然日计算，包含首尾两天。
export function matches<T>(row:T, filter:Filter<T>, criteria:Criteria) {
  const start = criteria[filter.key]?.trim()
  const end = criteria[filter.key + '.end']
  if (!start && !end) return true
  const value = filter.value(row)
  if (filter.type === 'select') return value === start
  if (filter.type === 'text') return contains(value,start)
  if (filter.type === 'number-range')
    return (!start || Number(value) >= Number(start)) && (!end || Number(value) <= Number(end))
  const time = new Date(value).getTime()
  const until = new Date(end + 'T00:00:00')
  until.setDate(until.getDate() + 1)
  return (!start || time >= Date.parse(start + 'T00:00:00')) && (!end || time < until.getTime())
}

export function preferences<T>(columns:Column<T>[], saved:unknown = []) {
  // 操作列始终排在其他固定列之后。只恢复它的显隐，忽略旧版本保存的顺序和固定方向。
  const defaults = columns.map<Preference>(c => {
    const fixedAction = columnPresentation(c).actions
    return { key:c.key, visible:!c.hidden, pin:fixedAction ? 'right' : '', fixedAction }
  })
  const pending = new Map(defaults.map(c => [c.key,c]))
  const result:Preference[] = []
  for (const item of Array.isArray(saved) ? saved : []) {
    const pref = pending.get(item?.key)
    if (!pref || typeof item.visible !== 'boolean' || !['','left','right'].includes(item.pin)) continue
    result.push({ ...pref,visible:item.visible,pin:pref.fixedAction ? 'right' : item.pin })
    pending.delete(pref.key)
  }
  result.push(...pending.values())
  const restored = result.some(c => c.visible) ? result : defaults
  return restored.sort((a,b) => Number(a.fixedAction) - Number(b.fixedAction))
}
`,
  'src/composables/useActionWidth.ts': String.raw`import { ref, watch, type Ref } from 'vue'

// 表头和按钮组均按 max-content 布局，避免把单元格当前的剩余空间算进内容宽度。
function measureActionWidth(items:HTMLElement[]) {
  let widest = 0
  for (const item of items) {
    const content = item.offsetWidth
    if (!content || !item.parentElement) continue
    const cell = getComputedStyle(item.parentElement)
    widest = Math.max(widest,content + parseFloat(cell.paddingLeft) + parseFloat(cell.paddingRight))
  }
  return widest ? Math.ceil(widest) + 2 : undefined
}

export function useActionWidth(root:Ref<HTMLElement | undefined>) {
  const width = ref<number>()
  watch(root,(table,_,cleanup) => {
    if (!table) return
    let items:HTMLElement[] = []
    const measure = () => { width.value = measureActionWidth(items) }
    const sizes = new ResizeObserver(measure)
    // 翻页、刷新和权限变化都可能替换整组按钮，空表只保留表头作为下限。
    const observeItems = () => {
      sizes.disconnect()
      sizes.observe(table)
      items = Array.from(table.querySelectorAll<HTMLElement>('.yk-action-heading,.yk-row-actions'))
      items.forEach(item => sizes.observe(item))
      measure()
    }
    const changes = new MutationObserver(observeItems)
    changes.observe(table,{ childList:true,subtree:true })
    observeItems()
    document.fonts.addEventListener('loadingdone',measure)
    cleanup(() => {
      sizes.disconnect()
      changes.disconnect()
      document.fonts.removeEventListener('loadingdone',measure)
    })
  },{ flush:'post' })
  return width
}
`,
  'src/components/YkPopover.vue': String.raw`<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ anchor: HTMLElement | { x:number; y:number }; align?:'start'|'end'; arrow?:boolean }>()
const emit = defineEmits<{ close:[] }>()
const panel = ref<HTMLElement>()
const origin = props.anchor instanceof HTMLElement ? props.anchor : document.activeElement

// 面板靠近卡片边缘时向内平移，箭头仍以按钮中心为基准。定位时不读取入场动画的缩放尺寸。
function arrowPosition(rect:DOMRect,width:number,height:number,right:number,radius:number) {
  const center = rect.left + rect.width / 2
  // 箭头在圆角内侧还需 8px，另留边框与宽度取整余量。窄屏优先缩小面板右间距，避免箭头被 clamp 推偏。
  const gap = Math.max(0,Math.min(10,right - center - radius - 10))
  const left = Math.max(10,Math.min(center - width / 2,right - width - gap))
  const below = rect.bottom + 11, above = rect.top - height - 11
  const flip = below + height > innerHeight - 10 && above >= 10
  const top = Math.max(10,Math.min(flip ? above : below,innerHeight - height - 10))
  return { left,top,x:center - left,side:flip ? 'top' : 'bottom' }
}
function position() {
  const box = panel.value
  if (!box) return
  const anchor = props.anchor
  const viewport = document.documentElement.clientWidth
  if (props.arrow && anchor instanceof HTMLElement) {
    const edge = anchor.closest('.ops-card')?.getBoundingClientRect().right ?? viewport
    const right = Math.min(viewport,edge)
    box.style.maxWidth = Math.max(0,right - 20) + 'px'
    const radius = parseFloat(getComputedStyle(box).borderTopRightRadius)
    const pos = arrowPosition(anchor.getBoundingClientRect(),box.offsetWidth,box.offsetHeight,right,radius)
    box.style.left = pos.left + 'px'
    box.style.top = pos.top + 'px'
    box.style.setProperty('--arrow-x',pos.x - box.clientLeft + 'px')
    box.dataset.side = pos.side
    return
  }
  const rect = anchor instanceof HTMLElement ? anchor.getBoundingClientRect() : anchor
  const end = props.align === 'end' && rect instanceof DOMRect
  const clamp = (n:number, max:number) => Math.max(10,Math.min(n,max - 10))
  // 直接定位右边缘，避免字号缩放时 offsetWidth 取整造成偏移。窄屏只向左收窄。
  const right = end ? Math.min(rect.right,viewport - 10) : 0
  box.style.maxWidth = end ? Math.max(0,right - 10) + 'px' : ''
  box.style.right = end ? viewport - right + 'px' : ''
  box.style.left = end ? '' : clamp(rect.x,innerWidth - box.offsetWidth) + 'px'
  const y = rect instanceof DOMRect ? rect.bottom + 6 : rect.y
  const above = (rect instanceof DOMRect ? rect.top - 6 : y) - box.offsetHeight
  box.style.top = clamp(y + box.offsetHeight > innerHeight - 10 && above >= 10 ? above : y,innerHeight - box.offsetHeight) + 'px'
}
function outside(e:PointerEvent) {
  if (panel.value?.contains(e.target as Node)) return
  if (props.anchor instanceof HTMLElement && props.anchor.contains(e.target as Node)) return
  emit('close')
}
function escape(e:KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  e.preventDefault()
  e.stopPropagation()
  emit('close')
  if (origin instanceof HTMLElement) origin.focus({ preventScroll:true })
}
const observer = new ResizeObserver(position)
watch([() => props.anchor,() => props.align],position,{ flush:'post' })
onMounted(() => {
  position()
  observer.observe(panel.value!)
  if ((props.align === 'end' || props.arrow) && props.anchor instanceof HTMLElement) {
    // 侧栏过渡时，已达到最大宽度的工具栏仍会平移，需同时观察外层内容宽度。
    const workspace = props.anchor.closest('.operations')
    if (workspace) observer.observe(workspace)
    observer.observe(props.anchor.closest('.yk-toolbar') ?? props.anchor)
    const card = props.anchor.closest('.ops-card')
    if (props.arrow && card) observer.observe(card)
  }
  panel.value!.focus({ preventScroll:true })
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',escape)
  window.addEventListener('resize',position)
  window.addEventListener('scroll',position,true)
})
onBeforeUnmount(() => {
  observer.disconnect()
  document.removeEventListener('pointerdown',outside,true)
  document.removeEventListener('keydown',escape)
  window.removeEventListener('resize',position)
  window.removeEventListener('scroll',position,true)
})
defineOptions({ inheritAttrs:false })
</script>
<template>
  <Teleport to="body">
    <div ref="panel" class="yk-popover" tabindex="-1" v-bind="$attrs"><slot /></div>
  </Teleport>
</template>
`,
  'src/components/YkRowActions.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, onDeactivated, ref, shallowRef, watch } from 'vue'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import { visibleActions, type RowAction } from './dataTable'
import YkPopover from './YkPopover.vue'

const props = defineProps<{ actions:RowAction[] }>()
const { tr } = useLabels()
const { can } = usePermission()
const visible = computed(() => visibleActions(props.actions,can))
const inlineLimit = 3
const inline = computed(() => visible.value.slice(0,inlineLimit))
const overflow = computed(() => visible.value.slice(inlineLimit))
const more = computed(() => tr('更多操作','More actions'))
const menu = ref<HTMLElement>()
// 确认态只记录键，执行时取当前仍有权限的操作。菜单内确认沿用“更多”作为定位和焦点锚点。
const pop = shallowRef<{ anchor:HTMLElement; confirmKey?:string }>()
const pending = computed(() => visible.value.find(a => a.key === pop.value?.confirmKey && !a.disabled))
function close(restore = false) {
  const anchor = pop.value?.anchor
  pop.value = undefined
  if (restore) anchor?.focus({ preventScroll:true })
}
watch(visible,() => {
  if (!pop.value) return
  const confirming = pop.value.confirmKey !== undefined
  if (confirming ? !pending.value : !overflow.value.length) close()
})
onDeactivated(() => close())
function activate(action:RowAction,event:MouseEvent) {
  if (action.disabled) return
  if (action.kind === 'danger' || action.confirm) {
    if (pop.value?.confirmKey === action.key) return close(true)
    pop.value = { anchor:pop.value?.anchor ?? event.currentTarget as HTMLElement,confirmKey:action.key }
  } else {
    close(true)
    action.run()
  }
}
function confirm() {
  const action = pending.value
  close(true)
  action?.run()
}
function focusItem(key:string) {
  const items = Array.from(menu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])
  if (!items.length) return
  const current = items.indexOf(document.activeElement as HTMLElement)
  const index = key === 'Home' ? 0 : key === 'End' ? items.length - 1 : current + (key === 'ArrowDown' ? 1 : -1)
  items[(index + items.length) % items.length]?.focus()
}
function toggle(event:Event,last = false) {
  if (pop.value) return close(true)
  pop.value = { anchor:event.currentTarget as HTMLElement }
  nextTick(() => focusItem(last ? 'End' : 'Home'))
}
</script>
<template>
  <div v-if="visible.length" class="yk-row-actions">
    <el-button v-for="a in inline" :key="a.key" link class="yk-action" :disabled="a.disabled"
      :type="a.kind === 'danger' ? 'danger' : 'primary'" @click="activate(a,$event)">{{ a.label }}</el-button>
    <el-button v-if="overflow.length" link type="primary" class="yk-action yk-more" aria-haspopup="menu"
      :aria-label="more" :aria-expanded="!!pop && !pending" @click="toggle($event)"
      @keydown.down.prevent="toggle($event)" @keydown.up.prevent="toggle($event,true)">···</el-button>
    <YkPopover v-if="pop && pending" arrow :anchor="pop.anchor" role="dialog" :aria-label="tr('确认操作','Confirm action')"
      class="yk-confirm" @close="close()" @focusout="$event.relatedTarget && !$event.currentTarget.contains($event.relatedTarget) && close()">
      {{ pending.confirm || tr('确认执行','Confirm ') + pending.label + '?' }}
      <div class="actions yk-panel-actions">
        <el-button size="small" @click="close(true)">{{ tr('取消','Cancel') }}</el-button>
        <el-button size="small" :type="pending.kind === 'danger' ? 'danger' : 'primary'" @click="confirm">{{ tr('确认','Confirm') }}</el-button>
      </div>
    </YkPopover>
    <YkPopover v-else-if="pop" :anchor="pop.anchor" @close="close()" @keydown.tab="close(true)">
      <div ref="menu" role="menu" :aria-label="more" class="yk-action-menu"
        @keydown.down.prevent="focusItem('ArrowDown')" @keydown.up.prevent="focusItem('ArrowUp')"
        @keydown.home.prevent="focusItem('Home')" @keydown.end.prevent="focusItem('End')">
        <el-button v-for="a in overflow" :key="a.key" text role="menuitem" tabindex="-1" class="yk-action"
          :type="a.kind === 'danger' ? 'danger' : 'default'" :disabled="a.disabled" @click="activate(a,$event)">
          {{ a.label }}
        </el-button>
      </div>
    </YkPopover>
  </div>
</template>
`,
  'src/components/YkQueryFields.vue': String.raw`<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch, watchPostEffect } from 'vue'
import { Search } from '@element-plus/icons-vue'
import { useLabels } from '../composables/useLabels'
import type { Field, Criteria, Option } from './dataTable'
import YkSelect from './YkSelect.vue'

const props = defineProps<{ fields:Field[]; columns:number; visibleCount:number }>()
const draft = defineModel<Criteria>({ required:true })
const { tr } = useLabels()
const narrow = matchMedia('(max-width: 680px)')
const singleMonth = ref(narrow.matches)
type CalendarPosition = {
  placement:'bottom' | 'bottom-start' | 'bottom-end'
  fallback:('top' | 'top-start' | 'top-end')[]
}
// 保留网格列的亚像素坐标。仅在贴边后仍越界时，允许 Popper 将面板移回视口。
const calendarOptions = { modifiers:[
  { name:'computeStyles', options:{ roundOffsets:false } },
  { name:'preventOverflow', options:{ padding:0, altAxis:false } }
] }
const dateFields = ref<HTMLElement[]>([])
const positions = ref(new Map<string,CalendarPosition>())
function calendarPosition(rect:DOMRect,width:number):CalendarPosition {
  const center = rect.left + rect.width / 2, pad = 16
  if (center + width / 2 > window.innerWidth - pad) return { placement:'bottom-end', fallback:['top-end'] }
  if (center - width / 2 < pad) return { placement:'bottom-start', fallback:['top-start'] }
  return { placement:'bottom', fallback:['top'] }
}
function positionCalendars() {
  if (!dateFields.value.length) return
  // 各字段共享同一种面板宽度，但输入框可能分布在不同列。隐藏面板的宽度为零。
  const panel = Array.from(document.querySelectorAll<HTMLElement>('.yk-date-popper')).find(el => el.offsetWidth)
  const width = panel?.offsetWidth || (singleMonth.value ? 330 : 646)
  for (const field of dateFields.value) {
    const rect = field.querySelector('.yk-dates')?.getBoundingClientRect()
    if (rect?.width && field.dataset.key) positions.value.set(field.dataset.key,calendarPosition(rect,width))
  }
}
function resizeCalendar() {
  singleMonth.value = narrow.matches
  nextTick(positionCalendars)
}
watch(() => props.visibleCount,positionCalendars,{ flush:'post' })
// 侧栏过渡期间网格可能在窗口 resize 事件之后换行。
watchPostEffect(cleanup => {
  const observer = new ResizeObserver(positionCalendars)
  dateFields.value.forEach(field => observer.observe(field))
  cleanup(() => observer.disconnect())
})
window.addEventListener('resize',resizeCalendar)
onBeforeUnmount(() => window.removeEventListener('resize',resizeCalendar))

function options(field:Field):Option[] {
  const current = draft.value[field.key]
  const list = field.options ?? []
  const items:Option[] = [['',field.placeholder ?? tr('全部' + field.label,field.label)], ...list]
  if (current && !list.some(([value]) => value === current)) items.push([current,current])
  return items
}
function dateRange(key:string):[string,string] | undefined {
  const start = draft.value[key], end = draft.value[key + '.end']
  return start && end ? [start,end] : undefined
}
function setDates(key:string,range:string[] | null) {
  draft.value[key] = range?.[0] ?? ''
  draft.value[key + '.end'] = range?.[1] ?? ''
}
</script>
<template>
  <div class="yk-fields" :style="{ '--columns':columns }"
    :class="{ 'yk-full-rows':visibleCount % columns === 0,'yk-full-pairs':visibleCount % 2 === 0 }">
    <div v-for="(field,index) in fields" v-show="index < visibleCount" :key="field.key" class="yk-field">
      <span class="yk-field-label">{{ field.label }}</span>
      <YkSelect v-if="field.type === 'select'" :label="field.label" :options="options(field)"
        :model-value="draft[field.key] || ''" @update:model-value="draft[field.key] = $event" />
      <el-input v-else-if="field.type === 'text'" v-model="draft[field.key]" :aria-label="field.label"
        :placeholder="field.placeholder ?? field.label" clearable :prefix-icon="Search" />
      <div v-else-if="field.type === 'date-range'" ref="dateFields" :data-key="field.key"
        @pointerdown.capture="positionCalendars" @focusin.capture="positionCalendars">
        <el-date-picker class="yk-dates" type="daterange" :placement="positions.get(field.key)?.placement ?? 'bottom'"
          :fallback-placements="positions.get(field.key)?.fallback ?? ['top']" :popper-options="calendarOptions"
          @visible-change="$event && positionCalendars()"
          value-format="YYYY-MM-DD" range-separator="–" popper-class="yk-date-popper" :single-panel="singleMonth"
          :start-placeholder="tr('开始日期','Start date')" :end-placeholder="tr('结束日期','End date')"
          :aria-label="field.label" :model-value="dateRange(field.key)" @update:model-value="setDates(field.key,$event)" />
      </div>
      <div v-else class="yk-range">
        <el-input v-model="draft[field.key]" type="number"
          :aria-label="field.label + tr('下限',' from')" :placeholder="tr('最小','Min')" step="any" />
        <span>–</span>
        <el-input v-model="draft[field.key + '.end']" type="number"
          :aria-label="field.label + tr('上限',' to')" :placeholder="tr('最大','Max')" step="any" />
      </div>
    </div>
    <slot />
  </div>
</template>
`,
  'src/components/YkQueryBar.vue': String.raw`<script setup lang="ts">
import { computed, onDeactivated, ref, watch } from 'vue'
import { ArrowDown, Search } from '@element-plus/icons-vue'
import { useLabels } from '../composables/useLabels'
import type { Criteria, Field } from './dataTable'
import YkQueryFields from './YkQueryFields.vue'

const props = defineProps<{
  filters:Field[]; defaultVisibleCount:number; columnsPerRow:number; expandMode:'popover'|'inline'
}>()
const applied = defineModel<Criteria>({ required:true })
const emit = defineEmits<{ reset:[] }>()
const { tr } = useLabels()
const draft = ref({ ...applied.value })
const form = ref<HTMLFormElement>()
const rowHeight = ref(0)
const trigger = ref<HTMLElement>()
const expanded = ref(false)
const toggleLabel = computed(() => expanded.value ? tr('收起筛选','Collapse filters') : tr('更多筛选','More filters'))
const extra = computed(() => props.filters.slice(props.defaultVisibleCount))
const floating = computed(() => props.expandMode === 'popover' && extra.value.length > 0)
const active = computed(() => props.filters.filter(f => applied.value[f.key]?.trim() || applied.value[f.key + '.end']))
const count = computed(() => active.value.filter(f => extra.value.includes(f)).length)
watch(applied,value => { draft.value = { ...value }; expanded.value = false })
onDeactivated(() => { expanded.value = false })
// 收起时测量整个网格（窄屏可能有多行），展开期间冻结占位高度，避免推开工具栏。
watch(() => floating.value && !expanded.value && form.value,(row,_,cleanup) => {
  if (!row) return
  const measure = () => { rowHeight.value = row.getBoundingClientRect().height }
  const observer = new ResizeObserver(measure)
  measure()
  observer.observe(row)
  cleanup(() => observer.disconnect())
},{ flush:'post' })

watch(() => floating.value && expanded.value,(open,_,cleanup) => {
  if (!open) return
  function outside(event:PointerEvent) {
    const target = event.target
    if (target instanceof Element && (form.value?.contains(target) || target.closest('.yk-date-popper'))) return
    expanded.value = false
  }
  function escape(event:KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    expanded.value = false
    trigger.value?.focus({ preventScroll:true })
  }
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',escape)
  cleanup(() => {
    document.removeEventListener('pointerdown',outside,true)
    document.removeEventListener('keydown',escape)
  })
})
function toggle(event:MouseEvent) {
  trigger.value = event.currentTarget as HTMLElement
  expanded.value = !expanded.value
}
function remove(key:string) {
  const next = { ...applied.value }
  delete next[key]
  delete next[key + '.end']
  applied.value = next
}
function describe(field:Field) {
  const start = applied.value[field.key]
  const end = applied.value[field.key + '.end']
  if (field.type.endsWith('-range')) return (start || '…') + ' – ' + (end || '…')
  return field.options?.find(([key]) => key === start)?.[1] ?? start
}
</script>
<template>
  <div class="yk-query" :style="{ paddingTop:floating ? rowHeight + 'px' : undefined }">
    <form ref="form" class="yk-query-form" :class="{ 'yk-floating':floating,'yk-filter-panel':floating && expanded }"
      @submit.prevent="applied = { ...draft }">
      <YkQueryFields v-model="draft" :fields="filters" :columns="columnsPerRow"
        :visible-count="expanded ? filters.length : Math.min(defaultVisibleCount,filters.length)">
        <div class="actions yk-query-actions">
          <el-button type="primary" :icon="Search" native-type="submit">{{ tr('查询','Search') }}</el-button>
          <el-button @click="emit('reset')">{{ tr('重置','Reset') }}</el-button>
          <el-button v-if="extra.length" class="yk-filter-toggle" circle :class="{ 'has-filters':count }"
            :title="toggleLabel" :aria-label="toggleLabel" :aria-expanded="expanded" @click="toggle">
            <el-icon class="yk-filter-chevron" :size="16" aria-hidden="true"><ArrowDown /></el-icon>
            <b class="yk-badge" v-if="count">+{{ count }}</b>
          </el-button>
        </div>
      </YkQueryFields>
    </form>
    <div v-if="active.length || $slots.chips" class="actions yk-chips">
      <el-tag v-for="field in active" :key="field.key" closable @close="remove(field.key)">
        {{ field.label }} · {{ describe(field) }}
      </el-tag>
      <slot name="chips" />
    </div>
  </div>
</template>
`,
  'src/components/YkColumnFilter.vue': String.raw`<script setup lang="ts">
import { ref, onDeactivated } from 'vue'
import { useLabels } from '../composables/useLabels'
import type { Option } from './dataTable'
import YkPopover from './YkPopover.vue'

const props = defineProps<{ label:string; options?:Option[] }>()
const active = defineModel<string[]>({ required:true })
const { tr } = useLabels()
const anchor = ref<HTMLElement>()
const values = ref<string[]>([])
const keyword = ref('')
function toggle(event:MouseEvent) {
  values.value = [...active.value]
  keyword.value = active.value[0] ?? ''
  anchor.value = anchor.value ? undefined : event.currentTarget as HTMLElement
}
function apply(reset = false) {
  active.value = reset ? [] : props.options ? values.value : [keyword.value.trim()].filter(Boolean)
  anchor.value = undefined
}
onDeactivated(() => { anchor.value = undefined })
</script>
<template>
  <button class="yk-funnel" :class="{ highlighted:active.length }" :aria-label="tr('筛选','Filter ') + label"
    :aria-expanded="!!anchor" @click.stop="toggle">
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true">
      <path d="M2 3h16l-6.4 7.5v5L8.4 17v-6.5Z" />
    </svg>
  </button>
  <YkPopover v-if="anchor" class="yk-column-panel" :anchor="anchor" @close="anchor = undefined" role="dialog" :aria-label="label">
    <form @submit.prevent="apply()">
      <strong>{{ label }}</strong>
      <el-checkbox-group class="yk-enum" v-if="options" v-model="values">
        <el-checkbox v-for="[value,text] in options" :key="value" :value="value">{{ text }}</el-checkbox>
      </el-checkbox-group>
      <el-input v-else v-model="keyword" clearable :aria-label="label" :placeholder="tr('输入关键词','Keyword')" />
      <div class="actions yk-panel-actions">
        <el-button @click="apply(true)">{{ tr('重置','Reset') }}</el-button>
        <el-button type="primary" native-type="submit">{{ tr('确定','Confirm') }}</el-button>
      </div>
    </form>
  </YkPopover>
</template>
`,
  'src/components/YkColumnSettings.vue': String.raw`<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUp, ArrowDown, Back, Right, Rank } from '@element-plus/icons-vue'
import type { Preference } from './dataTable'
import { useLabels } from '../composables/useLabels'

const props = defineProps<{ columns:{ key:string; label:string }[] }>()
defineEmits<{ reset:[] }>()
const items = defineModel<Preference[]>({ required:true })
const { tr } = useLabels()
const labels = computed(() => new Map(props.columns.map(c => [c.key,c.label])))
const visible = computed(() => items.value.filter(c => c.visible).length)
const dragging = ref(-1), target = ref(-1)
function toggleAll(checked:boolean|string|number) {
  // 保留一列，避免整张表失去可操作的表头。
  items.value.forEach((item,i) => { item.visible = !!checked || i === 0 })
}
function move(from:number,to:number) {
  if (from < 0 || from === to || items.value[from]?.fixedAction || items.value[to]?.fixedAction) return
  const next = items.value.slice()
  next.splice(to,0,next.splice(from,1)[0]!)
  items.value = next
}
function start(e:DragEvent,i:number) {
  dragging.value = i
  e.dataTransfer?.setData('text/plain',items.value[i].key)
}
function stop() { dragging.value = target.value = -1 }
</script>
<template>
  <div class="section-heading yk-settings-head">
    <el-checkbox :model-value="visible === items.length" :indeterminate="visible > 0 && visible < items.length"
      @change="toggleAll">{{ tr('全选','Select all') }}</el-checkbox>
    <el-button link type="primary" @click="$emit('reset')">{{ tr('恢复默认','Reset defaults') }}</el-button>
  </div>
  <div v-for="(item,i) in items" :key="item.key" class="yk-setting" :class="{ dropping:target === i }"
    :draggable="!item.fixedAction" @dragstart="start($event,i)" @dragover.prevent="target = item.fixedAction ? -1 : i"
    @drop.prevent="move(dragging,i); stop()" @dragend="stop">
    <el-icon class="yk-grip" v-if="!item.fixedAction"><Rank /></el-icon>
    <el-checkbox v-model="item.visible" :disabled="item.visible && visible === 1">{{ labels.get(item.key) }}</el-checkbox>
    <span v-if="item.fixedAction" class="ops-note">{{ tr('固定在最右侧','Fixed at right') }}</span>
    <div v-else class="yk-tools">
      <el-button text circle :icon="ArrowUp" :disabled="i === 0" :aria-label="tr('上移','Move up') + ' ' + labels.get(item.key)" @click="move(i,i-1)" />
      <el-button text circle :icon="ArrowDown" :disabled="i === items.length-1 || items[i+1]?.fixedAction" :aria-label="tr('下移','Move down') + ' ' + labels.get(item.key)" @click="move(i,i+1)" />
      <el-button v-for="side in (['left','right'] as const)" :key="side" text circle :icon="side === 'left' ? Back : Right"
        :title="side === 'left' ? tr('固定到左侧','Pin left') : tr('固定到右侧','Pin right')"
        :aria-label="(side === 'left' ? tr('固定到左侧','Pin left') : tr('固定到右侧','Pin right')) + ' ' + labels.get(item.key)"
        :aria-pressed="item.pin === side" @click="item.pin = item.pin === side ? '' : side" />
    </div>
  </div>
</template>
`,
  'src/components/YkDataTable.vue': String.raw`<script setup lang="ts" generic="T extends { id:string }">
import { computed, onDeactivated, ref, watch, watchEffect } from 'vue'
import { ArrowRight, FullScreen, Operation, Refresh, ScaleToOriginal, Setting } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import config from '../template-config.json'
import { useLabels } from '../composables/useLabels'
import { useActionWidth } from '../composables/useActionWidth'
import { columnPresentation, contains, matches, preferences, scrollEdges, type Column, type Criteria, type Filter, type Option } from './dataTable'
import YkColumnSettings from './YkColumnSettings.vue'
import YkColumnFilter from './YkColumnFilter.vue'
import YkQueryBar from './YkQueryBar.vue'
import YkSelect from './YkSelect.vue'
import YkPopover from './YkPopover.vue'

const props = withDefaults(defineProps<{
  tableKey:string; rows:T[]; columns:Column<T>[]; filters:Filter<T>[]
  heightMode?:'fill'|'auto'; defaultVisibleCount?:number; columnsPerRow?:3|4; expandMode?:'popover'|'inline'
  query?:Criteria; pageSize?:number; loading?:boolean; emptyText?:string; selectable?:boolean
}>(),{ heightMode:'fill',defaultVisibleCount:3,columnsPerRow:4,expandMode:'popover',pageSize:20 })
const emit = defineEmits<{ refresh:[] }>()
const slots = defineSlots<{
  toolbar?(props:{ selected:T[]; filtered:T[]; clearSelection:()=>void }):unknown
  detail?(props:{ row:T }):unknown
} & Record<string,(props:{ row:T }) => unknown>>()
const { tr, state } = useLabels()
const body = ref<HTMLElement>()
const measuredWidth = useActionWidth(body)
const revision = ref(0)
const page = ref(1), size = ref(String(props.pageSize))
const sizes = computed<Option[]>(() => [...new Set([10,20,50,100,props.pageSize])].sort((a,b) => a-b)
  .map(n => [String(n),n + tr(' 条/页',' / page')]))
watch(() => props.pageSize,n => { size.value = String(n) })
const query = ref<Criteria>({})
const headers = ref<Record<string,string[]>>({})
const sort = ref<{key:string; direction:1|-1}>()
const selectedIds = ref<string[]>([]), expanded = ref('')
function clearSelection() { selectedIds.value = [] }
function reset(value:Criteria = {}) {
  query.value = { ...value }
  headers.value = {}
  page.value = 1
}
watch(() => props.query,value => { reset(value); sort.value = undefined },{ immediate:true })
watch([query,headers,size,sort],() => { page.value = 1 },{ deep:true })
function cycle(key:string) {
  sort.value = sort.value?.key !== key ? { key,direction:1 } :
    sort.value.direction === 1 ? { key,direction:-1 } : undefined
}
const activeHeaders = computed(() => props.columns.filter(c => headers.value[c.key]?.length))
const filtered = computed(() => {
  const result = props.rows.filter(row => props.filters.every(f => matches(row,f,query.value))
    && activeHeaders.value.every(c => {
      const values = headers.value[c.key]
      const cell = c.value?.(row) ?? ''
      return c.options ? values.includes(String(cell)) : contains(cell,values[0])
    }))
  const order = sort.value
  const read = props.columns.find(c => c.key === order?.key)?.value
  if (read && order) {
    const collator = new Intl.Collator(undefined,{ numeric:true })
    result.sort((a,b) => {
      const x = read(a), y = read(b)
      return order.direction * (typeof x === 'number' && typeof y === 'number' ? x-y : collator.compare(String(x),String(y)))
    })
  }
  return result
})
watch(() => filtered.value.length,total => { page.value = Math.min(page.value,Math.ceil(total / +size.value) || 1) })
const rowsOnPage = computed(() => {
  const start = (page.value - 1) * Number(size.value)
  return filtered.value.slice(start,start + Number(size.value))
})
const selected = computed(() => rowsOnPage.value.filter(r => selectedIds.value.includes(r.id)))
watch(rowsOnPage,() => {
  clearSelection()
  expanded.value = ''
  body.value?.scrollTo({ top:0 })
})
// 本地表格重新挂载行视图，远程表格由父页面同步拉取数据。
function refresh() {
  revision.value++
  clearSelection()
  expanded.value = ''
  body.value?.scrollTo({ top:0,left:0 })
  emit('refresh')
}
function select(id:string, checked:boolean) {
  selectedIds.value = checked ? [...selectedIds.value,id] : selectedIds.value.filter(key => key !== id)
}

const storageKey = ['ops:columns',location.pathname,config.name,config.mode,props.tableKey].join(':')
function storageWarning() { ElMessage.warning(tr('无法读取或保存列设置','Could not load or save column settings')) }
function restore() {
  try { return preferences(props.columns,JSON.parse(localStorage.getItem(storageKey) ?? '[]')) }
  catch { storageWarning(); return preferences(props.columns) }
}
const settings = ref(restore())
watch(settings,value => {
  try { localStorage.setItem(storageKey,JSON.stringify(value)) }
  catch { storageWarning() }
},{ deep:true })
const viewport = ref(0)
const compact = computed(() => viewport.value > 0 && viewport.value < 600)
const miniWidth = computed(() => compact.value ? 28 : 40)
const miniTotal = computed(() => miniWidth.value * (Number(!!props.selectable) + Number(!!slots.detail)))
const visible = computed(() => {
  const rank = { left:0,'':1,right:2 }
  const cols = settings.value.filter(s => s.visible).sort((a,b) => rank[a.pin]-rank[b.pin])
    .map(s => {
      const column = props.columns.find(c => c.key === s.key)!
      const fallback = compact.value ? column.compactWidth ?? column.width : column.width
      const width = s.fixedAction ? measuredWidth.value ?? fallback : fallback
      return { ...column,pin:s.pin,width,...columnPresentation(column) }
    })
  // fixed 布局会按比例放大所有已声明宽度的列。先把宽屏余量分给普通列，操作列保持实测宽度。
  const ordinary = cols.filter(c => !c.actions)
  const extra = viewport.value - miniTotal.value - cols.reduce((sum,c) => sum + c.width,0)
  if (extra > 0) {
    for (const c of ordinary) c.width += extra / ordinary.length
  }
  // 窄屏仅保留操作列固定，其余固定列恢复滚动，避免遮住数据。
  const sticky = cols.reduce((w,c) => w + (c.pin ? c.width : 0),0) + 120 < viewport.value
  return cols.map((c,i) => {
    const before = c.pin === 'right' ? cols.slice(i+1) : cols.slice(0,i)
    const offset = before.reduce((sum,col) => sum + col.width,0)
    const { align,tabular,actions } = c
    const fixed = actions || (sticky && !!c.pin)
    const neighbor = cols[c.pin === 'right' ? i-1 : i+1]
    const classes = ['yk-align-' + align,{
      'yk-tabular':tabular,'yk-actions-column':actions,'yk-fixed':fixed,
      'yk-fixed-left':fixed && c.pin === 'left','yk-fixed-right':fixed && c.pin === 'right',
      'yk-fixed-edge':fixed && (!sticky || neighbor?.pin !== c.pin)
    }]
    return { ...c,classes,style:c.pin ? { [c.pin]:offset + 'px' } : undefined }
  })
})
const columnsWidth = computed(() => visible.value.reduce((sum,c) => sum + c.width,miniTotal.value))
const actionWidth = computed(() => visible.value.find(c => c.actions)?.width ?? 0)
const grid = ref<HTMLTableElement>()
const canScrollLeft = ref(false), canScrollRight = ref(false)
function updateScroll() {
  if (!body.value) return
  const edges = scrollEdges(body.value)
  canScrollLeft.value = edges.left
  canScrollRight.value = edges.right
}
watchEffect(cleanup => {
  if (!body.value) return
  // 列显隐、按钮宽度或加载状态变化时，表格宽度可能变化而滚动容器保持不变。
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) if (entry.target === body.value) viewport.value = entry.contentRect.width
    updateScroll()
  })
  observer.observe(body.value)
  if (grid.value) observer.observe(grid.value)
  cleanup(() => observer.disconnect())
})
const fullscreen = ref(false)
const pop = ref<{ kind:'density'|'columns'; anchor:HTMLElement }>()
const densities = computed(() => [
  ['compact',tr('紧凑','Compact')],['comfortable',tr('默认','Default')],['spacious',tr('宽松','Spacious')]
])
const density = ref<string>()
function toggle(kind:'density'|'columns',e:MouseEvent) {
  pop.value = pop.value?.kind === kind ? undefined : { kind,anchor:e.currentTarget as HTMLElement }
}
watch(fullscreen,(active,_,cleanup) => {
  if (!active) return
  function escape(e:KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented || [...document.querySelectorAll('[aria-modal="true"]')].some(el => el.getClientRects().length)) return
    e.preventDefault()
    fullscreen.value = false
  }
  window.addEventListener('keydown',escape)
  cleanup(() => window.removeEventListener('keydown',escape))
})
onDeactivated(() => { fullscreen.value = false; pop.value = undefined })
</script>
<template>
  <section class="ops-card yk-table" :class="{ 'yk-fill':heightMode === 'fill','yk-table-fullscreen':fullscreen }"
    :data-table-density="density ?? state.density" :data-table-key="tableKey">
    <YkQueryBar v-model="query" :filters="filters" :default-visible-count="defaultVisibleCount"
      :columns-per-row="columnsPerRow" :expand-mode="expandMode" @reset="reset()">
      <template #chips>
        <el-tag v-for="c in activeHeaders" :key="c.key" closable @close="delete headers[c.key]">
          {{ c.label }} · {{ headers[c.key].map(v => c.options?.find(o => o[0] === v)?.[1] ?? v).join(' / ') }}
        </el-tag>
      </template>
    </YkQueryBar>
    <div class="yk-toolbar">
      <div class="actions yk-business">
        <slot name="toolbar" :selected="selected" :filtered="filtered" :clear-selection="clearSelection" />
      </div>
      <div class="yk-tools">
        <el-button text circle :icon="Refresh" :disabled="loading" :aria-label="tr('刷新表格','Refresh table')" :title="tr('刷新','Refresh')" @click="refresh" />
        <el-button text circle :icon="Operation" :aria-label="tr('行密度','Density')" :title="tr('行密度','Density')" :aria-expanded="pop?.kind === 'density'" @click="toggle('density',$event)" />
        <el-button text circle :icon="fullscreen ? ScaleToOriginal : FullScreen" :aria-pressed="fullscreen"
          :aria-label="fullscreen ? tr('退出表格全屏','Exit table fullscreen') : tr('表格全屏','Table fullscreen')"
          :title="fullscreen ? tr('退出全屏','Exit fullscreen') : tr('表格全屏','Table fullscreen')" @click="fullscreen = !fullscreen" />
        <el-button text circle :icon="Setting" :aria-label="tr('列设置','Column settings')" :title="tr('列设置','Column settings')" :aria-expanded="pop?.kind === 'columns'" @click="toggle('columns',$event)" />
      </div>
      <YkPopover v-if="pop" :anchor="pop.anchor" :align="pop.kind === 'columns' ? 'end' : 'start'"
        :class="'yk-' + pop.kind" @close="pop = undefined">
        <YkColumnSettings v-if="pop.kind === 'columns'" v-model="settings" :columns="columns" @reset="settings = preferences(columns)" />
        <template v-else>
          <el-button v-for="[value,text] in densities" :key="value" text :type="(density ?? state.density) === value ? 'primary' : 'default'"
            @click="density = value; pop = undefined">{{ text }}</el-button>
        </template>
      </YkPopover>
    </div>
    <div class="yk-body" ref="body" :class="{ 'can-scroll-left':canScrollLeft,'can-scroll-right':canScrollRight }"
      @scroll.passive="updateScroll" :style="{ '--action-width':actionWidth + 'px' }" :aria-busy="loading" tabindex="0">
      <el-skeleton v-if="loading" animated :rows="8" class="yk-loading" />
      <table v-else ref="grid" class="yk-grid" :class="{ 'yk-compact-grid':compact }"
        :style="{ width:columnsWidth + 'px' }">
        <colgroup>
          <col v-if="selectable" :width="miniWidth" />
          <col v-if="$slots.detail" :width="miniWidth" />
          <col v-for="c in visible" :key="c.key" :width="c.width" />
        </colgroup>
        <thead class="yk-head">
          <tr>
            <th class="yk-mini yk-align-center" v-if="selectable">
              <el-checkbox :aria-label="tr('全选本页','Select page')" :disabled="!rowsOnPage.length"
                :model-value="!!selected.length && selected.length === rowsOnPage.length"
                :indeterminate="!!selected.length && selected.length < rowsOnPage.length"
                @change="selectedIds = $event ? rowsOnPage.map(r => r.id) : []" />
            </th>
            <th class="yk-mini yk-align-center" v-if="$slots.detail"><span class="sr">{{ tr('展开','Expand') }}</span></th>
            <th v-for="c in visible" :key="c.key" scope="col" class="yk-heading" :class="c.classes" :style="c.style"
              :aria-sort="sort?.key === c.key ? (sort.direction === 1 ? 'ascending' : 'descending') : undefined">
              <div class="yk-heading-inner" :class="{ 'yk-action-heading':c.actions }">
                <button v-if="c.sortable" class="yk-sort" :class="{ highlighted:sort?.key === c.key }" @click="cycle(c.key)">
                  {{ c.label }}
                  <svg width="12" height="18" viewBox="0 0 12 18" aria-hidden="true" fill="currentColor">
                    <path d="M1 7 6 1l5 6Z" :opacity="sort?.key === c.key && sort.direction !== 1 ? .25 : 1" />
                    <path d="m1 11 5 6 5-6Z" :opacity="sort?.key === c.key && sort.direction !== -1 ? .25 : 1" />
                  </svg>
                </button>
                <template v-else>{{ c.label }}</template>
                <YkColumnFilter v-if="c.filterable" :model-value="headers[c.key] ?? []" :options="c.options" :label="c.label"
                  @update:model-value="headers[c.key] = $event" />
              </div>
            </th>
          </tr>
        </thead>
        <tbody :key="revision">
          <template v-for="row in rowsOnPage" :key="row.id">
            <tr class="yk-row" :class="{ chosen:selectedIds.includes(row.id) }">
              <td v-if="selectable" class="yk-mini yk-align-center">
                <el-checkbox :model-value="selectedIds.includes(row.id)" :aria-label="tr('选择 ','Select ') + row.id" @change="select(row.id,!!$event)" />
              </td>
              <td v-if="$slots.detail" class="yk-mini yk-align-center">
                <el-button text circle size="small" :icon="ArrowRight" class="yk-expand" :aria-expanded="expanded === row.id"
                  :aria-label="tr('展开详情 ','Expand details ') + row.id" @click="expanded = expanded === row.id ? '' : row.id" />
              </td>
              <td v-for="c in visible" :key="c.key" class="yk-cell" :class="c.classes" :style="c.style">
                <slot :name="'cell-' + c.key" :row="row">{{ c.value?.(row) }}</slot>
              </td>
            </tr>
            <tr v-if="$slots.detail" :inert="expanded !== row.id">
              <td class="yk-detail" :colspan="visible.length + (selectable ? 2 : 1)">
                <div class="yk-reveal" :class="{ shown:expanded === row.id }">
                  <div class="yk-clip"><div class="yk-detail-inner"><slot name="detail" :row="row" /></div></div>
                </div>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
      <el-empty v-if="!loading && !rowsOnPage.length" :image-size="76" :description="emptyText ?? tr('暂无数据','No data')" />
    </div>
    <footer class="yk-pager">
      <span class="ops-note">{{ tr('共计','Total') }} {{ filtered.length }}</span>
      <YkSelect v-model="size" :options="sizes" :label="tr('每页条数','Page size')" />
      <el-pagination v-model:current-page="page" :page-size="+size" :total="filtered.length" layout="prev, pager, next"
        :size="viewport < 600 ? 'small' : 'default'" :pager-count="5" />
    </footer>
  </section>
</template>
`,
  'src/components/TabsView.vue': String.raw`<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Close, CircleClose, DArrowLeft, DArrowRight, FullScreen, MoreFilled,
  Refresh, Remove, ScaleToOriginal, TopRight } from '@element-plus/icons-vue'
import type { MenuEntry } from '../domain'
import { useLabels } from '../composables/useLabels'
import YkPopover from '../components/YkPopover.vue'

const props = defineProps<{ tabs:MenuEntry[]; pins:string[]; home:string }>()
const emit = defineEmits<{ close:[ids:string[],destination?:string]; refresh:[path:string]; pin:[id:string] }>()
const { title,tr,state } = useLabels()
const route = useRoute(), router = useRouter()
const strip = ref<HTMLElement>(), menu = ref<HTMLElement>()
const fullscreen = ref(false)
const popup = shallowRef<{ tab:MenuEntry; anchor:HTMLElement | { x:number; y:number } }>()
const pinPath = 'M15 3l6 6-3 1-4 5v4l-9-9h4l5-4zM9.5 14.5 3 21'
const pinned = (tab:MenuEntry) => props.pins.includes(tab.id)
const closable = (tab:MenuEntry) => !pinned(tab) && props.tabs.length > 1
function closeTab(tab:MenuEntry) {
  if (closable(tab)) emit('close',[tab.id])
}
function openMenu(tab:MenuEntry, anchor:HTMLElement | { x:number; y:number }) {
  popup.value = { tab,anchor }
  nextTick(() => menu.value?.querySelector<HTMLElement>('.tab-command')?.focus({ preventScroll:true }))
}
function more(event: MouseEvent) {
  const tab = props.tabs.find(t => t.path === route.path)
  if (popup.value) popup.value = undefined
  else if (tab) openMenu(tab,event.currentTarget as HTMLElement)
}
const commands = computed(() => {
  if (!popup.value) return []
  const { tab } = popup.value
  const index = props.tabs.indexOf(tab)
  const removable = (items:MenuEntry[]) => items.filter(t => !pinned(t)).map(t => t.id)
  const left = removable(props.tabs.slice(0,index))
  const right = removable(props.tabs.slice(index+1))
  const others = [...left,...right]
  const all = removable(props.tabs.filter(t => t.path !== props.home))
  return [
    { label:tr('刷新当前页','Refresh page'), icon:Refresh, run:() => emit('refresh',tab.path) },
    { label:pinned(tab) ? tr('取消固定','Unpin tab') : tr('固定标签','Pin tab'), run:() => emit('pin',tab.id) },
    { label:tr('关闭当前','Close tab'), icon:Close, divider:true, disabled:!closable(tab), run:() => closeTab(tab) },
    { label:tr('关闭其他','Close others'), icon:Remove, disabled:!others.length, run:() => emit('close',others,tab.path) },
    { label:tr('关闭左侧','Close to the left'), icon:DArrowLeft, disabled:!left.length, run:() => emit('close',left) },
    { label:tr('关闭右侧','Close to the right'), icon:DArrowRight, disabled:!right.length, run:() => emit('close',right) },
    { label:tr('关闭全部','Close all'), icon:CircleClose, run:() => emit('close',all,props.home) },
    { label:fullscreen.value ? tr('退出全屏','Exit fullscreen') : tr('内容区全屏','Content fullscreen'),
      icon:fullscreen.value ? ScaleToOriginal : FullScreen, divider:true, run:() => { fullscreen.value = !fullscreen.value } },
    { label:tr('在新标签页打开','Open in new tab'), icon:TopRight,
      run:() => window.open(router.resolve(tab.path).href,'_blank','noopener,noreferrer') }
  ]
})
function moveFocus(event:KeyboardEvent) {
  const items = Array.from(menu.value?.querySelectorAll<HTMLElement>('.tab-command:not(:disabled)') ?? [])
  const index = items.indexOf(document.activeElement as HTMLElement)
  const delta = event.key === 'ArrowDown' ? 1 : -1
  items[(index + delta + items.length) % items.length]?.focus()
}
function scrollTabs(event:WheelEvent) {
  const list = strip.value
  if (!list || list.scrollWidth <= list.clientWidth || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
  event.preventDefault()
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientWidth : 1
  const reduced = state.value.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches
  list.scrollBy({ left:event.deltaY * unit, behavior:reduced ? 'instant' : 'smooth' })
}
watch([() => route.path,() => props.tabs], () => {
  popup.value = undefined
  nextTick(() => strip.value?.querySelector('.tab.active')?.scrollIntoView({ block:'nearest',inline:'nearest' }))
}, { immediate:true })
function escape(event:KeyboardEvent) {
  if (!fullscreen.value || event.key !== 'Escape' || event.defaultPrevented || popup.value) return
  // 抽屉关闭后可能仍留在 DOM 中，只有可见的上层控件优先处理 Esc。
  const layers = document.querySelectorAll('.yk-table-fullscreen, [role="dialog"][aria-modal="true"], .yk-trigger[aria-expanded="true"]')
  if (![...layers].some(el => el.getClientRects().length)) fullscreen.value = false
}
onMounted(() => window.addEventListener('keydown',escape))
onBeforeUnmount(() => window.removeEventListener('keydown',escape))
</script>
<template>
  <div class="workspace-bar" :class="{ 'content-fullscreen':fullscreen }">
    <div class="tabs" ref="strip" @wheel="scrollTabs">
      <div v-for="tab in tabs" :key="tab.id" class="tab" :class="{ active:route.path === tab.path, pinned:pinned(tab) }"
        @contextmenu.prevent="openMenu(tab,{ x:$event.clientX,y:$event.clientY })"
        @keydown.shift.f10.prevent="openMenu(tab,$event.currentTarget as HTMLElement)"
        @mousedown.middle.prevent @auxclick.middle.prevent="closeTab(tab)">
        <router-link class="tab-label" :to="tab.path" aria-haspopup="menu">
          <svg v-if="pinned(tab)" class="tab-pin" viewBox="0 0 24 24" role="img" :aria-label="tr('已固定','Pinned')">
            <path :d="pinPath" />
          </svg>
          <span class="tab-title">{{ title(tab) }}</span>
        </router-link>
        <el-button v-if="!pinned(tab)" text circle size="small" :icon="Close" :disabled="!closable(tab)"
          :aria-label="tr('关闭 ','Close ') + title(tab)" @click="closeTab(tab)" />
      </div>
    </div>
    <el-button text circle :icon="Refresh" :aria-label="tr('刷新标签','Refresh tab')" @click="emit('refresh',route.path)" />
    <el-button v-if="fullscreen" text circle :icon="ScaleToOriginal" :aria-label="tr('退出全屏','Exit fullscreen')" @click="fullscreen=false" />
    <el-button text circle :icon="MoreFilled" :aria-label="tr('标签操作','Tab actions')" aria-haspopup="menu"
      :aria-expanded="!!popup" @click="more" />
    <YkPopover v-if="popup" :anchor="popup.anchor" @close="popup=undefined">
      <div ref="menu" role="menu" :aria-label="title(popup.tab)" class="tab-menu" @contextmenu.prevent
        @keydown.down.prevent="moveFocus" @keydown.up.prevent="moveFocus">
        <template v-for="command in commands" :key="command.label">
          <div v-if="command.divider" class="tab-divider" role="separator"></div>
          <el-button class="tab-command" text role="menuitem" :disabled="command.disabled"
            @click="command.run(); popup=undefined">
            <el-icon v-if="command.icon" :size="16"><component :is="command.icon" /></el-icon>
            <svg v-else class="tab-pin" viewBox="0 0 24 24" aria-hidden="true"><path :d="pinPath" /></svg>
            <span class="tab-command-text">{{ command.label }}</span>
          </el-button>
        </template>
      </div>
    </YkPopover>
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
import { Plus } from '@element-plus/icons-vue'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import type { Account } from '../domain'
import YkDataTable from '../components/YkDataTable.vue'
import YkRowActions from '../components/YkRowActions.vue'
import type { Column, Filter, RowAction } from '../components/dataTable'

defineProps<{ pageId:string }>()
const admin = useAdmin()
const { en,tr,title,roleName,notify } = useLabels()
const { can } = usePermission()
const roles = computed<[string,string][]>(() => admin.db.roles.map(r => [r.id,title(r)]))
const statuses = computed<[string,string][]>(() => [
  ['active',tr('正常','Active')],['disabled',tr('停用','Disabled')]
])
const status = (user:Account) => user.active ? 'active' : 'disabled'
const filters = computed<Filter<Account>[]>(() => [
  { key:'q', label:tr('用户','User'), type:'text', placeholder:tr('姓名或邮箱','Name or email'), value:u => u.name + ' ' + u.email },
  { key:'role', label:tr('角色','Role'), type:'select', placeholder:tr('全部角色','All roles'), options:roles.value, value:u => u.role },
  { key:'status', label:tr('账户状态','Account status'), type:'select', placeholder:tr('全部状态','All statuses'), options:statuses.value, value:status }
])
const columns = computed<Column<Account>[]>(() => [
  { key:'name', kind:'text', label:tr('用户','User'), width:220, sortable:true, filterable:true, value:u => u.name },
  { key:'role', kind:'text', label:tr('角色','Role'), width:170, filterable:true, options:roles.value, value:u => u.role },
  { key:'active', kind:'switch', label:tr('启用','Active'), width:115, filterable:true, options:statuses.value, value:status },
  { key:'actions', kind:'actions', label:tr('操作','Actions'), width:215, compactWidth:en.value ? 162 : 136 }
])
function userActions(row:Account):RowAction[] {
  return [
    { key:'edit',label:tr('编辑','Edit'),permission:'users:manage',run:() => edit(row) },
    { key:'login',label:tr('以此身份登录','Sign in as user'),permission:'users:manage',
      disabled:!row.active || row.id === admin.user?.id,run:() => admin.signIn(row.id) }
  ]
}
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
  <YkDataTable table-key="users" :rows="admin.db.users" :columns="columns" :filters="filters"
    :page-size="admin.db.settings.pageSize" :empty-text="tr('没有匹配的用户','No matching users')">
    <template #toolbar>
      <el-button type="primary" v-permission="'users:manage'" :icon="Plus" @click="edit()">{{ tr('新建用户','Create user') }}</el-button>
    </template>
    <template #cell-name="{ row }"><b>{{ row.name }}</b><div class="ops-note">{{ row.email }}</div></template>
    <template #cell-role="{ row }">{{ roleName(row.role) }}</template>
    <template #cell-active="{ row }">
      <el-switch :model-value="row.active" :aria-label="row.name" :disabled="!can('users:manage') || row.id === '0'"
        @change="notify(admin.saveUser({ ...row,active:!row.active }))" />
    </template>
    <template #cell-actions="{ row }">
      <YkRowActions :actions="userActions(row)" />
    </template>
  </YkDataTable>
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
</template>
`,
  'src/views/RolesView.vue': String.raw`<script setup lang="ts">
import { computed,ref } from 'vue'
import { Plus } from '@element-plus/icons-vue'
import { codes, type Role } from '../domain'
import { useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import YkDataTable from '../components/YkDataTable.vue'
import YkRowActions from '../components/YkRowActions.vue'
import type { Column, Filter, RowAction } from '../components/dataTable'

defineProps<{ pageId:string }>()
const admin = useAdmin()
const { en,tr,title,label,notify } = useLabels()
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
const memberCounts = computed(() => {
  const counts = new Map<string,number>()
  for (const user of admin.db.users) counts.set(user.role,(counts.get(user.role) ?? 0) + 1)
  return counts
})
const members = (id:string) => memberCounts.value.get(id) ?? 0
function roleActions(row:Role):RowAction[] {
  const inspect = row.id === 'super_admin' || !can('roles:manage')
  return [
    { key:'permissions',kind:inspect ? 'view' : 'workflow',label:inspect ? tr('查看','Inspect') : tr('编辑权限','Edit permissions'),
      run:() => edit(row) },
    { key:'delete',kind:'danger',permission:'roles:manage',label:tr('删除','Delete'),visible:row.id !== 'super_admin',
      disabled:!!members(row.id),confirm:tr('删除角色？','Delete role?'),run:() => admin.deleteRole(row.id) }
  ]
}
const filters = computed<Filter<Role>[]>(() => [
  { key:'q', label:tr('角色','Role'), type:'text', placeholder:tr('角色名称或标识','Role name or ID'), value:r => [r.zh,r.en,r.id].join(' ') },
  { key:'members', label:tr('成员','Members'), type:'select', placeholder:tr('成员分配情况','Assignment'),
    options:[['assigned',tr('有成员','Assigned')],['empty',tr('无成员','Unassigned')]], value:r => members(r.id) ? 'assigned' : 'empty' },
  { key:'code', label:tr('权限','Permissions'), type:'text', placeholder:tr('搜索权限标识','Permission ID'),
    value:r => (r.id === 'super_admin' ? [...codes,...admin.db.menus.map(m => m.permission)] : r.permissions).join(' ') }
])
const columns = computed<Column<Role>[]>(() => [
  { key:'role', kind:'text', label:tr('角色','Role'), width:215, sortable:true, filterable:true, value:r => title(r) },
  { key:'members', kind:'number', label:tr('成员','Members'), width:130, sortable:true, value:r => members(r.id) },
  { key:'permissions', kind:'number', label:tr('权限','Permissions'), width:140, value:r => r.id === 'super_admin' ? tr('全部','All') : r.permissions.length },
  { key:'actions', kind:'actions', label:tr('操作','Actions'), width:230, compactWidth:en.value ? 168 : 120 }
])
</script>
<template>
  <YkDataTable table-key="roles" :rows="admin.db.roles" :columns="columns" :filters="filters"
    :page-size="admin.db.settings.pageSize" :empty-text="tr('没有匹配的角色','No matching roles')">
    <template #toolbar>
      <el-button type="primary" :icon="Plus" v-permission="'roles:manage'" @click="edit()">{{ tr('创建角色','Create role') }}</el-button>
      <span class="ops-note">{{ tr('删除前请先转移成员。超级管理员保留全部权限。','Reassign members before deletion. Super Admin retains all permissions.') }}</span>
    </template>
    <template #cell-role="{ row }"><strong>{{ title(row) }}</strong><div class="ops-note">{{ row.id }}</div></template>
    <template #cell-actions="{ row }">
      <YkRowActions :actions="roleActions(row)" />
    </template>
  </YkDataTable>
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
import YkRowActions from '../components/YkRowActions.vue'
import type { RowAction } from '../components/dataTable'
import { useActionWidth } from '../composables/useActionWidth'
const menuCard = ref<HTMLElement>()
const actionWidth = useActionWidth(menuCard)
const admin = useAdmin()
const { tr,title,notify } = useLabels()
const { can } = usePermission()
const menus = computed(() => [...admin.db.menus].sort((a,b) => a.sort-b.sort))
const open = ref(false)
const draft = ref<MenuEntry>()
function menuActions(row:MenuEntry):RowAction[] {
  return [
    { key:'edit',label:tr('编辑','Edit'),permission:'menus:manage',run:() => edit(row) },
    { key:'delete',kind:'danger',label:tr('删除','Delete'),permission:'menus:manage',disabled:row.id === 'MenusView',
      confirm:tr('删除菜单和页面记录？','Delete page and records?'),run:() => admin.deleteMenu(row) }
  ]
}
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
  <section ref="menuCard" class="ops-card ops-menu-card">
    <div class="section-heading">
      <el-button type="primary" :icon="Plus" v-permission="'menus:manage'" @click="edit()">{{ tr('新增页面','Add page') }}</el-button>
      <ResetDemo />
    </div>
    <!-- 固定列切换遮挡底色时必须立即生效，避免默认的单元格过渡短暂透出下层文字。 -->
    <el-table :data="menus" class="ops-menu-table" :cell-style="{ transition:'none' }">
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
      <el-table-column :label="tr('排序','Sort')" width="129" align="right">
        <template #default="{ row,$index }">
          {{ row.sort }}
          <el-button :icon="ArrowUp" circle text size="small" v-permission="'menus:manage'" :disabled="$index === 0" :aria-label="tr('上移','Move up')" @click="admin.moveMenu(row.id,-1)" />
          <el-button :icon="ArrowDown" circle text size="small" v-permission="'menus:manage'" :disabled="$index === menus.length-1" :aria-label="tr('下移','Move down')" @click="admin.moveMenu(row.id,1)" />
        </template>
      </el-table-column>
      <el-table-column v-for="field in (['visible','keepAlive'] as const)" :key="field" :label="field === 'visible' ? tr('显示','Visible') : tr('缓存','Cache')" width="82" align="center">
        <template #default="{ row }">
          <el-switch :model-value="row[field]" :disabled="!can('menus:manage')" :aria-label="title(row) + field" @change="admin.saveMenu({ ...row,[field]:!row[field] })" />
        </template>
      </el-table-column>
      <el-table-column :label="tr('操作','Actions')" :width="actionWidth ?? 140" fixed="right" align="left">
        <template #header="{ column }"><div class="yk-action-heading">{{ column.label }}</div></template>
        <template #default="{ row }"><YkRowActions :actions="menuActions(row)" /></template>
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
import YkDataTable from '../components/YkDataTable.vue'
import YkRowActions from '../components/YkRowActions.vue'
import type { Column, Filter, RowAction } from '../components/dataTable'

defineProps<{ pageId:string }>()
const admin = useAdmin()
const { tr,title,label,date,options } = useLabels()
const selected = ref<Audit>(), open = ref(false)
type AuditRow = Audit & { id:string }
// 同一毫秒内的批量操作可能有多条日志。以逆序位置区分，不改动存储格式。
const rows = computed<AuditRow[]>(() => admin.db.logs.map((log,index,logs) => ({
  ...log, id:log.time + '-' + (logs.length - index)
})))
const categories = computed(() => options(admin.db.logs.map(l => l.category),'').slice(1))
function auditActions(row:AuditRow):RowAction[] {
  return [{ key:'inspect',kind:'view',label:tr('查看','Inspect'),permission:'audit:view',
    run:() => { selected.value = row; open.value = true } }]
}
const filters = computed<Filter<AuditRow>[]>(() => [
  { key:'q', label:tr('日志','Event'), type:'text', placeholder:tr('搜索操作者、动作或对象','Actor, action or target'),
    value:l => [l.actor,l.target,l.role,title(l.action)].join(' ') },
  { key:'category', label:tr('事件类型','Event type'), type:'select', placeholder:tr('所有模块','All modules'),
    options:categories.value, value:l => l.category },
  { key:'time', label:tr('时间范围','Date range'), type:'date-range', value:l => l.time }
])
const columns = computed<Column<AuditRow>[]>(() => [
  { key:'time', kind:'time', label:tr('时间','Time'), width:210, sortable:true, value:l => l.time },
  { key:'actor', kind:'text', label:tr('操作者','Actor'), width:155, sortable:true, filterable:true, value:l => l.actor },
  { key:'category', kind:'text', label:tr('模块','Module'), width:135, filterable:true, options:categories.value, value:l => l.category },
  { key:'action', kind:'text', label:tr('动作','Action'), width:180, filterable:true, value:l => title(l.action) },
  { key:'details', kind:'actions', label:tr('详情','Details'), width:100, compactWidth:76 }
])
</script>
<template>
  <YkDataTable table-key="audit" :rows="rows" :columns="columns" :filters="filters"
    :page-size="admin.db.settings.pageSize" :empty-text="tr('暂无日志','No events')">
    <template #cell-time="{ row }">{{ date(row.time) }}</template>
    <template #cell-category="{ row }">{{ label(row.category) }}</template>
    <template #cell-details="{ row }">
      <YkRowActions :actions="auditActions(row)" />
    </template>
  </YkDataTable>
  <el-drawer v-model="open" size="min(92vw,460px)" :title="tr('事件详情','Event details')" append-to-body>
    <div v-if="selected" class="stack">
      <strong>{{ title(selected.action) }}</strong>
      {{ date(selected.time) }} · {{ label(selected.category) }}
      <div>{{ selected.actor }} · {{ selected.role }}</div>
      <div class="ops-note">{{ selected.target || '—' }}</div>
    </div>
  </el-drawer>
</template>
`,
  'src/components/OrderActions.vue': String.raw`<script setup lang="ts">
import { computed } from 'vue'
import { workflow, type Sale } from '../domain'
import type { RowAction } from './dataTable'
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
const actions = computed<RowAction[]>(() => available.value.map(step => ({
  key:step.to,label:title(step),kind:step.to === 'refunded' ? 'danger' : 'workflow',
  run:() => apply(step.to)
})))
function apply(to: string) {
  if (notify(admin.transition(props.rows,to))) emit('done')
}
</script>
<template>
  <slot :actions="actions">
    <template v-for="action in actions" :key="action.key">
      <el-popconfirm v-if="action.kind === 'danger' || rows.length > 1" width="220"
        :title="tr('确认操作','Confirm') + ' · ' + action.label + ' × ' + rows.length + '?'" @confirm="action.run">
        <template #reference>
          <el-button link :type="action.kind === 'danger' ? 'danger' : 'primary'">{{ action.label }}</el-button>
        </template>
      </el-popconfirm>
      <el-button v-else link type="primary" @click="action.run">{{ action.label }}</el-button>
    </template>
    <span v-if="rows.length > 1 && !actions.length" class="ops-note">{{ tr('无共同操作','No shared action') }}</span>
  </slot>
</template>
`,
  'src/views/OrdersView.vue': String.raw`<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Download, Plus } from '@element-plus/icons-vue'
import config from '../template-config.json'
import { channels } from '../api/operations'
import type { Sale } from '../domain'
import { mock,useAdmin } from '../stores/admin'
import { useLabels } from '../composables/useLabels'
import { usePermission } from '../composables/usePermission'
import OrderActions from '../components/OrderActions.vue'
import YkDataTable from '../components/YkDataTable.vue'
import YkRowActions from '../components/YkRowActions.vue'
import type { Column, Criteria, Filter, Option, RowAction } from '../components/dataTable'

const props = defineProps<{ pageId:string }>()
const admin = useAdmin()
const { en,tr,options,label,date,money,notify } = useLabels()
const { can,canAny } = usePermission()
const route = useRoute(), router = useRouter()
const query = ref<Criteria>({})
const detail = ref<Sale>()
const drawer = ref(false), creating = ref(false)
function inspect(row:Sale) {
  detail.value = row
  drawer.value = true
}
function detailsAction(row:Sale):RowAction {
  return { key:'details',kind:'view',label:tr('详情','Details'),permission:'orders:view',run:() => inspect(row) }
}
const buyer = ref(''), amount = ref(100), source = ref('web')
const statuses = computed(() => options(admin.db.orders.map(o => o.status),'').slice(1))
const sources = computed(() => options(admin.db.orders.map(o => o.channel),'').slice(1))

// 补充维度仅用于演示。保留原始订单对象，状态流转依赖 store 中的对象身份。
const payments = computed<Option[]>(() => [
  ['wechat',tr('微信支付','WeChat Pay')],['alipay',tr('支付宝','Alipay')],['card',tr('银行卡','Bank card')]
])
const owners:Option[] = ['林晓','陈宇','沈晴','苏禾'].map(name => [name,name])
const cities = computed<Option[]>(() => [
  ['sh',tr('上海','Shanghai')],['sz',tr('深圳','Shenzhen')],['hz',tr('杭州','Hangzhou')],
  ['bj',tr('北京','Beijing')],['cd',tr('成都','Chengdu')]
])
function dimension(row:Sale, list:Option[]) {
  let hash = 0
  for (const ch of row.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return list[hash % list.length]!
}
const filters = computed<Filter<Sale>[]>(() => [
  { key:'q',label:tr('订单','Order'),type:'text',placeholder:tr('搜索订单号或客户','Order ID or customer'),value:o => o.id + ' ' + o.customer },
  { key:'status',label:tr('状态','Status'),type:'select',placeholder:tr('全部状态','All statuses'),options:statuses.value,value:o => o.status },
  { key:'channel',label:tr('渠道','Channel'),type:'select',placeholder:tr('全部渠道','All channels'),options:sources.value,value:o => o.channel },
  { key:'payment',label:tr('支付方式','Payment'),type:'select',options:payments.value,value:o => dimension(o,payments.value)[0] },
  { key:'amount',label:tr('金额范围','Amount range'),type:'number-range',value:o => o.amount },
  { key:'owner',label:tr('负责人','Owner'),type:'select',options:owners,value:o => dimension(o,owners)[0] },
  { key:'city',label:tr('城市','City'),type:'select',options:cities.value,value:o => dimension(o,cities.value)[0] },
  { key:'created',label:tr('下单日期','Order date'),type:'date-range',value:o => o.createdAt ?? '' }
])
const columns = computed<Column<Sale>[]>(() => [
  { key:'id', kind:'text', label:tr('订单号 / 客户','Order / Customer'),width:176,sortable:true,value:o => o.id },
  { key:'channel', kind:'text', label:tr('渠道','Channel'),width:112,filterable:true,options:sources.value,value:o => o.channel },
  { key:'amount', kind:'number', label:tr('金额','Amount'),width:114,sortable:true,value:o => o.amount },
  { key:'status', kind:'status', label:tr('状态','Status'),width:138,sortable:true,filterable:true,options:statuses.value,value:o => o.status },
  { key:'time', kind:'time', label:tr('下单时间','Ordered at'),width:183,sortable:true,value:o => o.createdAt ? Date.parse(o.createdAt) : 0 },
  { key:'payment', kind:'text', label:tr('支付方式','Payment'),width:132,hidden:true,value:o => dimension(o,payments.value)[1] },
  { key:'owner', kind:'text', label:tr('负责人','Owner'),width:104,hidden:true,value:o => dimension(o,owners)[1] },
  { key:'city', kind:'text', label:tr('城市','City'),width:104,hidden:true,value:o => dimension(o,cities.value)[1] },
  { key:'actions', kind:'actions', label:tr('操作','Actions'),width:212,compactWidth:en.value ? 178 : 144 }
])
function create() {
  buyer.value = ''
  amount.value = 100
  source.value = 'web'
  creating.value = true
}
function submit() {
  if (!notify(admin.addOrder(buyer.value,amount.value,source.value))) return
  creating.value = false
  query.value = {}
}
watch(() => route.fullPath, () => {
  if (props.pageId !== route.meta.id || !Object.keys(route.query).length) return
  query.value = { q:String(route.query.q ?? ''),status:String(route.query.status ?? ''),channel:String(route.query.channel ?? '') }
  if ('create' in route.query && mock && can('orders:create')) create()
  void router.replace({ path:route.path })
}, { immediate:true })

// 引号转义并防止表格软件将外部文本当公式运行。
function cell(value: string | number) {
  const safe = typeof value === 'string' && /^[\s]*[=+\-@]/.test(value) ? "'" + value : String(value)
  return '"' + safe.replaceAll('"','""') + '"'
}
function exportOrders(data:Sale[]) {
  if (!config.allowExport || !can('orders:export')) return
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
  <YkDataTable table-key="orders" :rows="admin.db.orders" :columns="columns" :filters="filters" :query="query"
    :default-visible-count="3" :columns-per-row="4" expand-mode="popover" :page-size="admin.db.settings.pageSize"
    :loading="admin.busy" :empty-text="tr('暂无匹配订单','No matching orders')" @refresh="admin.load"
    :selectable="(mock && canAny(['orders:approve','orders:ship','orders:refund'])) || (config.allowExport && can('orders:export'))">
    <template #toolbar="{ selected,filtered,clearSelection }">
      <el-button v-if="mock" type="primary" v-permission="'orders:create'" :icon="Plus" @click="create">{{ tr('创建订单','Create order') }}</el-button>
      <el-button v-if="config.allowExport" v-permission="'orders:export'" :disabled="!filtered.length || admin.busy" :icon="Download"
        @click="exportOrders(selected.length ? selected : filtered)">
        {{ selected.length ? tr('导出选中','Export selected') : tr('导出 CSV','Export CSV') }}
      </el-button>
      <div v-if="selected.length" class="actions yk-batch">
        {{ tr('已选','Selected') }} {{ selected.length }}
        <OrderActions :rows="selected" @done="clearSelection" />
        <el-button link @click="clearSelection">{{ tr('清空','Clear') }}</el-button>
      </div>
    </template>
    <template #cell-id="{ row }">
      <button class="order-id" @click="inspect(row)">{{ row.id }}</button>
      <div class="ops-note">{{ row.customer }}</div>
      <div class="yk-mobile-summary">{{ money(row.amount) }} · {{ label(row.status) }}</div>
    </template>
    <template #cell-channel="{ row }">{{ label(row.channel) }}</template>
    <template #cell-amount="{ row }"><b>{{ money(row.amount) }}</b></template>
    <template #cell-status="{ row }"><span class="order-tag" :data-status="row.status">{{ label(row.status) }}</span></template>
    <template #cell-time="{ row }">{{ date(row.createdAt) }}</template>
    <template #cell-actions="{ row }">
      <OrderActions :rows="[row]" v-slot="{ actions }">
        <YkRowActions :actions="[detailsAction(row), ...actions]" />
      </OrderActions>
    </template>
    <template #detail="{ row }">
      <strong>{{ tr('演示信息','Demo data') }}</strong>
      <span>{{ tr('支付方式','Payment') }} · {{ dimension(row,payments)[1] }}</span>
      <span>{{ tr('负责人','Owner') }} · {{ dimension(row,owners)[1] }}</span>
      <span>{{ tr('城市','City') }} · {{ dimension(row,cities)[1] }}</span>
    </template>
  </YkDataTable>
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
    <div class="stats">
      <KpiCard v-for="m in metrics" :key="m.name" :name="m.name" :value="m.value" :icon="m.icon" :currency="m.currency" :hint="m.hint"
        :interactive="!!destination && can('orders:view')" :aria-label="m.status === 'pending' && destination && can('orders:view') ? tr('查看待处理订单','View pending orders') : undefined"
        @click="go({status:m.status})" />
    </div>
    <div class="insights">
      <TrendChart :orders="orders" />
      <ChannelChart :orders="orders" />
    </div>
    <div class="insights">
      <section v-if="can('orders:view')" class="ops-card">
        <div class="section-heading">
          <h2 class="ops-heading">{{ tr('最近订单','Recent orders') }}</h2>
          <div class="actions recent-order-actions">
            <el-button v-if="mock && destination" type="primary" size="small" :icon="Plus" v-permission="'orders:create'" @click="go({create:'1'})">{{ tr('创建订单','Create order') }}</el-button>
            <router-link v-if="destination" class="ops-link" :to="{path:destination,query:{status:''}}">{{ tr('全部订单','All orders') }} →</router-link>
          </div>
        </div>
        <el-table :data="orders.slice(0,5)">
          <el-table-column :label="tr('订单号','Order ID')" min-width="126">
            <template #default="{ row }">
              <button class="order-id" :disabled="!destination" @click="go({q:row.id})">{{ row.id }}</button>
              <div class="ops-note">{{ row.customer }}</div>
            </template>
          </el-table-column>
          <el-table-column :label="tr('金额','Amount')" min-width="90" align="right"><template #default="{ row }">{{ money(row.amount) }}</template></el-table-column>
          <el-table-column :label="tr('状态','Status')" min-width="108" align="center">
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
      <el-table-column prop="title" align="left" sortable :label="tr('任务','Task')" />
      <el-table-column prop="owner" align="left" :label="tr('负责人','Owner')" />
      <el-table-column align="center" :label="tr('完成','Done')"><template #default="{ row }">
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
  --ops-gutter: 13px;
  scroll-padding-top:calc(var(--header) + 1rem);
  --gap: 1.25rem;
}
html[data-density='compact'] { --gap: .85rem; }
html[data-density='spacious'] { --gap: 1.6rem; }
html[data-layout='rail'] { --side: 72px; }
html[data-layout='topnav'] { --side: 0px; }
.operations {
  --nav-space:calc(var(--side) + var(--ops-gutter));
  padding-left:var(--nav-space); font-variant-numeric:tabular-nums; font-size:.93rem;
  transition:padding-left var(--nav-motion);
}
[data-layout='topnav'] .operations { --nav-space:0px; }
.ops-navigation,.ops-card {
  background:var(--panel); backdrop-filter:var(--frost); border:1px solid var(--line);
}
.ops-header,.ops-brand,.nav-entry,.section-heading,.environment,.ops-link,.filters,.legend-item {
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
.brand-title,.nav-title {
  white-space:nowrap; overflow:hidden; max-width:228px; opacity:1;
  transition:max-width var(--nav-motion),opacity var(--nav-motion);
}
.brand-title { text-overflow:ellipsis; }
.ops-mark { width:34px; height:34px; flex:none; color:var(--yk-primary); }
.environment { color:var(--muted); font-size:.82rem; margin-left:auto; margin-right:.5rem; gap:.5rem; white-space:nowrap; }
.live-indicator { background:#10b889; height:8px; width:8px; border-radius:50%; box-shadow:0 0 0 4px #10b8891f; }
.ops-header .mobile-nav { display:none; }
.operations > .ops-navigation {
  position:fixed; top:calc(var(--header) + var(--ops-gutter)); left:var(--ops-gutter); z-index:15;
  width:var(--side); min-height:54px; max-height:calc(100dvh - var(--header) - 2 * var(--ops-gutter));
  display:flex; flex-direction:column; gap:.75rem; padding:13px; border-radius:16px;
  box-shadow:0 10px 28px -10px #10142724,0 2px 6px #1014270a;
  overflow:visible; transition:width var(--nav-motion);
}
.nav-caption { flex:none; white-space:nowrap; overflow:hidden; font-size:.8rem; color:var(--muted); margin:.35rem 1rem 0; }
.nav-list {
  display:flex; flex-direction:column; gap:.38rem; min-height:0;
  overflow-y:auto; overflow-x:hidden; scrollbar-width:thin; overscroll-behavior:contain;
}
.nav-list .nav-entry:focus-visible { outline-offset:-3px; }
.ops-navigation .nav-edge-toggle {
  --edge-size:28px;
  /* 百分比取自侧栏内高，菜单或视口改变时自动按可移动距离重新定位。 */
  position:absolute; right:-15px; z-index:20;
  top:calc(var(--edge-inset) + var(--edge-ratio) * (100% - var(--edge-size) - 2 * var(--edge-inset)));
  width:var(--edge-size); height:var(--edge-size); padding:0; border-radius:50%;
  cursor:grab; touch-action:none; user-select:none; overflow:hidden;
  color:white; border:1px solid var(--surface);
  background:linear-gradient(135deg,var(--yk-primary),var(--fill) 52%,color-mix(in srgb,var(--yk-secondary) 80%,var(--fill)));
  box-shadow:0 2px 7px color-mix(in srgb,var(--yk-primary) 32%,transparent);
  transition:transform var(--nav-motion),box-shadow var(--nav-motion);
}
.nav-edge-toggle:is(:hover,:focus-visible,.dragging) {
  box-shadow:0 0 0 4px color-mix(in srgb,var(--yk-primary) 14%,transparent),
    0 3px 13px color-mix(in srgb,var(--yk-secondary) 48%,transparent);
}
.nav-edge-toggle:focus-visible { outline:2px solid var(--brand); outline-offset:3px; }
.nav-edge-toggle:is(:active,.dragging) { cursor:grabbing; }
.nav-chevron { transition:transform var(--nav-motion); }
.nav-edge-toggle[aria-expanded='false'] .nav-chevron { transform:rotate(180deg); }
@media (prefers-reduced-motion:no-preference) {
  html:not([data-motion='reduced']) .nav-edge-toggle:is(:hover,:focus-visible) { transform:scale(1.09); }
  html:not([data-motion='reduced']) .nav-edge-toggle:active { transform:scale(.92); }
  html:not([data-motion='reduced']) .nav-edge-toggle.dragging { transform:scale(1.12); }
  html:not([data-motion='reduced']) .nav-edge-toggle:is(:hover,:focus-visible,.dragging)::after {
    content:''; position:absolute; inset:0; pointer-events:none;
    background:linear-gradient(110deg,transparent 30%,#fff6,transparent 70%);
    animation:nav-shimmer 560ms ease-out both;
  }
}
@keyframes nav-shimmer { from { transform:translateX(-100%); } to { transform:translateX(100%); } }
.nav-entry {
  position:relative; border-radius:var(--radius); min-height:44px; padding:.55rem 1rem; color:var(--muted); font-weight:550;
  transition:background var(--duration) var(--ease),color var(--duration) var(--ease),
    padding-inline var(--nav-motion),gap var(--nav-motion);
}
.nav-icon,.ops-avatar { flex:none; }
.nav-entry:hover,.nav-entry[aria-current] { background:var(--tint); color:var(--brand); }
.ops-avatar {
  display:grid; place-items:center; width:36px; height:36px; border-radius:50%;
  font-size:.82rem; font-weight:700; color:var(--brand); background:var(--tint);
}
@media (width > 1000px) and (height > 500px) {
  [data-layout='rail'] :is(.brand-title,.nav-title) { max-width:0; opacity:0; }
  [data-layout='rail'] :is(.ops-brand,.nav-entry) { gap:0; }
  [data-layout='rail'] .nav-list .nav-entry { padding-inline:0; justify-content:center; }
}
.ops-header .ops-navigation {
  display:flex; align-items:center; gap:4px; min-width:0;
  overflow-x:auto; scrollbar-width:thin; width:auto; padding:6px; border:0;
  background:none; backdrop-filter:none;
}
.ops-header .nav-entry { min-height:0; height:32px; padding:0 12px; font-size:.875rem; font-weight:500; white-space:nowrap; }
.ops-header .nav-entry:hover:not([aria-current]) { background:color-mix(in srgb,var(--ink) 5%,transparent); }
.ops-main {
  padding:1.15rem var(--ops-gutter) 3rem; max-width:100%;
  width:var(--yk-content-pct,100%); margin-inline:auto;
  display:grid; grid-template-columns:minmax(0,1fr); gap:8px;
}
.section-heading { justify-content:space-between; }
.ops-title,.ops-heading { margin:0; line-height:1.4; font-weight:700; }
.ops-title { font-size:1.65rem; }

.ops-heading { font-size:1.06rem; }
.ops-card {
  --card-padding:var(--gap); --card-radius:calc(var(--radius) * 1.2);
  min-width:0; padding:var(--card-padding); border-radius:var(--card-radius); box-shadow:var(--shadow);
}
.ops-note { font-size:.8rem; color:var(--muted); }
.ops-link { color:var(--brand); font-size:.85rem; font-weight:600; gap:.2rem; }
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
/* 表格卡片与滚动遮挡层共用实色。玻璃模式按面板透明度混合页面底色，避免壁纸在列边界断开。 */
.yk-table,.ops-menu-card {
  --card-solid:var(--surface);
  --head-bg:color-mix(in srgb,var(--ink) 4%,var(--card-solid));
  --row-hover:color-mix(in srgb,var(--brand) 4%,var(--card-solid));
  background:var(--card-solid); backdrop-filter:none;
}
@media (prefers-reduced-transparency: no-preference) {
  html:is([data-surface='glass'],[data-visual-style='wallpaper'][data-wallpaper-mode='full']) :is(.yk-table,.ops-menu-card) {
    --card-solid:color-mix(in srgb,var(--surface) calc(var(--yk-glass) * 100%),var(--paper));
  }
}
.ops-card .ops-menu-table {
  --el-table-bg-color:var(--card-solid); --el-table-tr-bg-color:var(--card-solid);
  --el-table-header-bg-color:var(--head-bg); --el-table-row-hover-bg-color:var(--row-hover);
}
/* Element Plus 固定单元格继承行底色。沿用其边缘阴影的滚动状态，升级时复查这两个状态类。 */
.ops-menu-table:is(.is-scrolling-none,.is-scrolling-right) { --el-table-tr-bg-color:transparent; }
.order-id { color:var(--brand); font-weight:600; overflow-wrap:anywhere; white-space:normal; text-align:left; min-height:26px; }
.order-id:hover { text-decoration:underline; }
.order-tag { color:var(--brand); padding:.3rem .6rem; border-radius:calc(var(--radius)*.65); background:var(--tint); font-size:.78rem; }
.order-tag[data-status='completed'] { background:#0db7881c; color:#057458; }
.order-tag[data-status='pending'] { background:#ffb12924; color:#985407; }
[data-mode='dark'] .order-tag[data-status='completed'] { color:#57e8c0; }
[data-mode='dark'] .order-tag[data-status='pending'] { color:#ffcf83; }
.stats,.insights { display:grid; gap:var(--gap); grid-template-columns:repeat(4,minmax(0,1fr)); }
.insights { grid-template-columns:minmax(0,1.55fr) minmax(340px,1fr); }
button.kpi { cursor:pointer; }
button.kpi:focus-visible { outline:2px solid var(--brand); outline-offset:2px; }
.recent-order-actions { gap:.6rem; }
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
  .operations > .ops-navigation,.ops-header .ops-navigation { display:none; }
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

  .order-tag { padding:.2rem .45rem; font-size:.76rem; }
}
@media (max-width:380px) {
  .kpi .kpi-icon { display:none; }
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
.nav-title,.tab-label { text-overflow:ellipsis; }
.ops-brand { flex:none; }
.nav-entry { flex:none; }
.crumbs { color:var(--muted); font-size:.86rem; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.separator { padding:0 .6rem; opacity:.6; }
.identity { display:flex; align-items:center; gap:.55rem; font-weight:600; text-align:left; max-width:100%; color:var(--ink); }
.identity .nav-title { max-width:128px; }
.top-identity { flex:none; }
.signed-out { --side:228px; }
.auth-panel { width:min(100%,440px); margin:6vh auto; padding:clamp(1.3rem,3vw,2.2rem); }
.error-code { color:var(--brand); font-size:4rem; letter-spacing:-.05em; line-height:1; }
.error { color:var(--el-color-danger); }
.stack,.pair { display:grid; gap:var(--gap); min-width:0; grid-template-columns:minmax(0,1fr); align-content:start; }
.pair { grid-template-columns:repeat(2,minmax(0,1fr)); gap:.8rem; }
.full { width:100%; }
.section-heading { flex-wrap:wrap; }
.actions,.workspace-bar,.tabs,.tab,.kpi-head,.segment { display:flex; align-items:center; gap:.55rem; }
.actions { flex-wrap:wrap; }
:is(.actions,.filters,.pair,.stack) > .el-button + .el-button { margin-left:0; }
.workspace-bar { min-width:0; border-bottom:0; padding-bottom:0; }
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
  [data-layout='rail'] .top-identity .nav-title { max-width:128px; opacity:1; }
  /* 顶栏跨过左侧导航占位，折叠动画与正文保持同步。 */
  .operations .ops-header { margin-left:calc(-1 * var(--nav-space)); transition:margin-left var(--nav-motion); }
  /* 侧栏按钮向外伸出约 14px，首个标签和卡片再留 10px 净距。 */
  .ops-navigation ~ .ops-main:not(:has(> .content-fullscreen)) { padding-left:24px; }
  [data-layout='topnav'] .ops-header { padding-inline:calc(max(0px,(100% - var(--yk-header-pct,100%)) / 2) + var(--ops-gutter)); }
  /* 侧栏/图标栏布局：顶栏横跨整个视口，按顶栏宽度百分比对称收进内部内容。 */
  html:not([data-layout='topnav']) .operations .ops-header {
    padding-left:calc(max(0px,(100% - var(--yk-header-pct,100%)) / 2));
    padding-right:calc(max(0px,(100% - var(--yk-header-pct,100%)) / 2) + var(--ops-gutter));
  }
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
  .workspace-bar { gap:.15rem; }
}
@media (max-width:420px) {
  .ops-header .brand-title { font-size:1rem; }
  .legend { grid-template-columns:1fr; }
  .kpi .kpi-icon { display:none; }
  .kpi-value { font-size:1.22rem; }
  .tick:nth-of-type(even):not(:last-of-type) { display:none; }
}

.operations:has(.workspace-bar.content-fullscreen) { --nav-space:0px; --header:0px; }
.operations:has(.workspace-bar.content-fullscreen) > :is(.ops-header,.ops-navigation) { display:none; }
.operations:has(.workspace-bar.content-fullscreen) .ops-main { width:100%; max-width:none; }
.workspace-bar { flex:none; }
.workspace-bar > .el-button + .el-button { margin-left:0; }
.tabs { overscroll-behavior-x:contain; }
.tab.pinned { padding-right:.75rem; }
.tab .tab-label { display:flex; align-items:center; gap:.35rem; min-height:24px; }
.tab-title { overflow:hidden; text-overflow:ellipsis; }
.tab-pin { width:16px; height:16px; flex:none; fill:none; stroke:currentColor; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; }
.tab-label .tab-pin { color:var(--brand); }
.tab-menu { display:grid; min-width:11.5rem; margin:-6px; }
.tab-menu .tab-command {
  margin:0; height:2.15rem; justify-content:flex-start; padding-inline:.75rem;
  color:var(--ink); border-radius:max(3px,calc(var(--radius) - 3px)); font-size:.875rem;
  transition:color var(--duration) var(--ease),background-color var(--duration) var(--ease);
}
.tab-menu .tab-command:not(:disabled):is(:hover,:focus-visible) { background:var(--tint); color:var(--brand); }
.tab-command-text { margin-left:.55rem; }
.tab-divider { margin:.32rem .55rem; border-top:1px solid var(--line); }

/* 只有填充型列表接管剩余高度，普通路由和 auto 模式延续文档滚动。 */
.ops-main:has(> .yk-fill) {
  display:flex; flex-direction:column; min-height:0; height:calc(100dvh - var(--header));
  padding-block:1rem;
}
.yk-table {
  --table-pad-y:var(--card-padding);
  display:flex; flex-direction:column; min-height:0; gap:1rem; padding-block:var(--table-pad-y) .8rem;
  --select-padding:.36rem .72rem; --row-space:.64rem; --el-checkbox-height:24px;
}
.yk-table[data-table-density='compact'] { --row-space:.3rem; }
.yk-table[data-table-density='spacious'] { --row-space:1rem; }
.yk-fill,.yk-fill .yk-body,.yk-table-fullscreen .yk-body { flex:1; min-height:0; }
html:has(.yk-table-fullscreen) { overflow:hidden; }
.ops-main .yk-table.yk-table-fullscreen {
  --card-radius:0px;
  position:fixed; inset:0; z-index:90; max-width:none;
}
.yk-popover {
  position:fixed; z-index:1900; max-width:calc(100vw - 20px); max-height:calc(100dvh - 20px);
  overflow:auto; overscroll-behavior:contain; padding:12px;
  color:var(--ink); background:var(--panel); backdrop-filter:var(--frost);
  border:1px solid var(--line); border-radius:var(--radius);
  box-shadow:0 14px 48px -12px #0b133642,0 2px 8px #0b133611;
  font-size:.9rem; font-variant-numeric:tabular-nums; transform-origin:top;
  animation:yk-arrive var(--duration) var(--ease);
}
.yk-popover:focus { outline:none; }
.yk-popover[data-side] { overflow:visible; --arrow-inset:calc(var(--radius) + 8px); }
.yk-popover[data-side]::before {
  content:''; position:absolute; pointer-events:none; width:12px; height:12px; box-sizing:border-box;
  left:clamp(var(--arrow-inset),var(--arrow-x),100% - var(--arrow-inset));
  background:var(--panel); border:solid var(--line); border-width:1px 0 0 1px;
}
.yk-popover[data-side='bottom']::before { top:-7px; transform:translateX(-50%) rotate(45deg); }
.yk-popover[data-side='top']::before { bottom:-7px; transform:translateX(-50%) rotate(225deg); }
@keyframes yk-arrive { from { opacity:0; transform:translateY(-5px) scale(.98); } }
.yk-query {
  position:relative; container-type:inline-size; --select-padding:.36rem .72rem;
  border-bottom:1px solid var(--line); padding-bottom:1rem;
}
.yk-toolbar,.yk-tools,.yk-pager,.yk-setting,.yk-heading-inner,.yk-sort,.yk-funnel,.yk-detail-inner {
  display:flex; align-items:center; gap:.6rem;
}
.yk-floating {
  position:absolute; top:0; inset-inline:0; z-index:25;
}
/* 浮层填满卡片内沿，负偏移与内边距相抵，保持网格的原点和可用宽度。 */
.yk-filter-panel {
  top:calc(-1 * var(--table-pad-y)); inset-inline:calc(-1 * var(--card-padding));
  padding:var(--table-pad-y) var(--card-padding) .75rem;
  background:var(--surface); border-radius:var(--card-radius) var(--card-radius) 0 0;
  border-bottom:1px solid var(--line); box-shadow:0 14px 32px -12px #0b133633;
}
.yk-fields {
  display:grid; grid-template-columns:repeat(var(--columns),minmax(0,1fr)); align-items:start;
  gap:.75rem .85rem; min-width:0;
}
.yk-field { display:grid; min-width:0; grid-template-columns:minmax(0,1fr); gap:.32rem; }
.yk-field-label { color:var(--muted); font-size:.8rem; font-weight:550; }
.yk-field .el-input { min-height:2.25rem; }
.yk-field .yk-trigger { overflow:hidden; text-align:left; white-space:normal; line-height:1.3; }
.yk-field .yk-list { max-width:100%; }
.yk-range { display:grid; min-width:0; align-items:center; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); gap:.3rem; color:var(--muted); }
.yk-range .el-input { min-width:0; }
.yk-field .yk-dates { width:100%; min-width:0; min-height:2.25rem; }
.yk-date-popper { --el-border-color-extra-light:var(--tint); --el-disabled-border-color:var(--line); }
@media (max-width:340px) {
  .yk-date-popper { max-width:calc(100vw - 12px); overflow:auto; }
}
/* 仅指定末列，让网格按字段顺序自动选行，末行已满时才另起一行。 */
.yk-query-actions {
  grid-column:-2 / -1; justify-self:end; align-self:end; justify-content:flex-end;
  width:max-content; max-width:100%; gap:.35rem;
}
.yk-query-actions .el-button { height:34px; padding-inline:.6rem; }
/* 独占新行时，按钮可向左利用整行空间，避免在窄列中折行。 */
@container (width > 610px) {
  .yk-full-rows .yk-query-actions { max-width:100cqi; }
}
.yk-query-actions .yk-filter-toggle.el-button {
  position:relative; flex:none; width:34px; padding:0; border-radius:9999px; color:var(--brand);
}
.yk-filter-toggle:is(.has-filters,[aria-expanded='true']) {
  background:var(--tint); border-color:color-mix(in srgb,var(--brand) 45%,var(--line));
}
.yk-filter-chevron { transition:transform var(--nav-motion); }
.yk-filter-toggle[aria-expanded='true'] .yk-filter-chevron { transform:rotate(180deg); }
.yk-badge {
  position:absolute; top:-5px; right:-6px; min-width:16px; padding:0 3px; border-radius:9999px;
  background:var(--fill); color:white; box-shadow:0 0 0 1px var(--surface);
  font-size:10px; line-height:16px; font-weight:650; pointer-events:none;
}
.yk-panel-actions { margin-top:1.1rem; justify-content:flex-end; }
.yk-chips:not(:empty) { margin-top:.75rem; }
.yk-chips .el-tag { flex:none; height:26px; }
.yk-chips { flex-wrap:nowrap; overflow-x:auto; scrollbar-width:thin; overscroll-behavior-x:contain; }
.yk-reveal { display:grid; grid-template-rows:0fr; transition:grid-template-rows var(--duration) var(--ease); }
.yk-reveal.shown { grid-template-rows:1fr; }
.yk-toolbar { flex-wrap:wrap; justify-content:space-between; }
.yk-business { flex:1 1 auto; }
.yk-business:empty,.yk-chips:empty { display:none; }
.yk-batch { padding:.28rem .65rem; background:var(--tint); border-radius:var(--radius); font-size:.85rem; }
.yk-tools { margin-left:auto; flex:none; gap:.16rem; }
.yk-tools .el-button,.yk-density .el-button { margin:0; }
.yk-tools .el-button { font-size:17px; color:var(--muted); width:32px; height:32px; }
.yk-tools .el-button:is(:hover,[aria-pressed=true],[aria-expanded=true]) { background:var(--tint); color:var(--brand); }
.yk-density { display:grid; gap:2px; padding:6px; min-width:8rem; }
.yk-columns { width:23rem; transform-origin:top right; }
.yk-settings-head { padding-bottom:.4rem; margin-bottom:.4rem; border-bottom:1px solid var(--line); }
.yk-setting { gap:.4rem; padding-block:.18rem; }
.yk-setting[draggable=true] { cursor:grab; }
.yk-setting.dropping { background:var(--tint); }
.yk-setting .el-checkbox { margin:0; white-space:normal; height:auto; }
.yk-grip { color:var(--muted); flex:none; }
.yk-setting .el-button { width:27px; height:27px; font-size:14px; }
.yk-column-panel { width:15rem; }
.yk-enum { display:grid; margin-top:.4rem; }
.yk-body { overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; }
.yk-body:focus-visible { outline-offset:1px; }
/* 普通列聚焦时避开固定操作列，操作按钮自身获得焦点时不应推动背后的表格。 */
.yk-body:not(:has(.yk-actions-column:focus-within)) { scroll-padding-right:var(--action-width); }
.yk-grid { table-layout:fixed; margin-left:auto; border-spacing:0; font-size:.88rem; text-align:left; line-height:1.5; }
.yk-head { position:sticky; top:0; z-index:3; color:var(--muted); }
.yk-heading,.yk-head .yk-mini { background:var(--head-bg); height:44px; font-size:.83rem; font-weight:600; }
.yk-head .yk-mini:first-child,.yk-heading:first-child { border-top-left-radius:var(--radius); }
.yk-heading:last-child { border-top-right-radius:var(--radius); }
.yk-heading,.yk-cell { padding:var(--row-space) .7rem; }
.yk-heading { padding-block:.5rem; }
.yk-mini { padding:0; }
.yk-align-left { text-align:left; --heading-align:flex-start; }
.yk-align-center { text-align:center; --heading-align:center; }
.yk-align-right { text-align:right; --heading-align:flex-end; }
.yk-tabular { font-variant-numeric:tabular-nums; }
.yk-heading-inner { justify-content:var(--heading-align); }
.yk-heading,.yk-mini,.yk-cell { border-bottom:1px solid var(--line); }
.yk-heading-inner,.yk-sort { gap:.4rem; }
.yk-sort,.yk-funnel { height:26px; transition:color var(--duration) var(--ease); }
.yk-funnel { justify-content:center; width:24px; border-radius:var(--radius); }
.yk-sort:is(.highlighted,:hover),.yk-funnel:is(.highlighted,:hover,[aria-expanded=true]) { color:var(--brand); }
.yk-funnel:is(.highlighted,:hover,[aria-expanded=true]) { background:var(--tint); }
.yk-row:hover { --row-bg:var(--row-hover); }
.yk-row.chosen { --row-bg:color-mix(in srgb,var(--yk-primary) 10%,var(--card-solid)); }
.yk-row .yk-mini,.yk-cell { background:var(--row-bg,var(--fixed-bg,transparent)); transition:background-color var(--row-duration,var(--duration)) var(--ease); }
.yk-fixed { position:sticky; z-index:1; }
/* 横向滚动时即时遮住下方内容，连续固定多列时仅在靠近滚动区的一侧显示阴影。 */
.yk-body:is(.can-scroll-left,.can-scroll-right) { --row-duration:0s; }
.can-scroll-left .yk-fixed-left { --fixed-bg:var(--card-solid); --edge-shadow:6px 0 10px -8px #10142733; }
.can-scroll-right .yk-fixed-right { --fixed-bg:var(--card-solid); --edge-shadow:-6px 0 10px -8px #10142733; }
.yk-fixed-edge { box-shadow:var(--edge-shadow,none); }
.yk-actions-column { right:0; z-index:2; white-space:nowrap; }
.yk-action-heading,.yk-row-actions { width:max-content; text-align:left; white-space:nowrap; }
.yk-row-actions { display:flex; flex-wrap:nowrap; justify-content:flex-start; align-items:center; gap:10px; }
.yk-row-actions .yk-action,.yk-action-menu .yk-action { margin:0; flex:none; }
.yk-row-actions .yk-action { padding:0; min-height:28px; font-size:14px; }
.yk-row-actions .yk-more { width:28px; height:28px; font-weight:700; letter-spacing:2px; border-radius:var(--radius); }
.yk-more:is(:hover,:focus-visible,[aria-expanded=true]) { background:var(--tint); }
.yk-action-menu { display:grid; min-width:8rem; margin:-6px; }
.yk-action-menu .yk-action { justify-content:flex-start; }
.yk-confirm { width:15rem; }
/* 保留操作列固定时，压缩横向留白，让窄屏首列仍能显示订单号。 */
.yk-compact-grid .yk-heading,.yk-compact-grid .yk-cell { padding-inline:6px; }
.yk-compact-grid .yk-row-actions { gap:5px; }
.yk-compact-grid .yk-action,.yk-compact-grid .order-id { font-size:12px; }
.yk-compact-grid .yk-more { width:24px; }
.yk-expand { transition:transform var(--duration) var(--ease); }
.yk-expand[aria-expanded=true] { transform:rotate(90deg); color:var(--brand); }
.yk-detail { padding:0; background:color-mix(in srgb,var(--brand) 5%,transparent); }
.yk-clip { overflow:hidden; min-height:0; }
.yk-detail-inner { padding:1rem; gap:1.6rem; flex-wrap:wrap; }
.yk-loading { padding:1.2rem; }
.yk-pager { flex:none; flex-wrap:wrap; border-top:1px solid var(--line); padding-top:.8rem; gap:.5rem 1rem; }
.yk-pager .yk-select { min-width:7rem; }
.yk-pager .el-pagination { margin-left:auto; }
@container (max-width: 610px) {
  .yk-fields { grid-template-columns:repeat(2,minmax(0,1fr)); }
  .yk-full-pairs .yk-query-actions { max-width:100cqi; }
}
@container (max-width: 430px) {
  .yk-fields { grid-template-columns:minmax(0,1fr); gap:.5rem; }
  .yk-query-actions { gap:.3rem; }
  .yk-query-actions .el-button { padding-inline:.55rem; }
  .yk-query .yk-field-label { position:absolute; clip-path:inset(50%); }
}
@media (max-height:620px),(max-width:760px) {
  .ops-main:has(> .yk-fill) { padding-block:.65rem; }
  .yk-table { --card-padding:.72rem; padding-bottom:var(--table-pad-y); gap:.6rem; }
  .yk-toolbar { gap:.4rem; }
  .yk-tools { gap:0; }
  .yk-tools .el-button { width:28px; height:30px; }
  .yk-query { padding-bottom:.6rem; }
  .yk-pager { padding-top:.5rem; justify-content:center; gap:.4rem .8rem; }
  .yk-pager .el-pagination { margin-inline:auto; }
}
.yk-mobile-summary { display:none; }
@media (max-width:600px) {
  .yk-mobile-summary { display:block; color:var(--muted); font-size:.79rem; }
  .yk-detail-inner { width:calc(100vw - 4rem); gap:.45rem 1rem; }
}
@media (max-height:650px) {
  .yk-table { gap:.45rem; }
  .yk-query { padding-bottom:.45rem; }
  .yk-pager { padding-top:.35rem; }
}
@media (max-height:520px) {
  .operations:has(.yk-fill):not(:has(.content-fullscreen)) { --header:46px; }
  .ops-main:has(> .yk-fill) { padding-block:.3rem; }
  .yk-toolbar .ops-note { display:none; }
  .yk-table .yk-heading,.yk-table .yk-head .yk-mini { height:34px; padding-block:.16rem; }
  .yk-table .yk-cell { padding-block:.25rem; }
  .yk-fields { row-gap:.35rem; }
  .yk-query .yk-field-label { position:absolute; clip-path:inset(50%); }
  .yk-table { --table-pad-y:.35rem; }
}
@media (max-width:380px) {
  .ops-card { --card-padding:.65rem; }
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
- 点击悬浮侧栏右侧按钮或聚焦后按 Enter、空格，可切换 72px 图标栏。上下拖动按钮可调整位置，松开后在本机保存相对位置。右上角外观面板可切换主题、布局、语言与动效，偏好独立保存。

## 标签与列表

- 右键标签或按 Shift+F10 打开菜单。中键关闭未固定的标签，至少保留一个。固定项按身份保存，刷新只重建目标页面。Esc 先关闭浮层，再退出表格或内容区全屏。
- 订单、用户、角色和审计使用 src/components/YkDataTable.vue。字段与列定义见 dataTable.ts，行必须有唯一字符串 id。heightMode 默认 fill，嵌入普通页面可设为 auto。expandMode 默认 popover，也支持 inline。区间上限使用字段名加 .end，日期按本地自然日筛选。
- 日期面板只在输入框上方或下方打开。居中时两侧至少留出 16px，否则与靠近视口一侧的输入框边缘对齐。对齐后仍越界时，优先让面板留在视口内。
- 点击重置旁的圆形箭头展开或收起更多筛选，角标表示已应用的额外筛选项数。查询条件与列筛选取交集，行选择限当前页。列设置按 tableKey 本地保存，支持拖动或按钮调整顺序，至少保留一列。窄屏空间不足时仅操作列保持固定，可用 compactWidth 指定表格可视宽度小于 600px 时的列宽。
- Column.kind 同时决定表头、排序与筛选控件和单元格的对齐。text（默认）及 time 靠左，金额、计数和百分比用 number 靠右，time 和 number 使用等宽数字。status、switch、selection、index、expand、icon、avatar 居中。actions 固定在最右侧，表头和按钮均左对齐，key 为 actions 时可省略 kind。
- 操作列按表头和当前页最宽可见按钮组自动定宽，测量前使用 width 或 compactWidth。宽屏剩余空间分给普通列。
- 操作列使用 YkRowActions，传入含唯一 key、label、run 的 RowAction 数组。先按 visible 和 permission 过滤，再按 view、workflow（默认）、danger 排列。前三项直接显示，其余从“更多操作”打开，方向键选择，Esc 关闭。danger 必须确认，可通过 confirm 指定提示语。确认框箭头指向触发按钮，从菜单发起时指向“更多操作”。
- 订单的支付方式、负责人、城市均为根据订单号生成的演示数据，不属于接口字段。接入真实业务时请替换 OrdersView.vue 中的 dimension 及对应选项。

## 上线前

身份切换、格式校验、前端权限和最近 500 条本地审计记录仅用于演示。请替换为服务端登录、会话、授权、审计以及订单写入接口，移除演示身份入口。请勿将敏感数据写入本地存储。
`,
};
