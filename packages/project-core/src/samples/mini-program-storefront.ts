export const files: Record<string, string> = {
  "src/template-config.json": "{\n  \"name\": $M{app.name},\n  \"mode\": $M{api.mode},\n  \"baseUrl\": $M{api.baseUrl},\n  \"currency\": $M{shop.currency},\n  \"appId\": $M{weapp.appId}\n}\n",
  'src/shop.ts': `import { reactive } from 'vue'
import config from './template-config.json'
export interface Product { id: string; name: string; description: string; price: number }
const demo: Product[] = [{ id: 'notebook', name: '方格笔记本', description: '记录每一天的灵感，A5 再生纸。', price: 28 }, { id: 'cup', name: '陶瓷随行杯', description: '温润釉色，适合桌面与出行。', price: 68 }, { id: 'bag', name: '帆布手提袋', description: '轻便耐用的日常收纳。', price: 39 }]
export const cart = reactive<Record<string, number>>(Object.create(null) as Record<string, number>)
export const products = reactive<Product[]>([])
export function money(value: number): string { return (config.currency === 'USD' ? '$' : '¥') + value.toFixed(2) }
function validProduct(value: unknown): value is Product {
  return !!value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' && /^[a-z0-9-]+$/.test(value.id) && 'name' in value && typeof value.name === 'string' && 'description' in value && typeof value.description === 'string' && 'price' in value && typeof value.price === 'number' && Number.isFinite(value.price) && value.price >= 0 && Number.isSafeInteger(Math.round(value.price*100))
}
export async function loadProducts(): Promise<void> {
  if (config.mode === 'mock') { products.splice(0, products.length, ...demo); return }
  // 微信小程序不依赖浏览器 URL 构造器。
  if (!/^https?:\\/\\/[^\\s/@?#]+(?:\\/[^\\s?#]*)?$/.test(config.baseUrl)) throw new Error('接口地址无效，请使用不含查询或片段的 HTTP(S) 地址')
  const data = await new Promise<unknown>((resolve, reject) => uni.request({ url: config.baseUrl.replace(/\\/$/, '') + '/products', timeout: 10000, success: result => result.statusCode === 200 ? resolve(result.data) : reject(new Error('商品请求失败')), fail: () => reject(new Error('网络请求失败')) }))
  if (!Array.isArray(data) || !data.every(validProduct) || new Set(data.map(item => item.id)).size !== data.length) throw new Error('商品数据格式无效')
  products.splice(0, products.length, ...data)
}

export interface Address { id:string; name:string; phone:string; region:string; detail:string }
export interface Line { key:string; item:Product; sku:number; qty:number; price:number }
export interface Bill { subtotal:number; shipping:number; discount:number; total:number }
export type Status = 'pending'|'paid'|'shipped'|'done'|'refund'|'cancelled'
export interface Order {
  id:string; created:number; address:Address; express:boolean; note:string
  items:Line[]; bill:Bill; status:Status; reason?:number
}
interface State {
  cart:Record<string,number>; unchecked:string[]; coupon:number
  addresses:Address[]; orders:Order[]
}
// 地址簿首项为默认地址。购物车用无原型字典，避免与 constructor 等合法商品 ID 冲突。
export const state = reactive<State>({ cart, unchecked:[], coupon:0, addresses:[], orders:[] })
export const storage = reactive({ failed:false, unreadable:false })
const storageKey = ['yk-store-v1',config.name,config.mode,config.currency,config.baseUrl].join(':')
const keyPattern = /^[a-z0-9-]+(?:@[1-3])?$/
function validAddress(a:Address) {
  return a && [a.id,a.name,a.phone,a.region,a.detail].every(s=>typeof s==='string' && !!s.trim()) && /^\\d{11}$/.test(a.phone)
}
function validOrder(o:Order) {
  return o && typeof o.id==='string' && Number.isFinite(o.created) && validAddress(o.address)
    && ['pending','paid','shipped','done','refund','cancelled'].includes(o.status)
    && !!o.bill && [o.bill.subtotal,o.bill.total,o.bill.shipping,o.bill.discount].every(Number.isFinite)
    && typeof o.note==='string' && typeof o.express==='boolean'
    && Array.isArray(o.items) && o.items.length>0 && o.items.every(l=>l && validProduct(l.item) && keyPattern.test(l.key)
      && l.key===(l.sku?l.item.id+'@'+l.sku:l.item.id)
      && Number.isInteger(l.sku) && l.sku>=0 && l.sku<=3 && Number.isSafeInteger(l.qty) && l.qty>0 && Number.isFinite(l.price))
}
function apply(patch:Partial<State>) {
  const { cart:next, ...rest } = patch
  if (next) {
    for (const k of Object.keys(cart)) if (!Object.prototype.hasOwnProperty.call(next,k)) delete cart[k]
    Object.assign(cart,next)
  }
  Object.assign(state,rest)
}
export function restoreShop() {
  if (typeof uni==='undefined' || !uni.getStorageSync) return
  try {
    const raw = uni.getStorageSync(storageKey)
    if (!raw) return
    const data:State = JSON.parse(raw)
    if (!data.cart || typeof data.cart!=='object' || Array.isArray(data.cart)
      || !Object.entries(data.cart).every(([k,v])=>keyPattern.test(k) && Number.isSafeInteger(v) && v>0)
      || !Array.isArray(data.unchecked) || !data.unchecked.every(k=>typeof k==='string' && keyPattern.test(k))
      || ![0,1,2].includes(data.coupon) || !Array.isArray(data.addresses) || !data.addresses.every(validAddress)
      || !Array.isArray(data.orders) || !data.orders.every(validOrder)) throw new Error('本地商城数据无效')
    apply({cart:data.cart,unchecked:data.unchecked,coupon:data.coupon,addresses:data.addresses,orders:data.orders})
    storage.unreadable = false
  } catch { storage.unreadable=true }
}

// 先写入完整快照，再更新响应式状态。写入失败时保留订单、库存和购物车原状。
export function commit(patch:Partial<State>):boolean {
  if (storage.unreadable) return false
  try {
    if (typeof uni!=='undefined' && uni.setStorageSync) uni.setStorageSync(storageKey,JSON.stringify({...state,...patch}))
  } catch { storage.failed=true; return false }
  storage.failed=false
  apply(patch)
  return true
}
export function quantity(key:string, qty:number) {
  if (!keyPattern.test(key) || !Number.isSafeInteger(qty) || qty<0) return false
  const next = { ...cart }
  if (qty>0) next[key]=qty
  else delete next[key]
  return commit({ cart:next, unchecked:qty ? state.unchecked : state.unchecked.filter(k=>k!==key) })
}
export function add(id:string, qty=1) {
  return quantity(id,(cart[id]??0)+qty)
}
`,
  "forgekit.template.json": "{\n  \"schemaVersion\": 1,\n  \"variables\": {\n    \"app.name\": {\n      \"label\": \"应用名称\",\n      \"default\": \"日常好物\"\n    },\n    \"api.mode\": {\n      \"label\": \"接口模式\",\n      \"default\": \"mock\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"mock\",\n        \"live\"\n      ]\n    },\n    \"api.baseUrl\": {\n      \"label\": \"接口地址\",\n      \"default\": \"https://api.example.com\",\n      \"validation\": {\n        \"format\": \"http-url\"\n      }\n    },\n    \"shop.currency\": {\n      \"label\": \"商店币种\",\n      \"default\": \"CNY\",\n      \"type\": \"enum\",\n      \"options\": [\n        \"CNY\",\n        \"USD\"\n      ]\n    },\n    \"weapp.appId\": {\n      \"label\": \"微信小程序 AppID\",\n      \"default\": \"\",\n      \"required\": false,\n      \"validation\": {\n        \"format\": \"weapp-appid\"\n      }\n    }\n  }\n}",
  'README.md': `# 日常好物

使用 Node.js 22+、pnpm 10.18.3，依次执行 pnpm install 和 pnpm dev:h5。
pnpm build:h5 与 pnpm build:mp-weixin 包含类型检查。微信开发者工具导入 dist/build/mp-weixin，并配置自己的 AppID 和合法请求域名。

src/pages 下的首页、商品、购物车、我的共用 StoreShell 导航，详情页独立入栈。购物车页承载结算，我的页面承载订单和地址簿。修改 src/template-config.json 切换 mock / live，live 从接口地址下的 /products 获取商品数组。所有配置均公开，请勿填写凭证。

src/shop.ts 负责商品和本机快照，src/merchandise.ts 派生规格、展示库存和每日秒杀价，src/commerce.ts 统一结算和订单流转。标准配送满 99 免邮，否则收 8，加急另收 10。满减券与免邮均按优惠前小计计算。立即购买独立结算，购物车结算仅移除勾选的规格。待付款订单占用库存，取消后释放，售后申请保留库存占用。

请使用虚构收货信息。地址、购物车和订单以明文保存在本机 uni 存储，清除应用数据会丢失记录。live 仅接入商品列表，规格、库存、交易和履约仍为单机演示，未接入认证、支付与物流。上线前需由服务端校验价格、库存、订单归属和支付状态，并处理并发及幂等。

验收建议：切换规格后加入购物车，取消勾选一行，选择优惠券，新增地址下单。刷新检查订单和剩余购物车，分别验证取消恢复库存、模拟付款 → 发货 → 收货 → 申请售后。

外观与语言通过 uni 存储，仅在本机保留。小程序内置四款壁纸，H5 还支持本地图片和 HTTPS 图片链接。链接会向图片服务器发出请求，跨域图片需服务器允许匿名读取才能取色。

移动端交互由商品列表、详情和购物车共用外观偏好。列表分类条随滚动吸顶，卡片「＋」打开规格面板，可拖动顶部横条下拉关闭。详情图库在 H5 使用横向吸附滚动，小程序使用 swiper，切换构图不会改变已选规格。ProductOptions 统一价格、库存和数量限制。加购写入成功后，由 StoreShell 和 FlyLayer 播放反馈。切换到减弱动效或开启系统减少动态效果可跳过动画。

可在购物车左滑单行或用键盘选择「删除」，确认后才会移除。回归时可检查短滑回弹、纵向滚动、取消删除和不同规格分别计数，再切换英文和深色重复操作。
`,
  'src/App.vue': `<script setup lang="ts">
import { onLaunch, onShow, onHide } from '@dcloudio/uni-app'
import { restore } from './appearance'
import { restoreShop } from './shop'
import { refreshSale } from './merchandise'
onLaunch(()=>{ restore(); restoreShop() })
let timer:ReturnType<typeof setInterval>
onShow(()=>{
  clearInterval(timer)
  refreshSale()
  timer=setInterval(refreshSale,1000)
})
onHide(()=>clearInterval(timer))
</script>
<style>
@import './store.css';
</style>
`,
  'src/appearance.ts': `import { computed, reactive, ref, watch } from 'vue'

export const palettes = [
  ['曜石紫', 'Obsidian Violet', '#6941FF', '#22D3EE', '#8B74FF'],
  ['天青薄荷', 'Sky Mint', '#0D9488', '#38BDF8', '#2DD4BF'],
  ['晨曦蓝', 'Morning Azure', '#2563EB', '#34D399', '#60A5FA'],
  ['樱雾粉', 'Sakura Mist', '#E11D74', '#C084FC', '#F472B6'],
  ['燕麦纸', 'Oat Paper', '#B45309', '#2DD4BF', '#F59E0B'],
  ['丁香云', 'Lilac Cloud', '#8B5CF6', '#22D3EE', '#C084FC'],
  ['抹茶鼠尾草', 'Matcha Sage', '#16A34A', '#FBBF24', '#4ADE80'],
  ['蜜桃杏', 'Peach Apricot', '#EA580C', '#2DD4BF', '#FB923C'],
  ['冰川银', 'Glacier Silver', '#475569', '#38BDF8', '#CBD5E1'],
  ['靛蓝微风', 'Indigo Breeze', '#4F46E5', '#34D399', '#818CF8'],
] as const
export const walls = [
  'radial-gradient(ellipse at 82% 24%,#fff9d9 4%,transparent 30%),linear-gradient(155deg,#b6d6ec,#fff1e4 46%,#acc1cf 46%,#b5d5df 58%,#83acb9 58%,#567594)',
  'linear-gradient(124deg,#fff,#bcaffd 24%,#81eefb 48%,#f3c5e8 70%,#c7dafe)',
  'radial-gradient(circle at 30% 20%,#fff5cc 10%,transparent 30%),linear-gradient(60deg,#c18b70,#ffcea8 40%,#fce1d6 40%,#d6b199)',
  'radial-gradient(circle at 85% 27%,#11c3de,transparent 46%),radial-gradient(circle at 10% 50%,#834bfd,transparent 62%),#182350',
]
const bounds = {mode:2, palette:9, style:2, layout:2, surface:2, radius:2, scale:2, width:1, density:2,
  motion:2, lang:1, preset:3, crop:1, blur:24, scrim:85, glass:95}
export type Option = keyof typeof bounds
export const prefs = reactive({mode:0, palette:0, style:1, layout:0, surface:1, radius:1, scale:1, width:0,
  density:1, motion:0, lang:0, preset:0, crop:0, blur:6, scrim:35, glass:78, image:'', sampled:''})
const key = 'yk-shop-appearance'
const systemDark = ref(false)
const systemReduced = ref(false)
export const reduced = computed(()=>prefs.motion===2 || systemReduced.value)
export const failed = ref(false)
export const tr = (zh:string, en:string) => prefs.lang ? en : zh
export const dark = computed(() => prefs.mode === 2 ? systemDark.value : prefs.mode === 1)
export const palette = computed(() => palettes[prefs.palette]!)
export const wallpaper = computed(() => prefs.image ? 'url("' + prefs.image + '")' : walls[prefs.preset])
export const validImage = (url:string) => /^https:\\/\\/[a-z0-9.-]+(?::\\d+)?(?:\\/[^\\s"<>\\\\]*)?$/i.test(url) || /^data:image\\/jpeg;base64,[a-z0-9+/=]+$/i.test(url)

export function restore() {
  // #ifdef H5
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  systemReduced.value = motion.matches
  motion.addEventListener('change', e => { systemReduced.value = e.matches })
  const media = matchMedia('(prefers-color-scheme: dark)')
  systemDark.value = media.matches
  media.addEventListener('change', e => { systemDark.value = e.matches })
  // #endif
  // #ifdef MP-WEIXIN
  systemDark.value = uni.getSystemInfoSync().theme === 'dark'
  uni.onThemeChange?.(event => { systemDark.value = event.theme === 'dark' })
  // #endif
  try {
    const saved = uni.getStorageSync(key)
    if (saved && typeof saved === 'object') {
      for (const k of Object.keys(bounds) as Option[]) {
        if (Number.isInteger(saved[k]) && saved[k] >= 0 && saved[k] <= bounds[k]) prefs[k] = saved[k]
      }
      if (typeof saved.image === 'string' && validImage(saved.image)) prefs.image = saved.image
      if (typeof saved.sampled === 'string' && /^#[a-f0-9]{6}$/i.test(saved.sampled)) prefs.sampled = saved.sampled
    }
  } catch { failed.value = true }
  watch(prefs, () => {
    try { uni.setStorageSync(key, { ...prefs }); failed.value = false }
    catch { failed.value = true }
  })
}

export const tokens = computed(() => {
  const p = palette.value
  const primary = prefs.style === 2 && prefs.sampled ? prefs.sampled : p[2]
  const color = (alpha:number) => 'rgba(' + [1,3,5].map(i => parseInt(primary.slice(i,i+2),16)).join(',') + ',' + alpha + ')'
  return {
    '--brand':dark.value ? p[4] : primary, '--accent':p[3], '--tint':color(.12), '--glow': color(.2),
    '--unit':[.92,1,1.08][prefs.scale], '--radius':[5,12,19][prefs.radius] + 'px',
    '--space':[12,18,24][prefs.density] + 'px', '--max': prefs.width ? '100%' : '1100px',
    '--speed':[260,160,0][prefs.motion] + 'ms',
    '--glass': 'rgba(' + (dark.value ? '21,27,44,' : '255,255,255,') + prefs.glass/100 + ')',
  }
})
`,
  'src/merchandise.ts': `import { computed, ref } from 'vue'
import { tr } from './appearance'
import { products, state, type Product } from './shop'
import config from './template-config.json'

export const categories = computed(()=>[
  {id:'',label:tr('全部','All')}, {id:'paper',label:tr('文具','Paper')},
  {id:'drink',label:tr('杯具','Cups')}, {id:'carry',label:tr('包袋','Bags')},
  ...(products.some(p=>category(p)==='other') ? [{id:'other',label:tr('其他','Other')}] : []),
])
export function category(p:Product) {
  if (p.id==='notebook') return 'paper'
  if (p.id==='cup') return 'drink'
  if (p.id==='bag') return 'carry'
  return 'other'
}
export function sales(p:Product) {
  const base = config.mode==='mock' ? (p.id==='cup'?1852:p.id==='bag'?936:628) : 0
  return state.orders.reduce((sum,order)=>['paid','shipped','done'].includes(order.status)
    ? sum+order.items.reduce((n,l)=>n+(l.item.id===p.id?l.qty:0),0) : sum,base)
}

// 本地演示每天轮换一款限时商品，跨日重新计价。真实目录沿用接口价格。
const now = ref(Date.now())
export function refreshSale() { now.value=Date.now() }
function midnight(ms:number) {
  const d=new Date(ms)
  return d.setHours(24,0,0,0)
}
const deadline = computed(()=>midnight(now.value))
export const flash = computed(()=>config.mode==='mock' ? products[new Date(deadline.value).getDate()%3] : undefined)
export const countdown = computed(()=>{
  const left=Math.ceil((deadline.value-now.value)/1000)
  return [Math.floor(left/3600),Math.floor(left/60)%60,left%60].map(n=>String(n).padStart(2,'0')).join(':')
})
export const cents = (amount:number)=>Math.round(amount*100)
function surcharge(sku:number) { return (sku%2)*8 + (sku>=2?3:0) }
export function price(p:Product,sku=0) {
  const extra=surcharge(sku)
  return (cents(p.price) + extra*100 - (flash.value?.id===p.id ? 600 : 0))/100
}
export function original(p:Product,sku=0) {
  return config.mode==='mock' ? p.price+surcharge(sku)+(flash.value?.id===p.id?0:10) : price(p,sku)
}
export const lineKey = (id:string,sku:number)=>sku ? id+'@'+sku : id
export function stock(p:Product,sku:number) {
  const key=lineKey(p.id,sku)
  const held=state.orders.reduce((sum,o)=>o.status==='cancelled'?sum:
    sum+o.items.reduce((n,l)=>n+(l.key===key?l.qty:0),0),0)
  return Math.max(0,[18,12,9,6][sku]!-held)
}
export function features(p:Product) {
  const paper=p.id==='notebook', cup=p.id==='cup', bag=p.id==='bag'
  if (config.mode!=='mock') return {
    colors:[tr('原色','Natural'),tr('深色','Dark')], sizes:[tr('标准','Standard'),tr('加大','Large')],
    material:tr('以实物为准','See product'), highlights:[p.description], reviews:[],
  }
  return {
    colors:[paper?tr('丁香紫','Lilac'):cup?tr('薄荷绿','Mint'):tr('燕麦色','Oat'),tr('暮夜蓝','Midnight')],
    sizes:paper?['A5','B5']:cup?['350 ml','480 ml']:['32 cm','40 cm'],
    material:paper?tr('再生纸','Recycled paper'):cup?tr('陶瓷 · 硅胶','Ceramic · Silicone'):tr('棉帆布','Cotton canvas'),
    highlights:paper?[tr('平摊装订','Lay-flat binding'),tr('5 mm 方格','5 mm grid')]:
      cup?[tr('细腻釉面','Satin glaze'),tr('隔热杯套','Insulated grip')]:[tr('加固提手','Reinforced straps'),tr('内置小袋','Inner pocket')],
    reviews:[
      {user:tr('小林','Lin'),rating:5,date:'2026-06-12',text:paper?tr('摊开就能写，画图很顺手。','Lies flat for sketching.'):
        cup?tr('杯套握起来很舒服，早晨刚好一杯。','Comfortable grip and just right for my morning coffee.'):tr('通勤装书很稳，钥匙也好找。','Carries my books and keeps my keys handy.')},
      {user:tr('阿遥','Yao'),rating:4,date:'2026-05-28',text:paper?tr('纸张不容易洇墨。','Very little ink bleed.'):
        cup?tr('釉面好清洗，稍微有点重。','Easy to clean, a little heavy.'):tr('提手结实，想再要一个大号。','Sturdy handles. I want the larger size too.')},
    ],
  }
}
export function skuLabel(p:Product,sku:number) {
  const f=features(p)
  return f.colors[Math.floor(sku/2)]+' · '+f.sizes[sku%2]
}
`,
  'src/commerce.ts': `import { computed } from 'vue'
import { tr } from './appearance'
import { cart, state, products, money, add, commit, type Product, type Bill, type Line, type Status, type Address, type Order } from './shop'
import { cents, lineKey, price, stock, refreshSale } from './merchandise'

export function toast(message:string) { uni.showToast({title:message,icon:'none'}) }
export function put(item:Product,sku=0,qty=1) {
  const key=lineKey(item.id,sku)
  if ((cart[key]??0)+qty>stock(item,sku)) {
    toast(tr('已达到库存上限','Stock limit reached'))
    return false
  }
  if (!add(key,qty)) return false
  toast(tr('已加入购物车','Added to cart'))
  return true
}
export function line(key:string,qty:number):Line | undefined {
  const [id,variant]=key.split('@')
  const item=products.find(p=>p.id===id)
  const sku=Number(variant??0)
  if (!item || !Number.isInteger(sku) || sku<0 || sku>3 || key!==lineKey(item.id,sku)) return
  return {key,item,qty,sku,price:price(item,sku)}
}
export const rows=computed(()=>Object.keys(cart).map(k=>line(k,cart[k]!)).filter((l):l is Line=>!!l))
export const selected=computed(()=>rows.value.filter(l=>!state.unchecked.includes(l.key)))
export function toggle(key:string) {
  const keys=new Set(state.unchecked)
  if (keys.has(key)) keys.delete(key)
  else keys.add(key)
  commit({unchecked:[...keys]})
}
export const threshold=99
export const coupons=[{min:0,off:0},{min:49,off:5},{min:129,off:15}]
export function couponName(index:number) {
  const c=coupons[index]!
  return index ? tr('满'+money(c.min)+'减'+money(c.off),money(c.off)+' off '+money(c.min)+'+') : tr('不使用优惠券','No coupon')
}
// 统一以分累计，免邮和优惠券均按优惠前商品小计判断，快递升级另收差价。
export function quote(items:Line[],coupon:number,express=false):Bill {
  const sum=items.reduce((n,l)=>n+cents(l.price)*l.qty,0)
  const c=coupons[coupon]
  const discount=c && sum>=c.min*100 ? c.off : 0
  const shipping=items.length ? (sum>=threshold*100?0:8)+(express?10:0) : 0
  return {subtotal:sum/100,shipping,discount,total:(sum+(shipping-discount)*100)/100}
}
export function available(l:Line) {
  return Number.isSafeInteger(l.qty) && l.qty>0 && l.qty<=stock(l.item,l.sku)
}

export function addressError(a:Address) {
  if (!a.name.trim()) return tr('请填写收货人','Enter the recipient’s name')
  if (!/^\\d{11}$/.test(a.phone)) return tr('请输入 11 位手机号','Enter an 11-digit phone number')
  if (!a.region.trim()) return tr('请填写所在地区','Enter the region')
  if (!a.detail.trim()) return tr('请填写详细地址','Enter the street address')
  return ''
}
export function saveAddress(a:Address,first:boolean) {
  if (addressError(a)) return false
  const others=state.addresses.filter(entry=>entry.id!==a.id)
  return commit({addresses:first ? [a,...others] : [...others,a]})
}
export function placeOrder(items:Line[],direct:boolean,addressId:string,coupon:number,express:boolean,note:string) {
  const address=state.addresses.find(a=>a.id===addressId)
  if (!address || addressError(address)) return false
  refreshSale()
  // 重新读取库存和单价，跨日优惠变更时让买家再次确认。
  const current=items.map(l=>line(l.key,l.qty))
  if (!items.length || new Set(items.map(l=>l.key)).size!==items.length || current.some((l,i)=>
      !l || !available(l) || l.price!==items[i]!.price || l.sku!==items[i]!.sku || l.item.id!==items[i]!.item.id ||
      (!direct && (cart[l.key]!==l.qty || state.unchecked.includes(l.key))))) {
    toast(tr('价格或库存已变化，请核对','Price or stock changed. Review your order.'))
    return false
  }
  const created=Math.max(Date.now(),(state.orders[0]?.created??0)+1)
  const order:Order={id:'YK'+created,created,address:{...address},items:items.map(l=>({...l,item:{...l.item}})),
    status:'pending',bill:quote(items,coupon,express),express,note:note.trim()}
  const next={...cart}
  if (!direct) for (const l of items) delete next[l.key]
  return commit({orders:[order,...state.orders],cart:next,coupon:direct?state.coupon:0})
}
export const reasons=computed(()=>[tr('不再需要','Changed my mind'),tr('商品有瑕疵','Damaged item'),tr('与描述不符','Not as described')])
const allowed:Record<Status,Status[]>={
  pending:['paid','cancelled'],paid:['shipped','cancelled','refund'],
  shipped:['done','refund'],done:['refund'],refund:[],cancelled:[],
}
export function transition(id:string,status:Status,reason?:number) {
  const current=state.orders.find(o=>o.id===id)
  if (!current || !allowed[current.status].includes(status)) return false
  if (status==='refund' && (reason===undefined || !reasons.value[reason])) return false
  return commit({orders:state.orders.map(o=>o.id===id?{...o,status,reason}:o)})
}
`,
  'src/components/Stepper.vue': `<script setup lang="ts">
import { tr } from '../appearance'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ qty:number; max:number }>()
defineEmits<{ change:[qty:number] }>()
</script>
<template>
  <view class="stepper">
    <button class="btn plus" :disabled="qty<=1 || !max" :aria-label="tr('减少一件','Remove one')" @click="$emit('change',Math.min(max,qty-1))">−</button>
    <text class="label">{{ qty }}</text>
    <button class="btn plus" :disabled="qty>=max" :aria-label="tr('增加一件','Add one')" @click="$emit('change',qty+1)">＋</button>
  </view>
</template>
`,
  'src/components/Receipt.vue': `<script setup lang="ts">
import { ref } from 'vue'
import { tr } from '../appearance'
import { money, type Bill } from '../shop'
import { coupons, couponName, threshold } from '../commerce'
import Sheet from './Sheet.vue'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ bill:Bill; coupon:number }>()
const emit=defineEmits<{ choose:[index:number] }>()
const open=ref(false)
function choose(i:number) { emit('choose',i); open.value=false }
</script>
<template>
  <view class="stack block panel">
    <view class="stack tight">
      <text class="secondary">{{ bill.subtotal>=threshold?tr('已享标准配送免邮','Free standard delivery'):
        tr('再购 '+money(threshold-bill.subtotal)+' 享标准配送免邮',money(threshold-bill.subtotal)+' to free standard shipping') }}</text>
      <view class="track"><view class="progress" :style="{width:Math.min(100,bill.subtotal/threshold*100)+'%'}"></view></view>
    </view>
    <button class="btn between ruled" @click="open=true">
      <text>{{ tr('优惠券','Coupon') }}</text><text class="tag">{{ coupon && !bill.discount?tr('未达门槛','Not eligible'):couponName(coupon) }} ›</text>
    </button>
    <view class="between"><text class="secondary">{{ tr('商品小计','Subtotal') }}</text>{{ money(bill.subtotal) }}</view>
    <view class="between"><text class="secondary">{{ tr('运费','Shipping') }}</text>{{ money(bill.shipping) }}</view>
    <view class="between"><text class="secondary">{{ tr('优惠','Discount') }}</text>−{{ money(bill.discount) }}</view>
    <view class="between ruled"><text class="label">{{ tr('应付合计','Total due') }}</text><text class="heading brand">{{ money(bill.total) }}</text></view>
  </view>
  <Sheet v-if="open" :title="tr('选择优惠券','Choose a coupon')" @close="open=false">
    <view class="stack form">
      <button v-for="(c,i) in coupons" :key="c.min" class="btn pill between" :disabled="bill.subtotal<c.min" :class="{picked:i===coupon}" @click="choose(i)">
        {{ couponName(i) }}<text>{{ bill.subtotal<c.min?tr('未达门槛','Not eligible'):i===coupon?'✓':'' }}</text>
      </button>
    </view>
  </Sheet>
</template>
`,
  'src/components/AddressBook.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { tr } from '../appearance'
import { state, commit, type Address } from '../shop'
import { saveAddress, addressError } from '../commerce'
import Sheet from './Sheet.vue'
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{ choosing?:boolean; current?:string }>()
const emit=defineEmits<{ choose:[id:string] }>()
const draft=ref<Address>()
const submitted=ref(false)
const first=ref(false)
const deleting=ref('')
const problem=computed(()=>submitted.value && draft.value ? addressError(draft.value) : '')
function edit(a?:Address) {
  draft.value=a?{...a}:{id:'',name:'',phone:'',region:'',detail:''}
  first.value=!state.addresses.length || state.addresses[0]?.id===a?.id
  submitted.value=false
}
function save() {
  submitted.value=true
  const a=draft.value
  if (!a || addressError(a)) return
  const next={id:a.id||String(Date.now()),name:a.name.trim(),phone:a.phone,region:a.region.trim(),detail:a.detail.trim()}
  if (!saveAddress(next,first.value)) return
  draft.value=undefined
  if (props.choosing) emit('choose',next.id)
}
function remove() {
  if (commit({addresses:state.addresses.filter(a=>a.id!==deleting.value)})) deleting.value=''
}
</script>
<template>
  <view class="stack">
    <text v-if="!state.addresses.length" class="empty panel">{{ tr('暂无地址，请添加收货信息。','Add your first delivery address.') }}</text>
    <view v-for="(a,i) in state.addresses" :key="a.id" class="panel block stack">
      <view class="between">
        <text class="label">{{ a.name }} · {{ a.phone }}</text>
        <text v-if="!i" class="tag">{{ tr('默认','Default') }}</text>
      </view>
      <text class="secondary">{{ a.region }} {{ a.detail }}</text>
      <view class="inline ruled">
        <button v-if="i" class="btn small brand" @click="saveAddress(a,true)">{{ tr('设为默认','Set default') }}</button>
        <button class="btn small" @click="edit(a)">{{ tr('编辑','Edit') }}</button>
        <button class="btn small" @click="deleting=a.id">{{ tr('删除','Delete') }}</button>
        <button v-if="choosing" class="btn small primary" @click="emit('choose',a.id)">{{ a.id===current?tr('已选 ✓','Selected ✓'):tr('选用','Select') }}</button>
      </view>
    </view>
    <button class="btn primary" @click="edit()">＋ {{ tr('新增地址','Add address') }}</button>
    <Sheet v-if="draft" :title="draft.id?tr('编辑地址','Edit address'):tr('新增地址','Add address')" @close="draft=undefined">
      <view class="stack form">
        <input v-model="draft.name" class="search" :maxlength="32" :placeholder="tr('收货人姓名','Recipient name')"/>
        <input v-model="draft.phone" class="search" type="number" :maxlength="11" :placeholder="tr('11 位手机号','11-digit phone')"/>
        <input v-model="draft.region" class="search" :maxlength="80" :placeholder="tr('省 / 市 / 区','Province, city and district')"/>
        <input v-model="draft.detail" class="search" :maxlength="120" :placeholder="tr('详细地址，街道及门牌号','Street and unit number')"/>
        <button class="btn check-label" role="checkbox" :aria-checked="first" :disabled="!state.addresses.length || (state.addresses.length===1 && !!draft.id)" @click="first=!first">
          <text class="tick" :class="{checked:first}">{{ first?'✓':'' }}</text>{{ tr('设为默认地址','Make default') }}
        </button>
        <text v-if="problem" class="notice" role="alert">{{ problem }}</text>
        <button class="btn primary" @click="save">{{ tr('保存地址','Save address') }}</button>
      </view>
    </Sheet>
    <Sheet v-if="deleting" :title="tr('删除这个地址？','Delete this address?')" @close="deleting=''">
      <view class="choices form">
        <button class="btn soft" @click="deleting=''">{{ tr('取消','Cancel') }}</button>
        <button class="btn primary" @click="remove">{{ tr('确认删除','Delete') }}</button>
      </view>
    </Sheet>
  </view>
</template>
`,
  'src/components/Orders.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { tr } from '../appearance'
import { money, state, type Status } from '../shop'
import { reasons, transition } from '../commerce'
import LineItems from './LineItems.vue'
import Sheet from './Sheet.vue'
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{ initial:Status|'' }>()
const filter=ref(props.initial)
const refund=ref('')
const cancel=ref('')
const reason=ref(0)
const labels=computed<Record<Status|'',string>>(()=>({
  '':tr('全部','All'),pending:tr('待付款','Unpaid'),paid:tr('待发货','Paid'),shipped:tr('待收货','Shipped'),
  done:tr('已完成','Completed'),refund:tr('售后','Returns'),cancelled:tr('已取消','Cancelled'),
}))
const tabs: (Status|'')[]=['','pending','paid','shipped','done','refund']
const list=computed(()=>state.orders.filter(o=>!filter.value || o.status===filter.value))
function timestamp(ms:number) {
  const d=new Date(ms)
  const pad=(n:number)=>String(n).padStart(2,'0')
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+' '+pad(d.getHours())+':'+pad(d.getMinutes())
}
function change(id:string,status:Status) {
  if (!transition(id,status,status==='refund'?reason.value:undefined)) return
  cancel.value=refund.value=''
  reason.value=0
  if (filter.value) filter.value=status==='cancelled'?'':status
}
</script>
<template>
  <view class="stack">
    <view class="choices">
      <button v-for="tab in tabs" :key="tab" class="btn pill" :class="{picked:filter===tab}" :aria-pressed="filter===tab" @click="filter=tab">{{ labels[tab] }}</button>
    </view>
    <view v-if="!list.length" class="panel empty">{{ tr('暂无相关订单','No orders here yet') }}</view>
    <view v-for="o in list" :key="o.id" class="panel block stack">
      <view class="between">
        <view class="stack tight"><text class="label">{{ o.id }}</text><text class="secondary">{{ timestamp(o.created) }}</text></view>
        <text class="tag">{{ o.status==='refund'?tr('退款审核中','Refund in review'):labels[o.status] }}</text>
      </view>
      <LineItems :items="o.items"/>
      <view class="stack tight ruled">
        <text>{{ o.address.name }} · {{ o.address.phone }}</text>
        <text class="secondary">{{ o.address.region }} {{ o.address.detail }}</text>
        <text v-if="o.note" class="secondary">{{ tr('备注','Note') }} · {{ o.note }}</text>
        <text v-if="o.reason!==undefined" class="brand">{{ tr('售后原因','Reason') }} · {{ reasons[o.reason] }}</text>
      </view>
      <view class="between">
        <text class="secondary">{{ o.express?tr('加急配送','Express'):tr('标准配送','Standard') }} {{ money(o.bill.shipping) }} · {{ tr('优惠','Saved') }} {{ money(o.bill.discount) }}</text>
        <text class="label">{{ tr('合计','Total') }} {{ money(o.bill.total) }}</text>
      </view>
      <view v-if="o.status!=='cancelled' && o.status!=='refund'" class="actions inline ruled">
        <button v-if="o.status==='pending'||o.status==='paid'" class="btn small" @click="cancel=o.id">{{ tr('取消订单','Cancel order') }}</button>
        <button v-if="o.status!=='pending'" class="btn small soft" @click="refund=o.id">{{ tr('申请售后','Request refund') }}</button>
        <button v-if="o.status==='pending'" class="btn small primary" @click="change(o.id,'paid')">{{ tr('立即付款（模拟）','Pay now (demo)') }}</button>
        <button v-if="o.status==='paid'" class="btn small primary" @click="change(o.id,'shipped')">{{ tr('模拟发货','Simulate dispatch') }}</button>
        <button v-if="o.status==='shipped'" class="btn small primary" @click="change(o.id,'done')">{{ tr('确认收货','Confirm receipt') }}</button>
      </view>
    </view>
    <Sheet v-if="refund" :title="tr('选择售后原因','Reason for refund')" @close="refund=''">
      <view class="stack form">
        <button v-for="(r,i) in reasons" :key="r" class="btn pill" :class="{picked:reason===i}" :aria-pressed="reason===i" @click="reason=i">{{ r }}</button>
        <button class="btn primary" @click="change(refund,'refund')">{{ tr('提交退款申请','Submit refund request') }}</button>
      </view>
    </Sheet>
    <Sheet v-if="cancel" :title="tr('确认取消此订单？','Cancel this order?')" @close="cancel=''">
      <view class="choices form">
        <button class="btn soft" @click="cancel=''">{{ tr('保留订单','Keep order') }}</button>
        <button class="btn primary" @click="change(cancel,'cancelled')">{{ tr('确认取消','Confirm cancellation') }}</button>
      </view>
    </Sheet>
  </view>
</template>
`,
  'src/components/Sheet.vue': `<script setup lang="ts">
import { getCurrentInstance, onMounted, onUnmounted, ref, watch } from 'vue'
import { storage } from '../shop'
import { prefs, reduced, tr } from '../appearance'
// #ifdef H5
import { bindMouseDrag } from '../motion'
// #endif
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{ title:string; draggable?:boolean; closing?:boolean }>()
const emit=defineEmits<{ close:[] }>()
const visible=ref(reduced.value)
const dragging=ref(false)
const offset=ref(0)
let timer:ReturnType<typeof setTimeout>
let leaving=false
let origin=0, sample=0, time=0, velocity=0
onMounted(()=>{
  if (!visible.value) timer=setTimeout(()=>{visible.value=true},24)
})
onUnmounted(()=>clearTimeout(timer))
function dismiss() {
  if (leaving) return
  leaving=true
  clearTimeout(timer)
  dragging.value=false
  visible.value=false
  if (reduced.value || !props.draggable) emit('close')
  else timer=setTimeout(()=>emit('close'),prefs.motion===1?160:260)
}
// 减弱动效时会同步清空父组件的商品，需等本次插槽渲染完成再关闭。
watch(()=>props.closing,closing=>{ if (closing) dismiss() },{flush:'post'})
watch(reduced,instant=>{
  if (!instant) return
  clearTimeout(timer)
  if (leaving) emit('close')
  else visible.value=true
},{flush:'post'})
function start(y:number) {
  if (!props.draggable || leaving) return
  origin=sample=y
  velocity=0
  time=Date.now()
  dragging.value=true
}
function move(y:number) {
  if (!dragging.value) return
  const distance=y-origin
  offset.value=distance<0?Math.max(-22,distance*.18):distance
  const now=Date.now()
  if (now>time) velocity=(y-sample)/(now-time)
  time=now
  sample=y
}
function release(cancelled=false) {
  if (!dragging.value) return
  dragging.value=false
  const flick=Date.now()-time<90 && velocity>.65 && offset.value>20
  if (!cancelled && (offset.value>110 || flick)) dismiss()
  else offset.value=0
}
function touch(event:TouchEvent) {
  if (event.touches.length!==1) return release(true)
  const y=event.touches[0]!.clientY
  if (event.type==='touchstart') start(y)
  else move(y)
}
// #ifdef H5
const vm=getCurrentInstance()!.proxy
let unbind:(()=>void)|undefined
let overflow=''
// uni-button 在 H5 渲染为自定义元素，显式加入弹层的键盘导航顺序。
let previous:HTMLElement|null
let dialog:HTMLElement|null
function keys(event:KeyboardEvent) {
  if (event.key==='Escape') { dismiss(); return }
  if (!dialog) return
  const controls=Array.from(dialog.querySelectorAll<HTMLElement>('uni-button:not([disabled]),input,textarea'))
  const active=document.activeElement
  if (event.key==='Tab' && controls.length) {
    event.preventDefault()
    const index=controls.findIndex(el=>el===active)
    controls[(index+(event.shiftKey?-1:1)+controls.length)%controls.length]?.focus()
  } else if ((event.key==='Enter'||event.key===' ') && active instanceof HTMLElement && active.matches('uni-button')) {
    event.preventDefault()
    active.click()
  }
}
onMounted(()=>{
  overflow=document.body.style.overflow
  document.body.style.overflow='hidden'
  previous=document.activeElement as HTMLElement|null
  dialog=vm?.$el.querySelector('.sheet')
  const grip=dialog?.querySelector<HTMLElement>('.sheet-grip')
  if (grip) unbind=bindMouseDrag(grip,e=>start(e.clientY),e=>move(e.clientY),release)
  dialog?.querySelectorAll('uni-button').forEach(el=>el.setAttribute('tabindex','0'))
  dialog?.querySelector<HTMLElement>('uni-button')?.focus({preventScroll:true})
  document.addEventListener('keydown',keys)
})
onUnmounted(()=>{
  document.body.style.overflow=overflow
  unbind?.()
  document.removeEventListener('keydown',keys)
  previous?.focus({preventScroll:true})
})
// #endif
</script>
<template>
  <view class="shade cover" :class="{dragging,leaving:!visible}">
    <view class="sheet-backdrop" :style="{opacity:visible?Math.max(.12,1-offset/420):0}"
      @click="dismiss" @touchmove.stop.prevent @wheel.stop.prevent></view>
    <view class="sheet" :class="{draggable}" role="dialog" aria-modal="true" :aria-label="title"
      :style="{transform:visible?'translate3d(0,'+offset+'px,0)':'translate3d(0,115%,0)'}">
      <view v-if="draggable" class="sheet-grip" aria-hidden="true" @touchstart="touch"
        @touchmove.stop.prevent="touch" @touchend="release()" @touchcancel="release(true)">
        <view class="grip-bar"></view>
      </view>
      <view class="between"><text class="heading">{{ title }}</text>
        <button class="btn square" :aria-label="tr('关闭','Close')" @click="dismiss">×</button>
      </view>
      <text v-if="storage.failed" class="notice">{{ tr('保存失败，请检查本机空间并重试。','Save failed. Check device storage and retry.') }}</text>
      <scroll-view scroll-y class="sheet-body"><slot/></scroll-view>
    </view>
  </view>
</template>
`,
  'src/components/LineItems.vue': `<script setup lang="ts">
import { nameOf } from '../navigation'
import { skuLabel } from '../merchandise'
import { money, type Line } from '../shop'
import ProductArt from './ProductArt.vue'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ items:Line[] }>()
</script>
<template>
  <view class="stack">
    <view v-for="l in items" :key="l.key" class="basket-item">
      <view class="thumb"><ProductArt :product-id="l.item.id" :sku="l.sku"/></view>
      <view class="summary stack tight">
        <text class="label">{{ nameOf(l.item) }}</text>
        <text class="secondary">{{ skuLabel(l.item,l.sku) }} × {{ l.qty }}</text>
      </view>
      <text class="price">{{ money(l.price*l.qty) }}</text>
    </view>
  </view>
</template>
`,
  'src/navigation.ts': `import { tr } from './appearance'
import { computed, ref } from 'vue'
import { cart, products, loadProducts, type Product } from './shop'
import { rows, quote } from './commerce'
import config from './template-config.json'

const labels: Record<string, [string,string]> = {
  notebook:['Grid notebook','A5 recycled paper for everyday ideas.'],
  cup:['Travel tumbler','A glazed ceramic cup for home and travel.'],
  bag:['Canvas tote','Lightweight, durable everyday storage.'],
}
export const title = computed(() => config.name === '日常好物' ? tr(config.name,'Everyday') : config.name)
export const nameOf = (item:Product) => config.mode === 'mock' ? tr(item.name, labels[item.id]?.[0]??item.name) : item.name
export const description = (item:Product) => config.mode === 'mock' ? tr(item.description, labels[item.id]?.[1]??item.description) : item.description
export const count = computed(() => Object.values(cart).reduce((a,b) => a+b,0))
export const total = computed(()=>quote(rows.value,0).subtotal)
export const loading = ref(false)
export const error = ref(false)
export async function load() {
  if (loading.value || products.length) return
  loading.value = true
  error.value = false
  try { await loadProducts() }
  catch { error.value = true }
  finally { loading.value = false }
}

function fail() { uni.showToast({ title: tr('无法打开页面，请重试','Unable to open page'), icon:'none' }) }
export function go(page:string,query='') { uni.reLaunch({url:'/pages/'+page+'/index'+query, fail}) }
export function detail(id:string) { uni.navigateTo({url:'/pages/detail/index?id='+encodeURIComponent(id), fail}) }
export function back() { uni.navigateBack({fail:() => go('list')}) }
export function buy(key:string,qty:number) {
  uni.navigateTo({url:'/pages/cart/index?buy='+encodeURIComponent(key)+'&qty='+qty,fail})
}
`,
  'src/components/StoreShell.vue': `<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch } from 'vue'
import { prefs, reduced, dark, tokens, tr, wallpaper } from '../appearance'
import { count, go, back, title } from '../navigation'
import { storage, restoreShop } from '../shop'
import FlyLayer from './FlyLayer.vue'
import { center, type Flight } from '../motion'
import Preferences from './Preferences.vue'
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{ page:string; flight?:Flight }>()
const vm=getCurrentInstance()!.proxy
// #ifdef H5
// uni-button 是自定义元素。只代理本页面可聚焦的按钮，弹层自行管理焦点与按键。
let root:HTMLElement|undefined
function activate(event:KeyboardEvent) {
  if (event.key!=='Enter' && event.key!==' ') return
  const button=event.target
  if (!(button instanceof HTMLElement) || !button.matches('uni-button[tabindex="0"]:not([disabled])') ||
      button.closest('.sheet') || event.defaultPrevented) return
  // 打开面板时焦点移至关闭按钮，不能让同一个 Enter 再冒泡到新建的弹层。
  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) button.click()
}
onMounted(()=>{
  root=vm?.$el
  root?.addEventListener('keydown',activate)
})
onUnmounted(()=>root?.removeEventListener('keydown',activate))
// #endif
const route=ref<Flight>()
const bouncing=ref(false)
let settle:ReturnType<typeof setTimeout>
function bounce() {
  clearTimeout(settle)
  bouncing.value=true
  settle=setTimeout(()=>{bouncing.value=false},200)
}
watch(()=>props.flight,async flight=>{
  if (!flight || reduced.value) return
  const to=flight.to ?? await center(vm,'.tab-cart .icon-cart')
  if (!reduced.value && to) route.value={from:flight.from,to}
})
watch(reduced,value=>{ if (value) bouncing.value=false })
onUnmounted(()=>clearTimeout(settle))
const open = ref(false)
const tabs = computed(() => [
  {id:'index', label:tr('精选','Home')}, {id:'list', label:tr('商品','Catalog')},
  {id:'cart', label:tr('购物车','Cart')}, {id:'profile', label:tr('我的','Profile')},
])
const top = ref(0)
// #ifdef MP-WEIXIN
top.value = uni.getMenuButtonBoundingClientRect().bottom + 4
// #endif
</script>
<template>
  <view class="store" :class="['style-'+prefs.style,'layout-'+prefs.layout,'surface-'+prefs.surface,{dark,bouncing}]" :style="tokens"
    :data-motion="reduced?'reduced':prefs.motion===1?'subtle':'spring'">
    <view v-if="prefs.style===2" class="wall" :class="{heroWall:prefs.crop}" :style="{background:wallpaper,filter:'blur('+prefs.blur+'px)',opacity:1-prefs.scrim/100}"></view>
    <view class="wrap" :style="{'--shop-top':top+'px',paddingTop:top+'px'}">
      <view class="shop-header">
        <button v-if="page==='detail'" class="btn square" :aria-label="tr('返回','Back')" @click="back">←</button>
        <view v-else class="mark"><view class="mark-cut"></view></view>
        <text class="shop-title">{{ title }}</text>
        <button class="btn lang" @click="prefs.lang=1-prefs.lang">{{ tr('EN','中') }}</button>
        <button class="btn square appearance" :aria-label="tr('外观与语言','Appearance & language')" @click="open=true">
          <view class="paint"></view>
        </button>
      </view>
      <button v-if="storage.unreadable" class="btn notice" @click="restoreShop">{{ tr('本地数据读取失败，点此重试','Unable to read local data. Tap to retry.') }}</button>
      <text v-else-if="storage.failed" class="notice">{{ tr('未能保存，请检查本机空间并重试。','Save failed. Check device storage and retry.') }}</text>
      <slot/>
      <view v-if="page!=='detail'" class="tabs">
        <button v-for="tab in tabs" :key="tab.id" class="btn tab" tabindex="0" :class="['tab-'+tab.id,{active:page===tab.id}]" @click="page!==tab.id && go(tab.id)">
          <view class="symbol" :class="'icon-'+tab.id"></view>
          <text>{{ tab.label }}</text><text v-if="tab.id==='cart' && count" class="badge" aria-live="polite">{{ count>99?'99+':count }}</text>
        </button>
      </view>
    </view>
    <FlyLayer :flight="route" @land="bounce"/>
    <Preferences v-if="open" :top="top" @close="open=false"/>
  </view>
</template>
`,
  'src/components/ProductArt.vue': `<script setup lang="ts">
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ productId:string; sku?:number }>()
</script>
<template>
  <view class="art" :class="['art-'+productId, {midnight:(sku??0)>=2,largeArt:(sku??0)%2===1}]">
    <view v-if="productId==='notebook'" class="book"><view class="elastic"></view><view class="edition">N° 01</view></view>
    <view v-else-if="productId==='cup'" class="cup"><view class="lid"></view><view class="sleeve">D A Y</view></view>
    <view v-else class="bag"><view class="handles"></view><view class="print"></view></view>
  </view>
</template>
`,
  'src/components/Catalog.vue': `<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { tr } from '../appearance'
import { products, money, type Product } from '../shop'
import { categories, category, sales, price, original, stock, flash, countdown } from '../merchandise'
import type { Flight } from '../motion'
import Sheet from './Sheet.vue'
import ProductOptions from './ProductOptions.vue'
import { loading, error, load, detail, go, nameOf, description } from '../navigation'
import ProductArt from './ProductArt.vue'
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{ home?:boolean; category?:string }>()
defineEmits<{added:[flight:Flight]}>()
const chosen=ref<Product>()
const closing=ref(false)
function closeOptions() {
  chosen.value=undefined
  closing.value=false
}
function inStock(item:Product) {
  return [0,1,2,3].some(sku=>stock(item,sku)>0)
}
const query=ref('')
const tab=ref('')
watch(()=>props.category,value=>{tab.value=value??''},{immediate:true})
const indicator=computed(()=>({
  width:100/categories.value.length+'%',
  transform:'translateX('+100*Math.max(0,categories.value.findIndex(c=>c.id===tab.value))+'%)',
}))
const sort=ref(0)
const sorts=computed(()=>[tr('综合','Default'),tr('销量','Sales'),tr('价格 ↑','Price ↑'),tr('价格 ↓','Price ↓')])
const found=computed(()=>{
  const keyword=query.value.trim().toLowerCase()
  const result=products.filter(p=>(!tab.value || category(p)===tab.value) && (nameOf(p)+description(p)).toLowerCase().includes(keyword))
  if (sort.value===1) result.sort((a,b)=>sales(b)-sales(a))
  if (sort.value>=2) result.sort((a,b)=>(price(a)-price(b))*(sort.value===2?1:-1))
  return result
})
void load()
</script>
<template>
  <view v-if="home" class="stack">
    <view class="campaign panel">
      <view class="campaign-copy">
        <text class="eyebrow">{{ tr('每日精选','DAY BY DAY') }}</text>
        <text class="headline">{{ tr('日常里的','Little things,') }}</text>
        <text class="headline brand">{{ tr('小确幸。','daily joys.') }}</text>
        <button class="btn primary explore" @click="go('list')">{{ tr('浏览全部','Explore') }}　→</button>
      </view>
      <view class="still"><view class="plinth"></view><ProductArt product-id="cup"/></view>
    </view>
    <view class="quick-grid">
      <button v-for="c in categories" :key="c.id" class="btn shortcut" @click="go('list','?category='+c.id)">
        <view class="shortcut-icon"><view class="symbol" :class="'icon-'+(c.id||'list')"></view></view>
        {{ c.label }}
      </button>
    </view>
    <button v-if="flash" class="btn panel deal" @click="detail(flash.id)">
      <view class="stack tight"><text class="label">{{ tr('限时秒杀','Flash sale') }}</text><text class="clock">{{ countdown }}</text></view>
      <view class="deal-copy"><text class="label">{{ nameOf(flash) }}</text>
        <view class="inline"><text class="price">{{ money(price(flash)) }}</text><text class="was">{{ money(flash.price) }}</text></view>
      </view>
      <view class="deal-art"><ProductArt :product-id="flash.id"/></view>
    </button>
  </view>
  <view class="section">
    <text class="heading">{{ home?tr('本期精选','Our picks'):tr('全部商品','Catalog') }}</text>
    <button v-if="home" class="btn brand more" @click="go('list')">{{ tr('查看全部','View all') }}　→</button>
    <text v-else class="secondary">{{ found.length }} {{ tr('件商品','items') }}</text>
  </view>
  <template v-if="!home">
    <input v-model="query" class="search panel" confirm-type="search" :placeholder="tr('搜索名称或描述','Search by name or description')" />
    <view class="category-strip">
      <view class="category-indicator" :style="indicator" aria-hidden="true"></view>
      <button v-for="c in categories" :key="c.id" class="btn category" tabindex="0" :class="{brand:tab===c.id}" :aria-pressed="tab===c.id" @click="tab=c.id">{{ c.label }}</button>
    </view>
    <view class="choices sorting filters">
      <button v-for="(label,i) in sorts" :key="label" class="btn sort" :class="{brand:sort===i}" :aria-pressed="sort===i" @click="sort=i">{{ label }}</button>
    </view>
  </template>
  <view v-if="loading" class="empty">{{ tr('正在加载…','Loading…') }}</view>
  <view v-else-if="error" class="empty">{{ tr('商品加载失败','Could not load products') }}<button class="btn brand" @click="load">{{ tr('重试','Retry') }}</button></view>
  <view v-else-if="!found.length" class="empty panel">{{ tr('暂无匹配商品','No matching products') }}
    <button v-if="query||tab" class="btn brand" @click="query='';tab=''">{{ tr('清除筛选','Clear filters') }}</button>
  </view>
  <view v-else class="products" :class="{listing:!home}">
    <view v-for="item in found" :key="item.id" class="panel product">
      <button class="btn inspect" @click="detail(item.id)">
        <view class="product-art"><ProductArt :product-id="item.id"/></view>
        <view class="summary"><text class="item-name">{{ nameOf(item) }}</text>
          <text class="description secondary">{{ description(item) }}</text>
          <text class="sold">{{ tr('已售 ','Sold ') }}{{ sales(item) }}</text>
        </view>
      </button>
      <view class="buy-row">
        <view class="inline"><text class="price">{{ money(price(item)) }}</text>
          <text v-if="original(item)>price(item)" class="was">{{ money(original(item)) }}</text>
        </view>
        <button class="btn plus" :disabled="!inStock(item)" aria-haspopup="dialog" tabindex="0" :aria-label="tr('加入购物车 ','Add to cart ')+nameOf(item)" @click="chosen=item">{{ inStock(item)?'＋':'–' }}</button>
      </view>
    </view>
  </view>
  <Sheet v-if="chosen" draggable :closing="closing" :title="tr('选择规格','Choose options')" @close="closeOptions">
    <ProductOptions :item="chosen" sheet @added="$emit('added',$event)" @done="closing=true"/>
  </Sheet>
</template>
`,
  'src/pages/index/index.vue': `<script setup lang="ts">
import { ref } from 'vue'
import type { Flight } from '../../motion'
import StoreShell from '../../components/StoreShell.vue'
import Catalog from '../../components/Catalog.vue'
const flight=ref<Flight>()
</script>
<template><StoreShell :flight="flight" page="index"><Catalog @added="flight=$event" home/></StoreShell></template>
`,
  'src/pages/list/index.vue': `<script setup lang="ts">
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import type { Flight } from '../../motion'
import StoreShell from '../../components/StoreShell.vue'
import Catalog from '../../components/Catalog.vue'
const category=ref('')
onLoad(query=>{category.value=String(query?.category??'')})
const flight=ref<Flight>()
</script>
<template><StoreShell :flight="flight" page="list"><Catalog @added="flight=$event" :category="category"/></StoreShell></template>
`,
  'src/pages/detail/index.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import type { Flight } from '../../motion'
import StoreShell from '../../components/StoreShell.vue'
import ProductGallery from '../../components/ProductGallery.vue'
import ProductOptions from '../../components/ProductOptions.vue'
import { products } from '../../shop'
import { features, lineKey } from '../../merchandise'
import { load, loading, error } from '../../navigation'
import { tr } from '../../appearance'
const id=ref('')
const item=computed(()=>products.find(p=>p.id===id.value))
const info=computed(()=>item.value && features(item.value))
const sku=ref(0)
onLoad(query=>{ id.value=String(query?.id??''); void load() })
const flight=ref<Flight>()
</script>
<template>
  <StoreShell :flight="flight" page="detail">
    <view v-if="loading" class="empty">{{ tr('正在加载…','Loading…') }}</view>
    <view v-else-if="error" class="empty">{{ tr('商品加载失败','Could not load products') }}<button class="btn brand" @click="load">{{ tr('重试','Retry') }}</button></view>
    <view v-else-if="item && info" class="stack">
      <view class="panel detail">
        <ProductGallery :product-id="item.id" :sku="sku"/>
        <ProductOptions :item="item" @change="sku=$event" @added="flight=$event"/>
      </view>
      <view class="panel block stack">
        <text class="heading">{{ tr('商品亮点','Highlights') }}</text>
        <view class="inline"><text v-for="point in info.highlights" :key="point" class="tag">{{ point }}</text></view>
        <view class="between ruled"><text class="secondary">{{ tr('材质','Material') }}</text>{{ info.material }}</view>
        <view class="between ruled"><text class="secondary">{{ tr('尺寸 / 容量','Size / capacity') }}</text>{{ info.sizes[sku%2] }}</view>
        <view class="between ruled"><text class="secondary">{{ tr('商品编号','SKU') }}</text>{{ lineKey(item.id,sku) }}</view>
      </view>
      <view class="panel block stack">
        <text class="heading">{{ tr('买家评价','Reviews') }} · {{ info.reviews.length }}</text>
        <text v-if="!info.reviews.length" class="secondary">{{ tr('还没有评价','No reviews yet') }}</text>
        <view v-for="review in info.reviews" :key="review.date" class="stack tight ruled">
          <view class="between"><text class="label">{{ review.user }}</text><text class="secondary">{{ review.date }}</text></view>
          <text class="brand">{{ '★★★★★'.slice(0,review.rating)+'☆☆☆☆☆'.slice(review.rating) }}</text>
          <text>{{ review.text }}</text>
        </view>
      </view>
    </view>
    <view v-else class="empty">{{ tr('商品暂不可用','Product unavailable') }}</view>
  </StoreShell>
</template>
`,
  'src/pages/cart/index.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import StoreShell from '../../components/StoreShell.vue'
import CartRow from '../../components/CartRow.vue'
import AddressBook from '../../components/AddressBook.vue'
import LineItems from '../../components/LineItems.vue'
import Receipt from '../../components/Receipt.vue'
import { cart, state, commit, money } from '../../shop'
import { rows, selected, quote, line, available, placeOrder, toast } from '../../commerce'
import { load, loading, error, count, go, back } from '../../navigation'
import { tr } from '../../appearance'

const activeRow=ref('')
const checkout=ref(false)
const direct=ref('')
const qty=ref(1)
const choosing=ref(false)
const addressId=ref('')
const express=ref(false)
const note=ref('')
const directCoupon=ref(0)
const busy=ref(false)
const address=computed(()=>state.addresses.find(a=>a.id===addressId.value)??state.addresses[0])
const coupon=computed(()=>direct.value?directCoupon.value:state.coupon)
const all=computed(()=>!!rows.value.length && selected.value.length===rows.value.length)
const missing=computed(()=>Object.keys(cart).filter(key=>!rows.value.some(l=>l.key===key)))
const items=computed(()=>{
  if (!direct.value) return selected.value
  const one=line(direct.value,qty.value)
  return one?[one]:[]
})
const ready=computed(()=>items.value.length>0 && items.value.every(available))
const bill=computed(()=>quote(items.value,coupon.value,checkout.value && express.value))
onLoad(query=>{
  if (query?.buy) {
    direct.value=String(query.buy).replace('%40','@')
    const requested=Number(query.qty??1)
    qty.value=Number.isSafeInteger(requested) && requested>0?requested:1
    checkout.value=true
  }
  void load()
})
function chooseCoupon(i:number) {
  if (direct.value) directCoupon.value=i
  else commit({coupon:i})
}
function chooseAddress(id:string) { addressId.value=id; choosing.value=false }
function toTop() { uni.pageScrollTo({scrollTop:0,duration:0}) }
function toggleAll() { commit({unchecked:all.value?rows.value.map(l=>l.key):[]}) }
function submit() {
  if (!checkout.value) { activeRow.value=''; checkout.value=true; toTop(); return }
  if (busy.value || !ready.value) return
  if (!address.value) { choosing.value=true; toTop(); return }
  busy.value=true
  if (!placeOrder(items.value,!!direct.value,address.value.id,coupon.value,express.value,note.value)) {
    busy.value=false
    return
  }
  toast(tr('订单已创建','Order placed'))
  go('profile','?view=orders')
}
function leave() {
  if (choosing.value) choosing.value=false
  else if (direct.value) back()
  else checkout.value=false
  toTop()
}
</script>
<template>
  <StoreShell page="cart">
    <view class="stack flow">
      <view class="between">
        <text class="heading">{{ choosing?tr('选择收货地址','Select address'):checkout?tr('确认订单','Checkout'):tr('购物车','Cart')+' ('+count+')' }}</text>
        <button v-if="checkout" class="btn brand" @click="leave">← {{ tr('返回','Back') }}</button>
        <button v-else-if="rows.length" class="btn check-label" role="checkbox" :aria-checked="all" @click="toggleAll">
          <text class="tick" :class="{checked:all}">{{ all?'✓':'' }}</text>{{ tr('全选','Select all') }}
        </button>
      </view>
      <view v-if="loading" class="empty">{{ tr('正在加载…','Loading…') }}</view>
      <view v-else-if="error" class="empty">{{ tr('商品加载失败','Could not load products') }}<button class="btn brand" @click="load">{{ tr('重试','Retry') }}</button></view>
      <AddressBook v-else-if="choosing" choosing :current="address?.id" @choose="chooseAddress"/>
      <template v-else>
        <template v-if="!checkout">
          <CartRow v-for="l in rows" :key="l.key" :row-key="l.key" :line="l" :active="activeRow===l.key" @activate="activeRow=$event"/>
          <CartRow v-for="key in missing" :key="key" :row-key="key" :active="activeRow===key" @activate="activeRow=$event"/>
        </template>
        <template v-else-if="items.length">
          <button class="btn panel block address" @click="choosing=true;toTop()">
            <text class="label">{{ address?address.name+' · '+address.phone:tr('＋ 添加收货地址','＋ Add delivery address') }}</text>
            <text v-if="address" class="secondary">{{ address.region }} {{ address.detail }}</text>
            <text class="brand small">{{ tr('选择收货地址','Select address') }} →</text>
          </button>
          <view class="panel block stack">
            <LineItems :items="items"/>
            <text v-if="!ready" class="notice">{{ tr('库存不足，请返回重新选择。','Not enough stock. Go back and adjust your order.') }}</text>
            <view class="choices ruled">
              <button class="btn pill" :aria-pressed="!express" :class="{picked:!express}" @click="express=false">{{ tr('标准配送','Standard') }}</button>
              <button class="btn pill" :aria-pressed="express" :class="{picked:express}" @click="express=true">{{ tr('加急配送','Express') }} +{{ money(10) }}</button>
            </view>
            <textarea v-if="!choosing" v-model="note" class="search note" :maxlength="160" :placeholder="tr('订单备注（选填）','Order note (optional)')"/>
          </view>
        </template>
        <template v-if="checkout?items.length:rows.length">
          <Receipt :bill="bill" :coupon="coupon" @choose="chooseCoupon"/>
          <text v-if="checkout" class="secondary">{{ tr('本机演示订单，不会实际扣款或发货。','Local demo. No real charge or shipment.') }}</text>
          <button class="btn primary submit" :disabled="!ready || busy" @click="submit">
            {{ checkout?tr('提交订单','Place order'):tr('去结算','Checkout') }} · {{ money(bill.total) }}
          </button>
        </template>
        <view v-else-if="!missing.length || checkout" class="empty panel">{{ checkout?tr('商品不可用','Unavailable'):tr('购物车还是空的','Your cart is empty') }}
          <button class="btn brand" @click="go('list')">{{ tr('浏览商品','Browse products') }} →</button>
        </view>
      </template>
    </view>
  </StoreShell>
</template>
`,
  'src/pages/profile/index.vue': `<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import StoreShell from '../../components/StoreShell.vue'
import Orders from '../../components/Orders.vue'
import AddressBook from '../../components/AddressBook.vue'
import { count, go, total, load } from '../../navigation'
import { money, state, type Status } from '../../shop'
import { tr, palette } from '../../appearance'
import config from '../../template-config.json'
const view=ref('')
const status=ref<Status|''>('')
const entries=computed(()=>[
  {id:'pending',name:tr('待付款','Unpaid')},{id:'paid',name:tr('待发货','Paid')},
  {id:'shipped',name:tr('待收货','Shipped')},{id:'done',name:tr('已完成','Completed')},{id:'refund',name:tr('售后','Returns')},
] as const)
function orders(tab:Status|'') {
  status.value=tab
  view.value='orders'
  uni.pageScrollTo({scrollTop:0,duration:0})
}
function numberOf(tab:Status) { return state.orders.filter(o=>o.status===tab).length }
onLoad(query=>{
  if (query?.view==='orders'||query?.view==='address') view.value=query.view
  if (count.value) void load()
})
</script>
<template>
  <StoreShell page="profile">
    <view class="stack flow">
      <view class="between">
        <text class="heading">{{ view==='orders'?tr('我的订单','My orders'):view==='address'?tr('地址簿','Addresses'):tr('我的','Profile') }}</text>
        <button v-if="view" class="btn brand" @click="view=''">← {{ tr('我的','Profile') }}</button>
      </view>
      <Orders v-if="view==='orders'" :initial="status"/>
      <AddressBook v-else-if="view==='address'"/>
      <template v-else>
        <view class="panel block stack member">
          <text class="eyebrow">{{ tr('日常好物','DAY BY DAY') }}</text>
          <text class="heading">{{ tr('访客','Guest') }}</text>
          <text class="secondary">{{ tr('订单和地址仅保存在此设备。','Orders and addresses stay on this device.') }}</text>
          <button class="btn soft" @click="go('cart')">{{ tr('购物车','Cart') }} ({{ count }}) · {{ money(total) }}　→</button>
        </view>
        <view class="panel block stack">
          <button class="btn between" @click="orders('')"><text class="label">{{ tr('我的订单','My orders') }}</text><text class="secondary">{{ tr('全部','All') }} ({{ state.orders.length }}) ›</text></button>
          <view class="entries">
            <button v-for="entry in entries" :key="entry.id" class="btn entry" @click="orders(entry.id)">
              <text class="heading brand">{{ numberOf(entry.id) }}</text>{{ entry.name }}
            </button>
          </view>
        </view>
        <button class="btn panel block between" @click="view='address'"><text class="label">{{ tr('地址簿','Addresses') }}</text><text class="brand">{{ state.addresses.length }} ›</text></button>
        <view class="panel block stack">
          <view class="between">{{ tr('配色','Palette') }}<text class="tag">{{ tr(palette[0],palette[1]) }}</text></view>
          <view class="between">{{ tr('币种','Currency') }}<text>{{ config.currency }}</text></view>
          <text v-if="config.mode==='mock'" class="secondary">{{ tr('当前展示演示商品','Showing demo products') }}</text>
        </view>
      </template>
    </view>
  </StoreShell>
</template>
`,
  'src/components/YkSelect.vue': `<script setup lang="ts">
import { getCurrentInstance, ref } from 'vue'
defineOptions({ options:{styleIsolation:'shared'} })
const props = defineProps<{ listId:string; label:string; options:string[]; modelValue:number }>()
const emit = defineEmits<{ 'update:modelValue':[index:number] }>()
const vm = getCurrentInstance()!.proxy
const open = ref(false)
const above = ref(true)
const active = ref(0)

function focusTrigger() {
  // #ifdef H5
  document.getElementById(props.listId+'-trigger')?.focus({preventScroll:true})
  // #endif
}
function toggle() {
  focusTrigger()
  active.value = props.modelValue
  open.value = !open.value
  if (!open.value) return
  // 抽屉滚动区占满视口，默认朝上避免底部溢出。按行高、内边距和间隔判断下方空间。
  uni.createSelectorQuery().in(vm).select('.menu-trigger').boundingClientRect(rect => {
    if (!rect || Array.isArray(rect) || rect.bottom == null) return
    above.value = uni.getWindowInfo().windowHeight - rect.bottom < props.options.length * 44 + 12 + 6
  }).exec()
}
function close() {
  open.value = false
  focusTrigger()
}
function choose(index:number) {
  emit('update:modelValue',index)
  close()
}
function onKey(event:KeyboardEvent) {
  if (event.key==='Tab') { open.value=false; return }
  if (event.key==='Escape' && !open.value) return
  if (!['Escape','Enter',' ','ArrowUp','ArrowDown','Home','End'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  if (event.key==='Escape') return close()
  if (event.key==='Enter' || event.key===' ') return open.value ? choose(active.value) : toggle()
  if (!open.value) toggle()
  const count = props.options.length
  if (event.key==='Home') active.value=0
  else if (event.key==='End') active.value=count-1
  else active.value=(active.value+(event.key==='ArrowDown'?1:-1)+count)%count
}
</script>
<template>
  <view class="select-menu" :class="{expanded:open,above}">
    <view v-if="open" class="menu-dismiss" @click.stop="close" @touchmove.stop.prevent @wheel.stop.prevent></view>
    <view :id="listId+'-trigger'" class="menu-trigger" role="combobox" tabindex="0"
      :aria-label="label" aria-haspopup="listbox" :aria-controls="listId" :aria-expanded="open"
      :aria-activedescendant="open?listId+'-'+active:undefined" @click="toggle" @keydown="onKey">
      <text>{{ options[modelValue] }}</text><view class="menu-chevron" aria-hidden="true"></view>
    </view>
    <view :id="listId" class="menu-list" role="listbox" :aria-label="label" :aria-hidden="!open">
      <view v-for="(option,i) in options" :key="option" :id="listId+'-'+i" class="menu-item"
        :class="{selected:i===modelValue,highlighted:i===active}" role="option" :aria-selected="i===modelValue"
        @click="choose(i)">
        <text>{{ option }}</text><view v-if="i===modelValue" class="menu-check" aria-hidden="true"></view>
      </view>
    </view>
  </view>
</template>
`,
  'src/components/Preferences.vue': `<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { prefs as p, tr, failed, palettes, palette, walls, validImage, type Option } from '../appearance'
import YkSelect from './YkSelect.vue'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{top:number}>()
const emit = defineEmits<{close:[]}>()
const groups = computed(() => {
  const group = (key:Option,label:string,options:string[],tiles=false) => ({key,label,options,tiles})
  return [
    group('mode',tr('模式','Mode'),[tr('浅色','Light'),tr('深色','Dark'),tr('跟随系统','System')]),
    group('style',tr('视觉氛围','Atmosphere'),[tr('简约','Minimal'),tr('色彩','Vibrant'),tr('背景图','Wallpaper')],true),
    group('layout',tr('商品布局','Catalog layout'),[tr('双列','Grid'),tr('列表','List'),tr('大图','Gallery')],true),
    group('surface',tr('表面材质','Surface'),[tr('平面','Flat'),tr('浮起','Raised'),tr('磨砂','Glass')],true),
    group('radius',tr('圆角','Corners'),[tr('利落','Sharp'),tr('均衡','Balanced'),tr('柔和','Soft')],true),
    group('width',tr('内容宽度','Width'),[tr('居中','Centered'),tr('流式','Fluid')]),
    group('density',tr('密度','Density'),[tr('紧凑','Compact'),tr('舒适','Comfort'),tr('宽松','Spacious')]),
    group('motion',tr('动效','Motion'),[tr('弹簧','Spring'),tr('轻柔','Subtle'),tr('减弱','Reduced')]),
  ]
})
const sliders = computed(() => [
  {key:'blur' as const, label:tr('模糊','Blur'), min:0, max:24},
  {key:'scrim' as const, label:tr('蒙层','Scrim'), min:10, max:85},
  {key:'glass' as const, label:tr('玻璃感','Glass'), min:50, max:95},
])
const languages = ['ZH · 简体中文','EN · English']
function choose(k:Option,n:number) {
  p[k]=n
  if (k==='palette' || k==='preset') p.sampled=''
  if (k==='preset') { p.image=''; fault.value=false; request++ }
}
const link=ref(p.image.startsWith('https:')?p.image:'')
const fault=ref(false)
let request=0
function sample() {
  if (!p.image) { p.sampled=['#567594','#7155C9','#A4603D','#285EB7'][p.preset]!; return }
  loadImage(p.image,false,true)
}
// 只在 H5 编译上传和取色逻辑。小程序使用内置壁纸及对应的取色结果。
function loadImage(url:string,local=false,extract=false) {
  // #ifdef H5
  if (!local && !validImage(url)) { fault.value=true; return }
  const seq=++request
  const image = new Image()
  image.referrerPolicy='no-referrer'
  if(extract) image.crossOrigin='anonymous'
  image.onerror=()=>{ if(seq===request) fault.value=true }
  image.onload=()=>{
    if(seq!==request) return
    fault.value=false
    try {
      if (!extract && !local) { p.image=url; p.sampled=''; return }
      const canvas=document.createElement('canvas')
      const ratio=Math.min(1,(extract?32:1024)/Math.max(image.width,image.height))
      canvas.width=Math.max(1,Math.round(image.width*ratio))
      canvas.height=Math.max(1,Math.round(image.height*ratio))
      const ctx=canvas.getContext('2d')!
      ctx.drawImage(image,0,0,canvas.width,canvas.height)
      if (local) { p.image=canvas.toDataURL('image/jpeg',.78); p.sampled=''; link.value=''; return }
      const {data}=ctx.getImageData(0,0,canvas.width,canvas.height)
      const rgb=[0,0,0]
      for(let i=0;i<data.length;i++) if(i%4<3) rgb[i%4]=rgb[i%4]!+data[i]!
      const factor=Math.max(...rgb,1)/164
      p.sampled='#'+rgb.map(n=>Math.round(n/factor).toString(16).padStart(2,'0')).join('')
    } catch { fault.value=true }
  }
  image.src=url
  // #endif
}
function upload(){
  uni.chooseImage({ count:1, sourceType:['album'], success:res=>{
    const url=Array.isArray(res.tempFilePaths)?res.tempFilePaths[0]:res.tempFilePaths
    if(url) loadImage(url,true)
  } })
}
// #ifdef H5
function escape(event: KeyboardEvent) { if(event.key==='Escape') emit('close') }
let content: HTMLElement | null = null
const overflow = document.body.style.overflow
onMounted(() => {
  content = document.querySelector<HTMLElement>('.store .shade')?.closest('.store')?.querySelector<HTMLElement>('.wrap') ?? null
  if (content) content.inert = true
  document.body.style.overflow = 'hidden'
  document.addEventListener('keydown',escape)
  document.querySelector<HTMLElement>('.shade .close')?.focus()
})
onBeforeUnmount(() => {
  request++
  document.removeEventListener('keydown',escape)
  document.body.style.overflow = overflow
  if (content) {
    content.inert = false
    content.querySelector<HTMLElement>('.appearance')?.focus({preventScroll:true})
  }
})
// #endif
</script>
<template>
  <view class="shade" role="dialog" aria-modal="true" :aria-label="tr('外观与语言','Appearance & language')" @click.self="emit('close')">
    <scroll-view class="drawer" scroll-y>
      <view class="pref-body" :style="{paddingTop:(top+14)+'px'}">
        <view class="pref-row">
          <text class="heading">{{ tr('外观与语言','Appearance & language') }}</text>
          <button class="btn square close" :aria-label="tr('关闭','Close')" @click="emit('close')">×</button>
        </view>
        <text v-if="failed" class="secondary">{{ tr('无法保存，更改仅本次生效。','Storage unavailable.') }}</text>
        <view v-for="g in groups" :key="g.key" class="control">
          <text class="label">{{ g.label }}</text>
          <view class="options" :class="[g.key,g.tiles?'tiles':'segment']">
            <view v-if="!g.tiles" class="slider" :style="{width:100/g.options.length+'%',transform:'translateX('+100*p[g.key]+'%)'}"></view>
            <button v-for="(option,i) in g.options" :key="option" class="btn option" :aria-pressed="p[g.key]===i" :class="{chosen:p[g.key]===i}" @click="choose(g.key,i)">
              <view v-if="g.tiles" class="preview" :class="g.key+'-tile-'+i"></view>{{ option }}
            </button>
          </view>
          <view v-if="g.key==='mode'" class="control">
            <view class="pref-row"><text class="label">{{ tr('配色','Palette') }}</text><text class="secondary">{{ tr(palette[0],palette[1]) }}</text></view>
            <view class="swatches">
              <button v-for="(color,i) in palettes" :key="color[0]" class="btn swatch" :aria-label="tr(color[0],color[1])" :style="{background:'linear-gradient(130deg,'+color[2]+' 56%,'+color[3]+' 56%)'}" @click="choose('palette',i)">{{ p.palette===i?'✓':'' }}</button>
            </view>
          </view>
          <view v-if="g.key==='style' && p.style===2" class="control">
            <view class="options segment">
              <view class="slider" :style="{width:'50%',transform:'translateX('+p.crop*100+'%)'}"></view>
              <button class="btn option" @click="p.crop=0">{{ tr('全局','Full') }}</button>
              <button class="btn option" @click="p.crop=1">{{ tr('顶部','Hero') }}</button>
            </view>
            <view class="options tiles">
              <button v-for="(bg,i) in walls" :key="i" class="btn option" :class="{chosen:!p.image && p.preset===i}" :style="{background:bg}" :aria-label="tr('壁纸','Preset')+(i+1)" @click="choose('preset',i)"></button>
            </view>
            <!-- #ifdef H5 -->
            <button class="btn brand upload" @click="upload">{{ tr('上传本地图片','Upload image') }}</button>
            <view class="pref-row">
              <input v-model="link" class="search" placeholder="https://…" />
              <button class="btn brand apply" @click="loadImage(link)">{{ tr('应用','Apply') }}</button>
            </view>
            <text v-if="fault" class="secondary">{{ tr('无法读取图片，请检查地址和跨域授权。','Cannot read this image. Check the URL and CORS.') }}</text>
            <!-- #endif -->
            <view v-for="s in sliders" :key="s.key" class="pref-row">
              <text>{{ s.label }}</text><slider class="range" :min="s.min" :max="s.max" :block-size="20" :value="p[s.key]" :active-color="palette[2]" @change="choose(s.key,$event.detail.value)"/><text>{{ p[s.key] }}</text>
            </view>
            <button class="btn brand" @click="sample">{{ tr('按配图取色','Sample colors') }} {{ p.sampled }}</button>
          </view>
          <view v-if="g.key==='radius'" class="pref-row control">
            <text class="label">{{ tr('字号','Size') }}</text><text>A</text>
            <slider class="range" :value="p.scale" :min="0" :max="2" :step="1" :block-size="20" :active-color="palette[2]" @change="choose('scale',$event.detail.value)"/>
            <text class="heading">A</text><text>{{ 92+8*p.scale }}%</text>
          </view>
        </view>
        <view class="control language"><text class="label">{{ tr('语言','Language') }}</text>
          <YkSelect v-model="p.lang" list-id="shop-language" :label="tr('语言','Language')" :options="languages"/>
        </view>
      </view>
    </scroll-view>
  </view>
</template>
`,
  'src/store.css': `page,.store { -webkit-tap-highlight-color:transparent; -webkit-text-size-adjust:100% }
/* #ifdef H5 */
a { touch-action:manipulation; user-select:none; -webkit-user-select:none }
/* #endif */
button,[role="button"],.btn,.tab,.pill,.menu-trigger,.menu-item {
  touch-action:manipulation; user-select:none; -webkit-user-select:none
}
.store {
  --paper:#f8f9fd; --ink:#1b1b39; --muted:#61637a; --solid:#fff; --line:rgba(39,33,80,.12);
  --panel:var(--solid); --shadow:0 7px 20px -12px rgba(27,23,67,.23);
  --ease:cubic-bezier(0.22,1,0.36,1); --motion:var(--speed) var(--ease); --press:140ms cubic-bezier(0.23,1,0.32,1);
  min-height:100vh; min-height:100dvh; position:relative; font:calc(16px * var(--unit))/1.5 system-ui,-apple-system,'PingFang SC',sans-serif;
  color:var(--ink); background:var(--paper); overflow-wrap:anywhere;
}
.dark { --paper:#0b0f1a; --ink:#f3f3ff; --muted:#abb3c8; --solid:#161c2e; --line:rgba(190,204,238,.18) }
.style-1 { background:radial-gradient(ellipse 88% 460px at 92% 0,var(--glow),transparent),var(--paper) }
.style-2,.surface-2 { --panel:var(--glass) }
.surface-0 { --shadow:none }
.wall { position:fixed; inset:-25px; pointer-events:none }
.heroWall { bottom:auto; height:540px; mask-image:linear-gradient(black 24%,transparent) }
.wrap { position:relative; max-width:var(--max); margin:auto; padding:0 var(--space) calc(100px + env(safe-area-inset-bottom, 0px)); box-sizing:border-box }
.btn { display:flex; align-items:center; justify-content:center; margin:0; border:none; padding:0; min-height:42px; line-height:1.4; font:inherit; color:inherit; background:transparent; border-radius:var(--radius); cursor:pointer; transition:transform var(--press),background-color var(--motion) }
.btn::after { border:0 }
.btn:active,.btn.button-hover,.menu-trigger:active,.menu-item:active { transform:scale(.97) }
.btn:focus-visible,.menu-trigger:focus-visible,.search:focus-within { outline:2px solid var(--brand); outline-offset:2px }
.shop-header,.section,.buy-row,.pref-row,.basket-item,.stepper { display:flex; align-items:center; gap:10px }
.shop-header { min-height:74px; gap:8px }
.shop-title,.item-name { font-weight:700; font-size:1.02em }
.shop-title { flex:1; font-size:1.17em }
.mark { width:29px; height:27px; flex:none; background:var(--brand); position:relative; border-radius:6px 6px 9px 9px; margin:4px 2px 0 0 }
.mark::before,.mark-cut,.icon-cart::before { content:''; position:absolute; width:12px; height:9px; left:50%; transform:translateX(-50%); border:3px solid var(--brand); border-bottom:0; border-radius:12px 12px 0 0; top:-6px }
.mark-cut { border-color:white; top:5px; transform:translateX(-50%) rotate(180deg); height:6px }
.square,.lang { width:42px; flex:none; font-size:1.16em; font-weight:600 }
.lang,.more { font-size:.86em }
.square { background:var(--panel); border:1px solid var(--line) }
.paint { width:17px; height:16px; border:2px solid currentColor; border-radius:50% 50% 35% 50%; transform:rotate(-24deg); position:relative }
.paint::before { content:''; position:absolute; width:3px; height:3px; border-radius:50%; background:currentColor; top:5px; left:2px; box-shadow:5px -3px currentColor,10px 0 currentColor }
.paint::after { content:''; position:absolute; width:8px; height:6px; border:2px solid currentColor; border-bottom:0; border-right:0; border-radius:7px 0 0; background:var(--solid); bottom:-2px; right:-2px }
.tabs { display:flex; position:fixed; z-index:3; bottom:0; left:0; right:0; justify-content:center; background:var(--solid); border-top:1px solid var(--line); padding:9px 0 calc(8px + env(safe-area-inset-bottom, 0px)) }
.tab { flex:1; max-width:180px; color:var(--muted); font-size:.75em; gap:5px; flex-direction:column; position:relative; padding:5px 0 0 }
.active,.brand,.price,.eyebrow { color:var(--brand); font-weight:650 }
.badge { position:absolute; top:0; left:55%; font-size:11px; color:white; background:var(--brand); min-width:17px; line-height:17px; border-radius:12px }
.symbol { position:relative; height:20px; width:20px; box-sizing:border-box }
.icon-index { border:2px solid; transform:rotate(45deg) scale(.88); border-radius:6px }
.icon-index::after { content:''; position:absolute; inset:4px; background:currentColor; border-radius:3px }
.icon-list { width:9px; height:9px; border:2px solid; border-radius:3px; margin:0 11px 11px 0; box-shadow:11px 0,0 11px,11px 11px }
.icon-cart { border:2px solid; border-radius:4px 4px 6px 6px; margin-top:5px; height:15px }
.icon-cart::before { width:7px; height:6px; top:-8px; border:2px solid; border-bottom:none }
.icon-profile { border:2px solid; border-radius:10px 10px 3px 3px; height:9px; margin-top:11px }
.icon-profile::before { content:''; position:absolute; top:-13px; left:3px; width:6px; height:6px; border:2px solid; border-radius:50% }
.panel { background:var(--panel); border:1px solid var(--line); border-radius:var(--radius); box-shadow:var(--shadow); overflow:hidden }
.surface-2 .panel,.style-2 .panel { backdrop-filter:blur(16px) }
.campaign { position:relative; display:flex; align-items:center; min-height:226px; padding:0 6%; border-radius:calc(var(--radius) * 1.5); background:linear-gradient(130deg,var(--tint),transparent),var(--panel) }
.campaign-copy { position:relative; z-index:1; padding:24px 0 }
.eyebrow { font-size:.69em; letter-spacing:.17em; display:block; margin-bottom:12px }
.headline { display:block; font-size:clamp(1.55em,7.6vw,3.1em); font-weight:800; line-height:1.18; letter-spacing:-.04em }
.primary { background:var(--brand); color:white; font-weight:650; padding:0 1.1em; border-radius:calc(var(--radius) * .8); box-shadow:0 5px 12px -5px var(--brand) }
.dark .primary { color:#0b0f1a }
.explore { font-size:.86em; margin-top:21px }
.still { position:absolute; width:52%; height:100%; right:0; top:0; background:radial-gradient(ellipse at bottom,var(--accent),transparent 72%) }
.still::before { content:''; position:absolute; width:88%; aspect-ratio:1; border-radius:50%; top:8%; left:8%; background:linear-gradient(150deg,var(--glow),transparent); border:1px solid rgba(255,255,255,.55) }
.plinth { position:absolute; width:88%; height:40%; top:80%; right:3%; background:linear-gradient(90deg,#c8bbef,#faf8ff 25%,#e3e0ff 66%,#9782d5); border-radius:50% 50% 0 0 / 18% 18% 0 0 }
.plinth::before { content:''; position:absolute; width:100%; height:38%; background:linear-gradient(#edeaff,#fff); border-radius:50% }
.still .art { height:100%; width:100%; background:none; transform:translateY(2%) rotate(9deg) scale(1.14) }
.still .cup { width:46%; height:59% }
.still .sleeve { background:linear-gradient(90deg,#7863d2,#c3b6fb 36%,#9986ef 76%,#5b48b8); color:#443887 }
.section { justify-content:space-between; margin:20px 0 12px }
.heading { display:block; font-size:1.26em; font-weight:750; line-height:1.35 }
.secondary { font-size:.85em; color:var(--muted) }
.products { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:calc(var(--space) * .76) }
.inspect,.thumb { display:block; text-align:left; border-radius:0; width:100%; overflow:hidden }
.summary { padding:12px 12px 0; min-width:0 }
.buy-row { justify-content:space-between; padding:3px 8px 8px 12px }
.price { display:block; font-variant-numeric:tabular-nums }
.plus { flex:none; width:38px; min-height:38px; background:var(--tint); color:var(--brand); font-size:1.15em; border-radius:50% }
.description { display:none; margin-top:5px; line-height:1.55 }
.search { height:46px; padding:0 14px; background:var(--panel); border:1px solid var(--line); border-radius:var(--radius); margin-bottom:var(--space); min-width:0; flex:1 }
.art { position:relative; width:100%; aspect-ratio:1.16; overflow:hidden; background:linear-gradient(140deg,#ffeedd,#e8ccba) }
.art-notebook { background:linear-gradient(145deg,#eceaff,#c9c0f4) }
.art-cup { background:linear-gradient(150deg,#e6faf7,#bcdfd9) }
.book,.cup,.bag { position:absolute; top:18%; left:27%; height:64%; width:46%; box-shadow:3px 8px 10px #3a274732,10px 12px 18px #3a274722 }
.book { transform:skewY(-8deg) rotate(-14deg); background:linear-gradient(90deg,#5c4baf,#9481f5 6%,#8070da 9%,#7062ce); border-radius:3% 8% 8% 4%; box-shadow:0 3px #eeeaf9,0 5px #5949ad,3px 11px 15px #3a274750 }
.elastic { position:absolute; width:5%; height:100%; right:10%; background:#40378a; box-shadow:2px 0 3px #211a7236 }
.edition { position:absolute; top:18%; left:16%; color:#f8ebd0; font:600 .69em Georgia,serif }
.cup { width:37%; height:65%; left:32%; top:19%; border-radius:8% 8% 21% 21% / 9% 9% 11% 11%; transform:perspective(140px) rotateX(-8deg); background:linear-gradient(90deg,#c2bab5,#fffcf3 32%,#e7e1da 76%,#a59d97) }
.lid { position:absolute; top:-5%; left:-4%; width:108%; height:13%; border-radius:18% / 40%; background:linear-gradient(90deg,#242337,#58596d,#262538); box-shadow:0 3px 3px #0b0f1a55; border-top:2px solid #686779 }
.lid::before { content:''; position:absolute; left:17%; top:-24%; width:25%; height:28%; border-radius:40% 40% 0 0; background:#343347 }
.sleeve { position:absolute; display:flex; justify-content:center; align-items:center; top:31%; width:104%; left:-2%; height:42%; background:linear-gradient(90deg,#60847d,#b4ded5 36%,#90b9b1 76%,#537a71); color:#30504e; font-size:.56em; font-weight:750; border-radius:6% 6% 14% 14%; box-shadow:0 2px 3px #0b0f1a3b }
.bag { top:34%; height:49%; width:50%; transform:rotate(8deg); background:repeating-linear-gradient(115deg,#ffffff26 0 1px,transparent 1px 3px),linear-gradient(95deg,#baa288,#fff3da 25%,#e7d6ba 84%,#b8a68c); border-radius:3% 3% 10% 10% }
.handles { position:absolute; bottom:94%; left:20%; width:45%; height:48%; border:solid #cfad88; border-width:6px 6px 0; border-radius:50% 50% 0 0 }
.print { position:absolute; width:34%; height:42%; top:33%; left:33%; border-radius:50%; background:linear-gradient(155deg,#e79564 50%,#fff1c6 50% 55%,#c07155 55%) }
.listing,.layout-1 .products,.layout-2 .products { grid-template-columns:minmax(0,1fr) }
.listing .product,.layout-1 .product { position:relative }
.listing .inspect,.layout-1 .inspect { display:grid; grid-template-columns:34% 1fr; align-items:start; min-height:138px }
.listing .product-art,.layout-1 .product-art { align-self:stretch; display:flex; align-items:center; background:var(--tint) }
.listing .art,.layout-1 .product .art { aspect-ratio:1; border-radius:var(--radius) }
.listing .description,.layout-1 .description,.layout-2 .description { display:block }
.listing .buy-row,.layout-1 .buy-row { position:absolute; bottom:0; right:0; left:34% }
.listing .summary,.layout-1 .product .summary { padding-bottom:66px }
.detail-copy { display:flex; flex-direction:column; gap:var(--space); margin-top:var(--space) }
.detail-copy,.empty { padding:1.4em }
.detail-copy { margin:0 }
@media(max-width:719px) {
  .detail-copy { padding-top:0; gap:calc(var(--space) * .64) }
}
.empty { text-align:center }
.basket-item { flex-wrap:wrap }
.thumb { flex:none; width:74px; border-radius:var(--radius) }
.basket-item .summary { padding:0; flex:1; min-width:74px }
.stepper { margin-left:auto; gap:6px }

@media(min-width:720px) {
  .wrap { padding-left:36px; padding-right:36px }
  .shop-header { min-height:88px }
  .campaign { min-height:268px }
  .still { max-width:430px; right:6% }
  .still .cup { width:26%; left:37% }
  .products { grid-template-columns:repeat(3,minmax(0,1fr)); gap:var(--space) }
  .description { display:block }
  .summary { padding:18px 18px 0 }
  .buy-row { padding:6px 18px 14px }
  .section { margin:18px 0 12px }
  .layout-0 .products:not(.listing) .art { aspect-ratio:1.56 }
  .layout-0 .products:not(.listing) .book { width:34%; left:33% }
  .layout-0 .products:not(.listing) .cup { width:28%; left:36% }
  .layout-0 .products:not(.listing) .bag { width:38%; left:31% }
  .layout-1 .products { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .layout-2 .products { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .layout-1 .inspect { grid-template-columns:30% 1fr }
  .layout-1 .buy-row { left:30% }
  .detail { display:grid; grid-template-columns:50% 1fr; align-items:center }

}
.shade { position:fixed; inset:0; z-index:10; background:rgba(14,13,33,.34); display:flex; justify-content:flex-end }
.drawer { width:400px; max-width:100%; height:100vh; height:100dvh; background:var(--solid); animation:arrive var(--motion); overscroll-behavior:contain }
@keyframes arrive { from { transform:translateX(100%) } to { transform:translateX(0) } }
.pref-body { padding:18px 22px calc(36px + env(safe-area-inset-bottom, 0px)); font-size:.91em }
.pref-row { justify-content:space-between }
.close { flex:none }
.control { margin-top:23px }
.label { display:block; font-weight:650 }
.options,.swatches { display:flex; position:relative; margin-top:10px }
.segment { background:var(--paper); border:3px solid var(--paper); border-radius:12px }
.slider { height:100%; position:absolute; left:0; top:0; background:var(--solid); border-radius:9px; box-shadow:0 2px 6px #10122917; transition:transform var(--motion) }
.option { flex:1; font-size:.93em; position:relative; flex-direction:column; line-height:1.35; min-width:0; color:var(--muted); min-height:40px }
.chosen { color:var(--brand); font-weight:650 }
.tiles { gap:8px }
.tiles .option { border:1px solid var(--line); padding:9px 2px; gap:6px; border-radius:10px }
.tiles .chosen { border-color:var(--brand); background-color:var(--tint); box-shadow:0 0 0 1px var(--brand) }
.preview { width:62%; height:34px; border-radius:5px; background:var(--paper); border:1px solid var(--line); position:relative; box-sizing:border-box }
.style-tile-0 { background:linear-gradient(145deg,#e5e7ef,#fff) }
.style-tile-1 { background:linear-gradient(145deg,var(--brand),var(--accent)) }
.style-tile-2 { background:linear-gradient(150deg,#dff4ff,#ffe8c9 55%,#a8bece 55% 70%,#617ba8 70%) }
.style-tile-0::after,.style-tile-1::after,.style-tile-2::after,.surface-tile-0::after,.surface-tile-1::after,.surface-tile-2::after { content:''; position:absolute; inset:25% 18%; background:#ffffffd4; border-radius:3px; border:1px solid #24264e1c }
.layout-tile-0 { background:linear-gradient(90deg,transparent 47%,var(--solid) 47% 53%,transparent 53%),linear-gradient(0deg,var(--glow) 45%,transparent 45% 55%,var(--glow) 55%) }
.layout-tile-1 { background:repeating-linear-gradient(var(--glow) 0 8px,var(--solid) 8px 12px) }
.layout-tile-2 { background:linear-gradient(var(--glow) 72%,transparent 72%) }
.surface-tile-1::after { box-shadow:0 4px 6px #16132840 }
.surface-tile-2 { background:linear-gradient(120deg,var(--tint),var(--brand)) }
.surface-tile-2::after { background:#ffffff55; backdrop-filter:blur(8px) }
.radius-tile-0,.radius-tile-1,.radius-tile-2 { width:38px; border:0; background:var(--glow); border-top:2px solid var(--brand); border-left:2px solid var(--brand); border-radius:4px 0 0 }
.radius-tile-1 { border-radius:10px 0 0 }
.radius-tile-2 { border-radius:16px 0 0 }
.swatches { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px }
.swatch { min-height:36px; color:white; font-weight:750; text-shadow:0 1px 4px #12132b; border-radius:9px }
.range { flex:1; min-width:0 }
.select-menu { position:relative; margin-top:8px; --duration:220ms; user-select:none; -webkit-tap-highlight-color:transparent }
[data-motion="reduced"] .select-menu { --duration:0ms }
.menu-dismiss { position:fixed; inset:0; z-index:1 }
.menu-trigger,.menu-item { display:flex; align-items:center; justify-content:space-between; cursor:pointer; padding:0 14px }
.menu-trigger,.menu-list { background:var(--panel); border:1px solid var(--line); border-radius:var(--radius); z-index:2 }
.menu-trigger { position:relative; min-height:44px; transition:transform var(--press),border-color var(--duration) var(--ease) }
.expanded .menu-trigger { border-color:var(--brand) }
.menu-chevron,.menu-check { flex:none; width:7px; height:7px; border:solid currentColor; border-width:0 2px 2px 0; transform:translateY(-2px) rotate(45deg) }
.menu-chevron { color:var(--muted); transition:transform var(--duration) var(--ease) }
.expanded .menu-chevron { color:var(--brand); transform:translateY(2px) rotate(225deg) }
.menu-check { width:5px; height:11px; margin-right:2px }
.menu-list {
  position:absolute; left:0; right:0; top:calc(100% + 6px); padding:5px; box-shadow:0 10px 32px -8px rgba(15,15,45,.26);
  visibility:hidden; opacity:0; pointer-events:none; transform-origin:top; transform:translateY(-5px) scale(.98);
  transition:opacity var(--duration) var(--ease),transform var(--duration) var(--ease),visibility 0s var(--duration)
}
.above .menu-list { top:auto; bottom:calc(100% + 6px); transform-origin:bottom; transform:translateY(5px) scale(.98) }
.expanded .menu-list { visibility:visible; opacity:1; pointer-events:auto; transform:none; transition-delay:0s }
.surface-2 .menu-list,.style-2 .menu-list { backdrop-filter:blur(20px) }
.menu-item { transition:transform var(--press); height:44px; border-radius:calc(var(--radius) * .7) }
.menu-item.selected { color:var(--brand); font-weight:650; background:var(--tint) }
.menu-item.highlighted:not(.selected) { background:var(--glow) }
@media (hover: hover) and (pointer: fine) {
  .menu-trigger:hover { border-color:var(--brand) }
  .menu-item:hover { background:var(--glow) }
}
.pref-row .search { margin:0 }
.upload { margin:8px 0 }
/* 商品入口、价格与限时活动 */
.stack { display:flex; flex-direction:column; gap:var(--space); min-width:0 }
.tight { gap:4px }
.between,.inline,.choices,.quick-grid,.entries { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
.between { justify-content:space-between }
.inline { gap:6px }
.btn[disabled] { opacity:.65; cursor:default; color:var(--muted); background:var(--tint); box-shadow:none }
.btn[disabled]:active,.btn[disabled].button-hover { transform:none }
.quick-grid { justify-content:space-around }
.shortcut,.entry { flex:1; flex-direction:column; gap:6px; font-weight:600; font-size:.82em; padding:4px 0 }
.shortcut-icon { width:44px; height:44px; display:flex; align-items:center; justify-content:center; border-radius:16px; background:linear-gradient(135deg,var(--panel),var(--tint)); color:var(--brand); border:1px solid var(--line); box-shadow:var(--shadow) }
.icon-paper,.icon-drink,.icon-carry,.icon-other { border:2px solid; border-radius:4px; width:17px; height:21px }
.icon-paper::before,.icon-drink::before,.icon-carry::before { content:''; position:absolute }
.icon-paper::before { height:100%; left:2px; border-left:2px solid }
.icon-drink { border-radius:2px 2px 6px 6px; transform:rotate(10deg); height:19px }
.icon-drink::before { height:2px; background:currentColor; width:21px; left:-4px; top:-4px; box-shadow:0 8px currentColor }
.icon-carry { width:21px; height:16px; margin-top:5px }
.icon-carry::before { width:7px; height:7px; left:3px; top:-8px; border:2px solid; border-bottom:0; border-radius:9px 9px 0 0 }
.icon-other { border-radius:50%; width:20px }
.deal { display:grid; grid-template-columns:auto minmax(0,1fr) 68px; gap:12px; text-align:left; padding:10px var(--space); background:linear-gradient(105deg,var(--tint),transparent),var(--panel) }
.deal-copy { border-left:1px dashed var(--line); padding-left:12px; font-size:.9em }
.deal-art { border-radius:var(--radius); overflow:hidden }
.deal-art .sleeve,.thumb .sleeve,.deal-art .edition,.thumb .edition { font-size:5px; white-space:nowrap; overflow:hidden }
.midnight .sleeve { white-space:nowrap }
.clock { font-size:.84em; letter-spacing:.08em; font-variant-numeric:tabular-nums; padding:3px 7px; border-radius:6px; background:var(--ink); color:var(--solid) }
.was,.sold { font-size:.75em; color:var(--muted) }
.was { text-decoration:line-through }
.sold { display:block; margin:5px 0 }
.product { display:flex; flex-direction:column }
.product .buy-row { margin-top:auto; gap:5px }
.product .inline { row-gap:0 }
.product .inspect { flex:none }
.art { transition:background-color var(--motion),filter var(--motion) }
.midnight { background:linear-gradient(140deg,var(--glow),var(--tint)) }
.midnight .book,.midnight .bag,.midnight .sleeve { background:linear-gradient(110deg,#232e54,#657ca9 35%,#20305a); color:#f3f3ff }
.largeArt .cup,.largeArt .book,.largeArt .bag { scale:1.1 }
.filters { margin-bottom:var(--space) }
.choices { align-items:stretch }
.choices .btn { flex:1 1 auto }
.pill,.soft,.sort { padding:6px 12px; color:var(--muted); font-size:.89em; font-weight:600 }
.pill { border:1px solid var(--line); background:var(--panel); border-radius:var(--radius) }
.pill.picked,.soft { color:var(--brand); background:var(--tint) }
.pill.picked { border-color:var(--brand) }
.sort { padding:4px; font-size:.83em }
.sorting { border-bottom:1px solid var(--line); margin-top:6px }
.sort.brand { color:var(--brand); box-shadow:inset 0 -2px var(--brand); border-radius:0 }
.tag { display:inline-block; padding:5px 9px; border-radius:calc(var(--radius) * .75); font-size:.82em; background:var(--tint); color:var(--brand); font-weight:600 }
.ruled { padding-top:12px; border-top:1px solid var(--line) }
.btn.ruled { border-radius:0 }
/* 单列交易流程与选项面板 */
.flow { max-width:740px; margin:0 auto }
.block { padding:var(--space) }
.check-label { gap:8px; justify-content:flex-start; min-width:32px }
.tick { display:flex; justify-content:center; align-items:center; width:22px; height:22px; border-radius:50%; border:1px solid var(--muted); font-size:15px; font-weight:700; transition:background-color var(--motion),transform var(--motion) }
.checked { background:var(--brand); color:var(--solid); border-color:var(--brand) }
.small { font-size:.84em; padding:4px 8px }
.actions { justify-content:flex-end }
.address { flex-direction:column; align-items:flex-start; text-align:left; gap:6px; border-left:4px solid var(--brand) }
.track { height:6px; border-radius:8px; background:var(--tint); overflow:hidden }
.progress { height:100%; background:linear-gradient(95deg,var(--brand),var(--accent)); transition:width var(--motion) }
.submit { min-height:50px }
.search.note { flex:none; width:100%; height:84px; box-sizing:border-box; padding:12px; margin:0; font-size:.92em }
.notice { display:block; background:var(--tint); color:var(--ink); padding:10px; font-size:.85em; border-radius:var(--radius) }
.member { background:linear-gradient(145deg,var(--glow),transparent),var(--panel) }
.member .eyebrow { margin-bottom:0 }
.entries { gap:6px }
.entry { min-width:58px; padding:12px 3px; background:var(--tint); font-size:.79em }
.cover { background:transparent; align-items:flex-end; justify-content:center; z-index:12 }
.sheet { width:100%; max-width:560px; box-sizing:border-box; padding:var(--space) var(--space) calc(16px + env(safe-area-inset-bottom, 0px)); border-radius:22px 22px 0 0; background:var(--solid); position:relative; transition:transform var(--motion) }
.sheet-body { max-height:60vh; max-height:min(70dvh,calc(100dvh - 154px - env(safe-area-inset-bottom, 0px))); overscroll-behavior:contain }
.form { padding:12px 4px 4px }
.form .search { margin:0; flex:none }
.sheet-backdrop { position:absolute; inset:0; background:rgba(14,13,33,.42); transition:opacity var(--motion) }
.cover.dragging .sheet,.cover.dragging .sheet-backdrop { transition:none }
.cover.leaving .sheet { pointer-events:none }
.sheet.draggable { padding-top:0 }
.sheet-grip { display:flex; height:38px; align-items:center; justify-content:center; cursor:grab; touch-action:none }
.grip-bar { width:42px; height:5px; border-radius:8px; background:var(--muted); opacity:.36 }
.sku-options { padding:10px 4px 5px }
.sku-header { display:flex; align-items:center; gap:14px }
.sku-title { flex:1 }
.sku-number { display:inline-block; font-variant-numeric:tabular-nums; transition:transform var(--motion),opacity var(--motion) }
.sku-refresh { transform:translateY(3px); opacity:.62; transition:none }
.view-cart { gap:6px }
.cart-count { display:inline-block; font-variant-numeric:tabular-nums }
.category-strip {
  position:sticky; top:var(--shop-top,0px); z-index:2; display:flex; padding:4px 0;
  background:var(--solid); border:1px solid var(--line); border-radius:var(--radius); box-shadow:var(--shadow)
}
.category { flex:1; min-width:0; font-size:.9em; font-weight:650 }
.category-indicator { position:absolute; left:0; top:4px; bottom:4px; pointer-events:none; transition:transform var(--motion) }
.category-indicator::before { content:''; position:absolute; inset:0 4px; background:var(--tint); border-radius:calc(var(--radius) * .8) }
.category-indicator::after { content:''; position:absolute; bottom:0; left:34%; width:32%; height:3px; background:var(--brand); border-radius:4px }
.fly-layer { position:fixed; inset:0; overflow:hidden; z-index:20; pointer-events:none }
.fly-dot { position:absolute; animation:fly-cart 320ms linear both }
.fly-core {
  width:16px; height:16px; box-sizing:border-box; border-radius:50%; background:var(--brand);
  border:2px solid var(--solid); box-shadow:0 3px 12px var(--brand);
  animation:fly-arc 160ms cubic-bezier(.33333,.66667,.66667,1) 2 alternate both
}
@keyframes fly-cart {
  from { transform:translate3d(0,0,0) }
  to { transform:translate3d(var(--dx),var(--dy),0) }
}
@keyframes fly-arc {
  from { transform:translate3d(0,0,0) }
  to { transform:translate3d(0,var(--lift),0) }
}
.bouncing .badge,.bouncing .cart-count { animation:cart-bounce 180ms var(--ease) }
@keyframes cart-bounce {
  0%,100% { transform:scale(1) }
  45% { transform:scale(1.25) }
}
@media(max-width:380px) {
  .deal { gap:8px; padding:10px; grid-template-columns:auto minmax(0,1fr) 48px; font-size:.9em }
  .deal-copy { padding-left:8px }
  .choices { gap:5px }
  .pill { padding:7px 9px }
  .block,.detail-copy { padding:12px }
  .basket-item .thumb { width:56px }
  .product .price { font-size:.9em }
  .product .plus { width:32px; min-height:32px }
}
@media(min-width:720px) {
  .deal { grid-template-columns:auto minmax(0,1fr) 84px; gap:24px }
  .deal-copy { display:flex; justify-content:space-between; padding-left:24px; font-size:1.05em }
  .quick-grid { max-width:670px; width:100%; align-self:center }
  .sheet { border-radius:22px; margin-bottom:6vh }
  .detail-copy { padding:1.6em }
}
@media (pointer: coarse) {
  .search,.search.note,input,textarea { font-size:16px }
}
.store[data-motion="reduced"] { --motion:0ms linear; --press:0ms linear }
[data-motion="reduced"] .btn:active,[data-motion="reduced"] .btn.button-hover,
[data-motion="reduced"] .menu-trigger:active,[data-motion="reduced"] .menu-item:active { transform:none; opacity:.78 }
[data-motion="reduced"] .fly-layer { display:none }
[data-motion="reduced"] .badge,[data-motion="reduced"] .cart-count { animation:none }
[data-motion="reduced"] .sku-refresh { transform:none; opacity:1 }
@media (prefers-reduced-motion: reduce) {
  .store { --motion:0ms linear; --press:0ms linear }
  .select-menu { --duration:0ms }
  .btn:active,.btn.button-hover,.menu-trigger:active,.menu-item:active { transform:none; opacity:.78 }
  .fly-layer { display:none }
  .bouncing .badge,.bouncing .cart-count { animation:none }
  .sku-refresh { transform:none; opacity:1 }
}
`,
  'src/components/CartRow.vue': `<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { state, quantity, money, type Line } from '../shop'
import { toggle, available } from '../commerce'
import { skuLabel, stock } from '../merchandise'
import { detail, nameOf } from '../navigation'
import { tr } from '../appearance'
import ProductArt from './ProductArt.vue'
import Stepper from './Stepper.vue'

// #ifdef H5
import { bindMouseDrag } from '../motion'
// #endif
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{ rowKey:string; line?:Line; active:boolean }>()
const emit=defineEmits<{ activate:[key:string] }>()
const label=computed(()=>props.line ? nameOf(props.line.item)+' '+skuLabel(props.line.item,props.line.sku)
  : props.rowKey+' · '+tr('已下架','Unavailable'))
const checked=computed(()=>!state.unchecked.includes(props.rowKey))
const open=ref(false)
const confirming=ref(false)
watch(()=>props.active,active=>{
  if (!active) { open.value=false; confirming.value=false }
})

// 横向位移达到阈值后才接管手势。纵向移动始终交由页面滚动。
const width=96
const drag=ref<number|null>(null)
const offset=computed(()=>drag.value??(open.value?-width:0))
type Point={ clientX:number; clientY:number }
let start:Point|undefined
let moved=false
function begin(point:Point) {
  moved=false
  start=point
  if (!props.active) emit('activate',props.rowKey)
}
function move(point:Point) {
  if (!start) return
  const dx=point.clientX-start.clientX
  const dy=point.clientY-start.clientY
  if (!moved) {
    if (Math.max(Math.abs(dx),Math.abs(dy))<8) return
    if (Math.abs(dx)<=Math.abs(dy)) { start=undefined; return }
    moved=true
  }
  drag.value=Math.max(-width,Math.min(0,dx-(open.value?width:0)))
}
function finish(cancelled=false) {
  if (drag.value!==null && !cancelled) open.value=drag.value < -width/2
  drag.value=null
  start=undefined
}
function touchStart(event:TouchEvent) {
  if (event.touches.length===1) begin(event.touches[0]!)
  else finish(true)
}
function touchMove(event:TouchEvent) {
  if (event.touches.length===1) move(event.touches[0]!)
  else finish(true)
}

// H5 的鼠标拖动和触屏使用同一方向锁，拖动后拦截浏览器合成的点击。
// #ifdef H5
let track:HTMLElement|null
let row:HTMLElement|null
let unbind:(()=>void)|undefined
function escape(event:KeyboardEvent) {
  if (event.key==='Escape' && (confirming.value || open.value)) cancel()
}
function blockClick(event:MouseEvent) {
  if (moved && event.detail) { event.preventDefault(); event.stopImmediatePropagation() }
}
onMounted(()=>{
  track=document.getElementById('track-'+props.rowKey)
  row=track?.closest('.cart-row')??null
  row?.addEventListener('keydown',escape)
  if (track) unbind=bindMouseDrag(track,begin,move,finish)
  track?.addEventListener('click',blockClick,true)
})
onUnmounted(()=>{
  unbind?.()
  row?.removeEventListener('keydown',escape)
  track?.removeEventListener('click',blockClick,true)
})
// #endif

function ask() {
  emit('activate',props.rowKey)
  confirming.value=true
  // #ifdef H5
  nextTick(()=>document.getElementById('confirm-'+props.rowKey)?.focus({preventScroll:true}))
  // #endif
}
function cancel() {
  confirming.value=false
  open.value=false
  emit('activate','')
  // #ifdef H5
  nextTick(()=>document.getElementById('delete-'+props.rowKey)?.focus({preventScroll:true}))
  // #endif
}
function remove() {
  if (confirming.value && quantity(props.rowKey,0)) emit('activate','')
}
</script>
<template>
  <view class="panel cart-row">
    <view :id="'track-'+rowKey" class="cart-track block stack" :class="{dragging:drag!==null,masked:confirming}"
      :style="{transform:'translate3d('+offset+'px,0,0)'}"
      @touchstart="touchStart" @touchmove="touchMove" @touchend="finish()" @touchcancel="finish(true)">
      <view v-if="line" class="basket-item">
        <button class="btn check-label" role="checkbox" :aria-label="label" :aria-checked="checked" @click="toggle(rowKey)">
          <text class="tick" :class="{checked}">{{ checked?'✓':'' }}</text>
        </button>
        <button class="btn thumb" :aria-label="nameOf(line.item)" @click="detail(line.item.id)"><ProductArt :product-id="line.item.id" :sku="line.sku"/></button>
        <view class="summary stack tight">
          <text class="item-name">{{ nameOf(line.item) }}</text>
          <text class="secondary">{{ skuLabel(line.item,line.sku) }}</text>
          <text class="price">{{ money(line.price) }}</text>
        </view>
      </view>
      <view class="between" :class="{ruled:!!line}">
        <text v-if="!line">{{ label }}</text>
        <button :id="'delete-'+rowKey" class="btn small cart-delete" role="button" :tabindex="open?-1:0"
          :aria-hidden="open" :aria-label="tr('删除 ','Delete ')+label" @click="ask">{{ tr('删除','Delete') }}</button>
        <template v-if="line">
          <text class="secondary">{{ tr('库存 ','Stock ')+stock(line.item,line.sku) }}</text>
          <Stepper :qty="line.qty" :max="stock(line.item,line.sku)" @change="quantity(rowKey,$event)"/>
        </template>
      </view>
      <text v-if="line && !available(line)" class="notice">{{ tr('库存不足，请调整数量或移除商品。','Insufficient stock. Change quantity or remove item.') }}</text>
      <button class="btn swipe-delete" role="button" :style="{width:width+'px'}" :tabindex="open?0:-1"
        :aria-hidden="!open" :aria-label="tr('删除 ','Delete ')+label" @click="ask">{{ tr('删除','Delete') }}</button>
    </view>
    <view v-if="confirming" class="cart-prompt stack tight" role="group" :aria-label="label">
      <text class="label">{{ label }}</text>
      <view class="inline">
        <button class="btn small" role="button" tabindex="0" @click="cancel">{{ tr('取消','Cancel') }}</button>
        <button :id="'confirm-'+rowKey" class="btn small cart-confirm" role="button" tabindex="0"
          :aria-label="tr('确认删除 ','Confirm delete ')+label" @click="remove">{{ tr('确认删除','Confirm delete') }}</button>
      </view>
    </view>
  </view>
</template>
<style>
.cart-row { display:grid; grid-template-columns:minmax(0,1fr) }
.cart-track,.cart-prompt { grid-area:1/1 }
.cart-track { position:relative; touch-action:pan-y pinch-zoom; transition:transform var(--motion) }
.cart-track.dragging { transition:none; cursor:grabbing }
.cart-track.masked { visibility:hidden }
.swipe-delete,.cart-confirm { background:#b4233d; color:white; font-weight:650 }
.swipe-delete { position:absolute; left:100%; top:0; height:100%; border-radius:0 }
.swipe-delete:focus-visible { outline:2px solid white; outline-offset:-5px }
.cart-prompt { align-items:center; justify-content:center; padding:12px; text-align:center }
</style>
`,
  'src/components/FlyLayer.vue': `<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { reduced } from '../appearance'
import type { Flight, Point } from '../motion'
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{ flight?:Flight }>()
const emit=defineEmits<{ land:[] }>()
const dots=ref<{id:number; style:Record<string,string>}[]>([])
let serial=0
const timers=new Map<number,ReturnType<typeof setTimeout>>()
function clear() {
  timers.forEach(timer=>clearTimeout(timer))
  timers.clear()
  dots.value=[]
}
function land(id:number) {
  if (!timers.has(id)) return
  clearTimeout(timers.get(id))
  timers.delete(id)
  dots.value=dots.value.filter(dot=>dot.id!==id)
  if (!reduced.value) emit('land')
}
function launch(from:Point,to:Point) {
  const id=++serial
  const dx=to.x-from.x, dy=to.y-from.y
  // 外层匀速移动，内层沿竖轴做两段反向的二次缓动，叠加为抛物线。
  const arc=Math.min(114,from.y*.7,54+Math.abs(dx)*.22)
  dots.value.push({id,style:{
    left:from.x-8+'px',top:from.y-8+'px','--dx':dx+'px','--dy':dy+'px','--lift':-arc+'px',
  }})
  // 部分小程序切到后台可能丢失 animationend。
  timers.set(id,setTimeout(()=>land(id),420))
}
watch(()=>props.flight,f=>{ if (f?.to && !reduced.value) launch(f.from,f.to) })
watch(reduced,value=>{ if (value) clear() })
onUnmounted(clear)
</script>
<template>
  <view v-if="dots.length" class="fly-layer" aria-hidden="true">
    <view v-for="dot in dots" :key="dot.id" class="fly-dot" :style="dot.style" @animationend="land(dot.id)">
      <view class="fly-core"></view>
    </view>
  </view>
</template>
`,
  'src/components/ProductGallery.vue': `<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted, shallowRef, watch, type ComponentPublicInstance } from 'vue'
import { reduced, tr } from '../appearance'
import ProductArt from './ProductArt.vue'
defineOptions({ options:{styleIsolation:'shared'} })
defineProps<{ productId:string; sku:number }>()
const labels=computed(()=>[tr('商品全图','Full view'),tr('局部细节','Close-up'),tr('配色对比','Color comparison')])
const current=ref(0)

// #ifdef H5
const track=shallowRef<ComponentPublicInstance | HTMLElement>()
// uni-view 的组件事件与原生滚动事件不同，直接监听实际吸附容器。
let viewport:HTMLElement|undefined
onMounted(()=>{
  viewport=track.value instanceof HTMLElement ? track.value : track.value?.$el
  viewport?.addEventListener('scroll',readSlide,{passive:true})
})
onUnmounted(()=>viewport?.removeEventListener('scroll',readSlide))
function readSlide(event:Event) {
  const el=event.currentTarget as HTMLElement
  if (!el.clientWidth) return
  // iOS 边缘回弹时 scrollLeft 可能越界。
  current.value=Math.max(0,Math.min(labels.value.length-1,Math.round(el.scrollLeft/el.clientWidth)))
}
watch(reduced,instant=>{ if (instant) show(current.value) })
// #endif
function show(index:number) {
  // #ifdef H5
  const el=viewport
  if (el) {
    const left=index*el.clientWidth
    if (reduced.value || !el.scrollTo) el.scrollLeft=left
    else el.scrollTo({left,behavior:'smooth'})
  }
  // #endif
  // #ifndef H5
  current.value=index
  // #endif
}
</script>
<template>
  <view class="gallery">
    <view class="gallery-stage">
      <!-- #ifdef H5 -->
      <view ref="track" class="gallery-track">
        <view v-for="(label,i) in labels" :key="i" class="gallery-frame" :class="'gallery-view-'+i" role="img" :aria-label="label">
          <ProductArt :product-id="productId" :sku="sku"/>
          <view v-if="i===2" class="gallery-alt"><ProductArt :product-id="productId" :sku="(sku+2)%4"/></view>
        </view>
      </view>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <swiper class="gallery-swiper" :current="current" :duration="reduced?0:260" @change="current=$event.detail.current">
        <swiper-item v-for="(label,i) in labels" :key="i">
          <view class="gallery-frame" :class="'gallery-view-'+i" role="img" :aria-label="label">
            <ProductArt :product-id="productId" :sku="sku"/>
            <view v-if="i===2" class="gallery-alt"><ProductArt :product-id="productId" :sku="(sku+2)%4"/></view>
          </view>
        </swiper-item>
      </swiper>
      <!-- #endif -->
    </view>
    <view class="gallery-dots">
      <button v-for="(label,i) in labels" :key="i" class="btn gallery-dot" :class="{active:current===i}"
        :aria-label="label" :aria-pressed="current===i" tabindex="0" @click="show(i)">
        <view class="gallery-mark"></view>
      </button>
    </view>
  </view>
</template>
<style>
.gallery { min-width:0; width:100% }
.gallery-stage { position:relative; aspect-ratio:1.16; overflow:hidden }
.gallery-track,.gallery-swiper { position:absolute; inset:0; width:100%; height:100% }
/* #ifdef H5 */
.gallery-track {
  display:flex; overflow-x:auto; overflow-y:hidden; overscroll-behavior-x:contain;
  scroll-snap-type:x mandatory; scrollbar-width:none;
}
.gallery-track::-webkit-scrollbar { display:none }
/* #endif */
.gallery-frame { position:relative; width:100%; height:100%; flex:none; overflow:hidden; scroll-snap-align:center }
.gallery-view-1 .art { transform:scale(1.84) rotate(-9deg) }
.gallery-view-2 { background:linear-gradient(145deg,var(--glow),var(--paper) 58%,var(--tint)) }
.gallery-view-2 .art { background:none; transform:translate(-17%,5%) scale(.76); z-index:1 }
.gallery-alt { position:absolute; inset:0 }
.gallery-alt .art { transform:translate(19%,-6%) scale(.71); z-index:0 }
.gallery-dots { display:flex; justify-content:center; align-items:center }
.gallery-dot { width:36px; min-height:38px; flex:none }
.gallery-mark { height:7px; width:7px; border-radius:7px; background:var(--muted); opacity:.4;
  transition:width var(--motion),opacity var(--motion),background-color var(--motion) }
.gallery-dot.active .gallery-mark { width:24px; opacity:1; background:var(--brand) }
</style>
`,
  'src/components/ProductOptions.vue': `<script setup lang="ts">
import { computed, getCurrentInstance, onUnmounted, ref, watch } from 'vue'
import { reduced, tr } from '../appearance'
import { cart, money, type Product } from '../shop'
import { features, skuLabel, price, stock, lineKey, original, sales } from '../merchandise'
import { put } from '../commerce'
import { count, nameOf, description, go, buy } from '../navigation'
import { center, type Flight } from '../motion'
import ProductArt from './ProductArt.vue'
import Stepper from './Stepper.vue'
defineOptions({ options:{styleIsolation:'shared'} })
const props=defineProps<{item:Product; sheet?:boolean}>()
const emit=defineEmits<{change:[sku:number]; added:[flight:Flight]; done:[]}>()
const vm=getCurrentInstance()!.proxy
const info=computed(()=>features(props.item))
const color=ref(0)
const size=ref(0)
const sku=computed(()=>color.value*2+size.value)
const qty=ref(1)
const remaining=computed(()=>stock(props.item,sku.value))
const key=computed(()=>lineKey(props.item.id,sku.value))
// 立即购买独立结算，只有加购需要扣除购物车中同款同规格的数量。
const capacity=computed(()=>Math.max(0,remaining.value-(cart[key.value]??0)))
const limit=computed(()=>props.sheet?capacity.value:remaining.value)
watch(limit,n=>{qty.value=Math.min(qty.value,n)||1})
// 微信端普通节点的 key 不会触发重新挂载，用短暂的起始态重播数字过渡。
const refreshing=ref(false)
let refreshTimer:ReturnType<typeof setTimeout>
watch(sku,value=>{
  emit('change',value)
  if (reduced.value) return
  refreshing.value=true
  clearTimeout(refreshTimer)
  refreshTimer=setTimeout(()=>{refreshing.value=false},32)
})
onUnmounted(()=>clearTimeout(refreshTimer))
const done=ref(false)
async function add() {
  if (done.value || !put(props.item,sku.value,qty.value)) return
  if (props.sheet) {
    done.value=true
    emit('done')
  }
  if (reduced.value) return
  const [from,to]=await Promise.all([
    center(vm,'.add-cart'),props.sheet?undefined:center(vm,'.cart-count'),
  ])
  if (from && (props.sheet || to) && !reduced.value) emit('added',{from,to})
}
</script>
<template>
  <view :class="sheet?'stack sku-options':'detail-copy'">
    <view class="sku-header">
      <view v-if="sheet" class="thumb"><ProductArt :product-id="item.id" :sku="sku"/></view>
      <view class="stack tight sku-title">
        <view class="between"><text class="heading">{{ nameOf(item) }}</text>
          <text v-if="!sheet" class="secondary">{{ tr('已售 ','Sold ') }}{{ sales(item) }}</text>
        </view>
        <text v-if="!sheet" class="secondary">{{ description(item) }}</text>
        <view class="inline" aria-live="polite">
          <text class="heading brand sku-number" :class="{'sku-refresh':refreshing}">{{ money(price(item,sku)) }}</text>
          <text v-if="original(item,sku)>price(item,sku)" class="was">{{ money(original(item,sku)) }}</text>
        </view>
      </view>
    </view>
    <view class="stack tight">
      <text class="label">{{ tr('颜色','Color') }}</text>
      <view class="choices">
        <button v-for="(option,i) in info.colors" :key="option" class="btn pill" tabindex="0" :class="{picked:i===color}" :aria-pressed="i===color" @click="color=i">{{ option }}</button>
      </view>
    </view>
    <view class="stack tight">
      <text class="label">{{ tr('规格','Size') }}</text>
      <view class="choices">
        <button v-for="(option,i) in info.sizes" :key="option" class="btn pill" tabindex="0" :class="{picked:i===size}" :aria-pressed="i===size" @click="size=i">{{ option }}</button>
      </view>
    </view>
    <view class="between">
      <view aria-live="polite"><text class="label">{{ skuLabel(item,sku) }}</text>
        <text class="secondary sku-number" :class="{'sku-refresh':refreshing}">{{ remaining?tr('库存 ','In stock: ')+remaining:tr('已售罄','Sold out') }}</text>
      </view>
      <Stepper :max="limit" :qty="qty" @change="qty=$event"/>
    </view>
    <view class="choices">
      <button class="btn add-cart" tabindex="0" :class="sheet?'primary submit':'soft'" :disabled="done || qty>capacity" @click="add">
        {{ remaining && qty>capacity && !done?tr('超出可加购数量','Cart limit reached'):tr('加入购物车','Add to cart') }}
      </button>
      <button v-if="!sheet" class="btn primary" tabindex="0" :disabled="!remaining" @click="buy(key,qty)">{{ tr('立即购买','Buy now') }}</button>
    </view>
    <button v-if="!sheet" class="btn brand view-cart" tabindex="0" @click="go('cart')">
      {{ tr('查看购物车','View cart') }} <text class="cart-count" aria-live="polite">({{ count }})</text> →
    </button>
  </view>
</template>
`,
  'src/motion.ts': `import type { ComponentPublicInstance } from 'vue'

export interface Point { x:number; y:number }
export interface Flight { from:Point; to?:Point }

// 小程序查询不能跨自定义组件，起点与终点分别由拥有节点的组件测量。
export function center(vm:ComponentPublicInstance|null,selector:string):Promise<Point|undefined> {
  if (!uni.createSelectorQuery) return Promise.resolve(undefined)
  return new Promise(resolve=>{
    uni.createSelectorQuery().in(vm).select(selector).boundingClientRect(rect=>{
      if (!rect || Array.isArray(rect) || rect.left==null || rect.top==null || !rect.width || !rect.height) {
        resolve(undefined)
        return
      }
      resolve({x:rect.left+rect.width/2,y:rect.top+rect.height/2})
    }).exec()
  })
}

// #ifdef H5
// 鼠标拖出控件后继续跟踪，窗口失焦、指针取消、组件卸载时统一解除监听。
export function bindMouseDrag(element:HTMLElement,begin:(e:PointerEvent)=>void,
  move:(e:PointerEvent)=>void,finish:(cancelled:boolean)=>void) {
  function down(event:PointerEvent) {
    if (event.pointerType!=='mouse' || event.button!==0) return
    begin(event)
    window.addEventListener('pointermove',move)
    window.addEventListener('pointerup',end)
    window.addEventListener('pointercancel',end)
    window.addEventListener('blur',end)
  }
  function end(event?:Event) {
    window.removeEventListener('pointermove',move)
    window.removeEventListener('pointerup',end)
    window.removeEventListener('pointercancel',end)
    window.removeEventListener('blur',end)
    if (event) finish(event.type!=='pointerup')
  }
  element.addEventListener('pointerdown',down)
  return ()=>{
    element.removeEventListener('pointerdown',down)
    end()
  }
}
// #endif
`,
};
