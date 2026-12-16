// Decode the physical pieces before the table creates its meshes and hit targets.
const panel = document.querySelector('#loading');
const status = panel.querySelector('h1');
const detail = panel.querySelector('p');
const retry = panel.querySelector('button');
const meter = panel.querySelector('progress');
const app = document.querySelector('#app');
const pieces = [
  ...['watcher','ironclad','silent','defect'].map(id=>'opening-tabletop/'+id+'-board.png'),
  'retail/maps/map-act-i-a.jpg',
  'tabletop-backs/monster-act-i.png', 'tabletop-events/act1-back.png',
  ...['diff','nor_gl','rough'].map(part=>'tabletop/wood-'+part+'.jpg'),
  ...['monster','elite','event','rest','shop','chest','boss/guardian','boss/slime','boss/hexaghost']
    .map(icon=>'steam/ui/map/'+icon+'.png')
];
const images = new Map();
window.openingImage = path => images.get(new URL(path,document.baseURI).href);
const url = name => new URL('assets/'+name,document.baseURI).href;
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
const frame = () => new Promise(resolve=>requestAnimationFrame(resolve));
let loaded = 0;
const partial = new Map();
const workers = 5;
const webFormat = /^(opening-tabletop\/.*-board\.png|retail\/maps\/map-act-i-a\.jpg|tabletop-backs\/monster-act-i\.png|tabletop-events\/act1-back\.png)$/;
const compact = name => 'web/'+name.split('/').pop().replace(/\.(png|jpg)$/,'.webp');
meter.max = pieces.length;
function progress() {
  const bytes = loaded + [...partial.values()].reduce((sum,n)=>sum+n,0);
  detail.textContent = '已就绪 '+images.size+' / '+pieces.length+'　·　'+(bytes/1048576).toFixed(1)+' MB';
  meter.value = images.size;
}
async function load(name, attempt) {
  const controller = new AbortController();
  let timer;
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(()=>controller.abort(),18000);
  };
  arm();
  try {
    const useWeb = attempt < 2 && webFormat.test(name);
    const response = await fetch(url(useWeb ? compact(name) : name),{
      signal:controller.signal,cache:attempt?'reload':'default',priority:'high'
    });
    if (!response.ok) throw new Error(name+' '+response.status);
    const reader = response.body.getReader();
    const parts = [];
    let received = 0;
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      arm();
      parts.push(value);
      received += value.byteLength;
      partial.set(name,received);
      progress();
    }
    const image = new Image();
    const src = URL.createObjectURL(new Blob(parts,{type:response.headers.get('Content-Type')}));
    try {
      image.src = src;
      await image.decode();
    } finally {
      URL.revokeObjectURL(src);
    }
    images.set(url(name),image);
    loaded += received;
  } finally {
    clearTimeout(timer);
    partial.delete(name);
    progress();
  }
}
async function prepare() {
  retry.hidden = true;
  status.textContent = '正在准备桌面';
  const queue = pieces.filter(name=>!images.has(url(name)));
  progress();
  async function worker() {
    while (queue.length) {
      const name = queue.shift();
      for (let attempt=0;attempt<3;attempt++) {
        try { await load(name,attempt); break; }
        catch (error) {
          if (attempt===2) console.warn('未能载入',name,error);
          else await pause(400*(attempt+1));
        }
      }
    }
  }
  await Promise.all(Array.from({length:workers},worker));
  if (images.size!==pieces.length) {
    status.textContent='部分桌面资源未能加载';
    detail.textContent='还差 '+(pieces.length-images.size)+' 项，已加载的内容会保留。';
    retry.hidden=false;
    retry.onclick=prepare;
    return;
  }
  status.textContent='正在摆放角色板';
  detail.textContent='地图和角色板已就绪';
  let timer;
  try {
    const start = async () => {
      await import('./assets/sample-CrS1_sBU.js?table=2');
      await window.openingReady;
      await frame();
      await frame();
      if (document.querySelectorAll('[data-opening-hit^="character:"]:enabled').length!==4)
        throw new Error('角色板未准备好');
    };
    await Promise.race([start(), new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('启动超时')),45000);
    })]);
    app.inert=false;
    panel.remove();
  } catch (error) {
    console.error(error);
    status.textContent='桌面启动失败';
    detail.textContent='请检查网络后重试。';
    retry.hidden=false;
    retry.onclick=()=>location.reload();
  } finally {clearTimeout(timer)}
}
prepare();
