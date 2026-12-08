'use strict';
const KEY = 'photo-assistant-v1';
const SESSION_KEY = 'photo-assistant-session-v1';
let session = null;
try { const value = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); if(value && value.email === 'photo@example.com' && value.name === 'Фотограф') session = value; } catch {}
const $ = (selector) => document.querySelector(selector);
let toolsReady = false;
const costDefaults = {hours:2,rate:3500,studio:0,travel:0,gear:0,photos:20,retouch:150,discount:0};
const tags = ['Свет', 'Портрет', 'Локация', 'Детали'];
const fresh = () => ({
  ideas: [
    {id:'demo-1',title:'Свет сквозь лепестки',description:'Поймать утренний свет в цветущем саду. Крупные планы, мягкие тени и ощущение первого тёплого дня.',tag:'Свет',favorite:false,photo:'',created:Date.now()},
    {id:'demo-2',title:'Портрет без позы',description:'Попросить человека вспомнить любимое место. Снимать между словами — там самые настоящие эмоции.',tag:'Портрет',favorite:true,photo:'',created:Date.now()},
    {id:'demo-3',title:'Тихий лес',description:'Первые лучи между деревьями. Приглушённые оттенки, движение веток, ощущение маленького секрета.',tag:'Локация',favorite:false,photo:'',created:Date.now()}
  ],
  shoots: [],
  tasks: ['Камера и объективы','Заряженные аккумуляторы','Карты памяти и запасная карта','Отражатель или вспышка','Референсы и план кадров','Контакты команды и адрес локации'].map((title,i)=>({id:'task-'+i,title,done:false}))
});
let state = fresh();
let storageProblem = false;
try { const saved = localStorage.getItem(KEY); if(saved){const parsed=JSON.parse(saved);if(!parsed || !['ideas','shoots','tasks'].every(k=>Array.isArray(parsed[k])))throw new Error('Некорректный формат');state=parsed;} } catch { storageProblem=true; }
if(!Array.isArray(state.locations))state.locations=[];
if(!state.cost || typeof state.cost!=='object')state.cost={...costDefaults};
if(!state.brief || typeof state.brief!=='object')state.brief=null;
let tagFilter = '', favoritesOnly = false;
let toastTimer;
function announce(message){$('#status').textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#status').textContent='',4200);}
function update(change){if(!session){announce('Сначала войди в демонстрационный аккаунт.');return false;}const next=JSON.parse(JSON.stringify(state));change(next);try{localStorage.setItem(KEY,JSON.stringify(next));state=next;render();return true;}catch{announce('Не удалось сохранить. Возможно, память браузера заполнена. Попробуй фото меньшего размера.');return false;}}
function element(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node;}
function action(text,label,handler,className){const button=element('button','btn '+(className||''),text);button.type='button';button.setAttribute('aria-label',label);button.addEventListener('click',handler);return button;}
function empty(container,text){container.append(element('p','empty',text));}
function renderIdeas(){
  $('#total').textContent=state.ideas.length;
  const filters=$('#filters');filters.replaceChildren();
  for(const tag of ['',...tags]){const b=action(tag||'Все идеи','Фильтр: '+(tag||'все идеи'),()=>{tagFilter=tag;renderIdeas();},tagFilter===tag?'selected':'');b.setAttribute('aria-pressed',String(tagFilter===tag));filters.append(b);}
  const query=$('#search').value.trim().toLocaleLowerCase('ru');
  const ideas=state.ideas.filter(idea=>(!tagFilter||idea.tag===tagFilter)&&(!favoritesOnly||idea.favorite)&&(!query||(idea.title+' '+idea.description+' '+idea.tag).toLocaleLowerCase('ru').includes(query)));
  const list=$('#ideas');list.replaceChildren();
  if(!ideas.length){empty(list,state.ideas.length?'Здесь пока тихо. Попробуй другой тег или поисковый запрос.':'Первая идея — начало истории. Добавь то, что тебя вдохновляет.');return;}
  for(const idea of ideas){
    const card=element('article','card idea');const visual=element('div','visual art-'+(Math.max(0,tags.indexOf(idea.tag))%3));
    const demoPhoto = {'demo-1':'assets/flowers.jpg','demo-2':'assets/portrait.jpg','demo-3':'assets/forest.jpg'}[idea.id];
    if(idea.photo || demoPhoto){const img=element('img');img.src=idea.photo || demoPhoto;img.alt='Референс: '+idea.title;visual.append(img);}else{const symbol=element('span','art-symbol',['✧','◌','✧','❋'][Math.max(0,tags.indexOf(idea.tag))]);symbol.setAttribute('aria-hidden','true');visual.append(symbol);}
    visual.append(element('span','tag',idea.tag));
    const heart=action(idea.favorite?'♥':'♡',(idea.favorite?'Убрать из избранного: ':'В избранное: ')+idea.title,()=>{update(s=>{const item=s.ideas.find(i=>i.id===idea.id);item.favorite=!item.favorite;});},'heart');heart.setAttribute('aria-pressed',String(idea.favorite));visual.append(heart);
    const body=element('div','card-body');body.append(element('h3','',idea.title),element('p','',idea.description));const bottom=element('div','card-bottom');bottom.append(element('span','',new Intl.DateTimeFormat('ru',{day:'numeric',month:'long'}).format(new Date(idea.created))),action('Удалить','Удалить идею: '+idea.title,()=>{if(confirm('Удалить идею «'+idea.title+'»?'))update(s=>s.ideas=s.ideas.filter(i=>i.id!==idea.id));},'delete'));body.append(bottom);card.append(visual,body);list.append(card);
  }
}
function renderShoots(){
  $('#shoot-total').textContent=state.shoots.filter(s=>!s.done).length;
  const list=$('#shoots');list.replaceChildren();
  if(!state.shoots.length){empty(list,'Пока ни одной съёмки. Выбери день, место и дай своей идее случиться.');return;}
  const sorted=[...state.shoots].sort((a,b)=>Number(a.done)-Number(b.done)||a.date.localeCompare(b.date));
  for(const shoot of sorted){const card=element('article','card shoot'+(shoot.done?' done':''));const body=element('div','card-body');const time=element('time','',new Intl.DateTimeFormat('ru',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(shoot.date)));time.dateTime=shoot.date;body.append(time,element('h3','',shoot.title),element('p','',shoot.location));if(shoot.notes)body.append(element('p','',shoot.notes));const bottom=element('div','card-bottom');bottom.append(action(shoot.done?'↶ Вернуть в планы':'✓ Съёмка завершена','Изменить статус: '+shoot.title,()=>update(s=>{const item=s.shoots.find(i=>i.id===shoot.id);item.done=!item.done;}),'finish'),action('Удалить','Удалить съёмку: '+shoot.title,()=>{if(confirm('Удалить эту съёмку?'))update(s=>s.shoots=s.shoots.filter(i=>i.id!==shoot.id));},'delete'));body.append(bottom);card.append(body);list.append(card);}
}
function renderTasks(){const list=$('#checklist');list.replaceChildren();const done=state.tasks.filter(t=>t.done).length;$('#progress').textContent=done+' из '+state.tasks.length;$('#progress-bar').max=state.tasks.length||1;$('#progress-bar').value=done;$('#progress-bar').setAttribute('aria-label','Готово '+done+' из '+state.tasks.length);
  for(const task of state.tasks){const row=element('div','task'+(task.done?' checked':''));const label=element('label');label.style.cssText='display:flex;align-items:center;gap:14px;flex:1;margin:0';const checkbox=element('input');checkbox.type='checkbox';checkbox.checked=task.done;checkbox.addEventListener('change',()=>{update(s=>{s.tasks.find(t=>t.id===task.id).done=checkbox.checked;});});label.append(checkbox,element('span','',task.title));row.append(label,action('×','Удалить пункт: '+task.title,()=>update(s=>s.tasks=s.tasks.filter(t=>t.id!==task.id)),'delete'));list.append(row);}
}
function render(){renderIdeas();renderShoots();renderTasks();if(toolsReady){renderLocations();renderCost();renderBrief();}}
for(const tab of document.querySelectorAll('[data-tab]'))tab.addEventListener('click',()=>{document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b===tab);b.setAttribute('aria-pressed',String(b===tab));});for(const name of ['ideas','shoots','checklist','cost','locations','brief'])$('#'+name+'-panel').hidden=name!==tab.dataset.tab;});
$('#search').addEventListener('input',renderIdeas);
$('#favorite-filter').addEventListener('click',()=>{favoritesOnly=!favoritesOnly;$('#favorite-filter').setAttribute('aria-pressed',String(favoritesOnly));renderIdeas();});
for(const selector of ['#add-top','#add-idea'])$(selector).addEventListener('click',()=>$('#idea-dialog').showModal());
$('#add-shoot').addEventListener('click',()=>$('#shoot-dialog').showModal());
for(const dialog of document.querySelectorAll('dialog')){dialog.querySelector('.close').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});}
function readPhoto(file){return new Promise((resolve,reject)=>{if(!file||!file.size)return resolve('');if(!['image/jpeg','image/png','image/webp'].includes(file.type))return reject(new Error('Выбери фото JPEG, PNG или WebP.'));if(file.size>5*1024*1024)return reject(new Error('Фото больше 5 МБ. Выбери файл поменьше.'));const reader=new FileReader();reader.onerror=()=>reject(new Error('Не удалось прочитать фото.'));reader.onload=()=>{const img=new Image();img.onerror=()=>reject(new Error('Не удалось открыть фото.'));img.onload=()=>{const scale=Math.min(1,1000/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',.78));};img.src=reader.result;};reader.readAsDataURL(file);});}
$('#idea-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const title=data.get('title').trim(),description=data.get('description').trim();if(!title||!description)return announce('Заполни название и описание.');const button=form.querySelector('button[type="submit"],button.wide');button.disabled=true;try{const photo=await readPhoto(data.get('photo'));if(update(s=>s.ideas.unshift({id:crypto.randomUUID(),title,description,tag:data.get('tag'),photo,favorite:false,created:Date.now()}))){tagFilter='';favoritesOnly=false;$('#search').value='';$('#favorite-filter').setAttribute('aria-pressed','false');renderIdeas();form.reset();$('#idea-dialog').close();announce('Идея сохранена. Пусть станет красивым кадром.');}}catch(error){announce(error.message);}finally{button.disabled=false;}});
$('#shoot-form').addEventListener('submit',e=>{e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const title=data.get('title').trim(),location=data.get('location').trim(),date=data.get('date');if(!title||!location||!date||!Number.isFinite(new Date(date).getTime()))return announce('Заполни название, место и дату.');if(update(s=>s.shoots.push({id:crypto.randomUUID(),title,location,date,notes:data.get('notes').trim(),done:false}))){form.reset();$('#shoot-dialog').close();announce('Съёмка добавлена в планы.');}});
$('#task-form').addEventListener('submit',e=>{e.preventDefault();const title=new FormData(e.currentTarget).get('task').trim();if(!title)return;if(update(s=>s.tasks.push({id:crypto.randomUUID(),title,done:false})))e.currentTarget.reset();});
$('#reset-checklist').addEventListener('click',()=>update(s=>s.tasks.forEach(t=>t.done=false)));
window.addEventListener('storage',e=>{if(e.key===KEY&&e.newValue){try{const next=JSON.parse(e.newValue);if(['ideas','shoots','tasks'].every(k=>Array.isArray(next[k]))){state=next;render();}}catch{}}});
syncSession();
render();
if(storageProblem)announce('Не удалось прочитать сохранение. Старые данные не перезаписаны; проверь настройки хранения браузера.');

function syncSession(){
  $('#auth-screen').hidden=Boolean(session);
  $('#workspace').hidden=!session;
  document.body.classList.toggle('signed-in',Boolean(session));
}
$('#fill-demo').addEventListener('click',()=>{
  $('#login-email').value='photo@example.com';
  $('#login-password').value='demo1234';
  $('#login-error').textContent='';
  $('#login-form button[type=submit]').focus();
});
$('#login-form').addEventListener('submit',e=>{
  e.preventDefault();
  const email=$('#login-email').value.trim().toLowerCase();
  const password=$('#login-password').value;
  if(email!=='photo@example.com'||password!=='demo1234'){
    $('#login-error').textContent='Данные не подошли. Используй демопочту и пароль из подсказки ниже.';
    $('#login-password').setAttribute('aria-invalid','true');
    $('#login-password').setAttribute('aria-describedby','login-error');
    return;
  }
  const next={email,name:'Фотограф',signedInAt:Date.now()};
  try {localStorage.setItem(SESSION_KEY,JSON.stringify(next));}
  catch {$('#login-error').textContent='Браузер не разрешает сохранить вход. Проверь настройки хранения данных.';return;}
  session=next;
  $('#login-error').textContent='';
  $('#login-password').removeAttribute('aria-invalid');
  $('#login-password').value='';
  syncSession();render();
  $('#ideas-panel').focus({preventScroll:true});
  announce('Ты в своём пространстве. Начнём с вдохновения?');
});
$('#logout').addEventListener('click',()=>{
  try {localStorage.removeItem(SESSION_KEY);}catch {announce('Не удалось выйти: браузер ограничил доступ к хранилищу.');return;}
  session=null;
  document.querySelectorAll('dialog[open]').forEach(d=>d.close());
  $('#login-form').reset();$('#login-error').textContent='';
  syncSession();$('#login-email').focus();
  announce('Ты вышла. Коллекция сохранена в этом браузере.');
});
window.addEventListener('storage',e=>{
  if(e.key===SESSION_KEY || e.key===null){
    try {const value=JSON.parse(localStorage.getItem(SESSION_KEY)||'null');session=value && value.email==='photo@example.com' && value.name==='Фотограф'?value:null;}catch{session=null;}
    if(!session)document.querySelectorAll('dialog[open]').forEach(d=>d.close());
    syncSession();
  }
});

// New tools extend the existing collection without changing its storage key.
function renderLocations(){
  const list=$('#locations');list.replaceChildren();
  const all=Array.isArray(state.locations)?state.locations:[];
  const query=$('#location-search').value.trim().toLocaleLowerCase('ru');
  const kind=$('#location-filter').value;
  const visible=all.filter(item=>(!kind||item.kind===kind)&&(!query||[item.title,item.address,item.light,item.notes].join(' ').toLocaleLowerCase('ru').includes(query)));
  if(!visible.length){empty(list,all.length?'Ничего не нашлось. Попробуй другой запрос или тип места.':'У каждого фотографа есть особенные места. Сохрани первое — с адресом, светом и своими заметками.');return;}
  for(const item of visible){
    const card=element('article','card location-card');
    const cover=element('div','visual location-cover');
    if(item.photo){const img=element('img');img.src=item.photo;img.alt='Локация: '+item.title;cover.append(img);}else cover.append(element('span','art-symbol','✧'));
    cover.append(element('span','tag',item.kind));
    const body=element('div','card-body');body.append(element('h3','',item.title),element('p','location-address',item.address));
    if(item.light)body.append(element('p','location-light','Свет: '+item.light));
    if(item.notes)body.append(element('p','',item.notes));
    const bottom=element('div','card-bottom');
    bottom.append(action('Изменить','Изменить локацию: '+item.title,()=>{
      const form=$('#location-form');form.reset();for(const field of ['id','title','address','kind','light','notes'])form.elements[field].value=item[field]||'';
      $('#location-dialog-title').textContent='Изменить место';$('#location-dialog').showModal();
    },'delete'),action('Удалить','Удалить локацию: '+item.title,()=>{if(confirm('Удалить локацию «'+item.title+'»?'))update(s=>s.locations=(s.locations||[]).filter(i=>i.id!==item.id));},'delete'));
    body.append(bottom);card.append(cover,body);list.append(card);
  }
}
$('#add-location').addEventListener('click',()=>{const form=$('#location-form');form.reset();form.elements.id.value='';$('#location-dialog-title').textContent='Сохранить место';$('#location-dialog').showModal();});
$('#location-search').addEventListener('input',renderLocations);$('#location-filter').addEventListener('change',renderLocations);
$('#location-form').addEventListener('submit',async e=>{
  e.preventDefault();const form=e.currentTarget;const data=new FormData(form);const title=data.get('title').trim(),address=data.get('address').trim();
  if(!title||!address)return announce('Заполни название и адрес или ориентир.');
  const id=data.get('id');const old=(state.locations||[]).find(i=>i.id===id);const button=form.querySelector('button[type=submit]');button.disabled=true;
  try{
    const file=data.get('photo');const photo=file&&file.size?await readPhoto(file):(old?.photo||'');
    const location={id:id||crypto.randomUUID(),title,address,kind:data.get('kind'),light:data.get('light').trim(),notes:data.get('notes').trim(),photo};
    if(update(s=>{if(!Array.isArray(s.locations))s.locations=[];const index=s.locations.findIndex(i=>i.id===location.id);if(index>=0)s.locations[index]=location;else s.locations.unshift(location);})){form.reset();$('#location-dialog').close();announce('Место сохранено в твоём атласе.');}
  }catch(error){announce(error.message);}finally{button.disabled=false;}
});
const rubles=new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:0});
function readCost(){
  const form=$('#cost-form');if(!form.checkValidity())return null;
  const value={};for(const key of Object.keys(costDefaults)){const input=form.elements[key];const number=Number(input.value);if(input.value.trim()===''||!Number.isFinite(number))return null;value[key]=number;}return value;
}
function renderCost(){
  const cost=readCost();const list=$('#cost-breakdown');list.replaceChildren();
  if(!cost){$('#cost-total').textContent='—';$('#cost-error').textContent='Проверь числа: расходы не могут быть отрицательными, скидка — от 0 до 100%.';return;}
  $('#cost-error').textContent='';
  const shooting=Math.round(cost.hours*cost.rate),retouch=Math.round(cost.photos*cost.retouch);
  const subtotal=shooting+cost.studio+cost.travel+cost.gear+retouch;
  const discount=Math.round(subtotal*cost.discount/100);
  for(const [label,amount] of [['Съёмка',shooting],['Студия',cost.studio],['Дорога',cost.travel],['Аренда техники',cost.gear],['Ретушь',retouch],['Скидка',-discount]]){
    const row=element('div');row.append(element('dt','',label),element('dd','',rubles.format(amount)));list.append(row);
  }
  $('#cost-total').textContent=rubles.format(subtotal-discount);
}
$('#cost-form').addEventListener('input',renderCost);
$('#cost-form').addEventListener('submit',e=>{e.preventDefault();const value=readCost();if(!value)return; if(update(s=>s.cost=value))announce('Расчёт сохранён. Вернёшься — он будет здесь.');});
const briefThemes={
  'Портрет':['Портрет без лица','Человек и его любимая вещь','Тихая эмоция','Портрет через отражение','Движение вместо позы'],
  'Предметы':['Натюрморт одного цвета','Обычный предмет как скульптура','Следы прошедшего дня','История одного цветка','Три вещи с разной фактурой'],
  'Прогулка':['Геометрия знакомой улицы','Маленькое среди большого','Окна и чужие истории','Город в отражениях','Место, мимо которого проходишь']
};
const briefLights=['Мягкий свет из окна','Боковой свет и глубокая тень','Первые лучи после рассвета','Только отражённый свет','Контровой свет','Пасмурный день'];
const briefLimits=['Сделай историю ровно из трёх кадров','Используй только один цветовой акцент','Сними всё с одной точки','Оставь две трети кадра пустыми','Покажи сюжет через детали','Не показывай главный объект целиком'];
const pick=values=>values[Math.floor(Math.random()*values.length)];
function renderBrief(){
  const brief=state.brief;const result=$('#brief-result');
  if(!brief || typeof brief.theme!=='string')return;
  result.replaceChildren();const star=element('span','paper-star');star.setAttribute('aria-hidden','true');result.append(star,element('p','eyebrow','ЗАДАНИЕ ДЛЯ ТЕБЯ / '+brief.genre),element('h3','',brief.theme));
  for(const [label,text] of [['Свет',brief.light],['Ограничение',brief.limit]]){const part=element('div','brief-part');part.append(element('span','section-label',label),element('p','',text));result.append(part);}
  const saved=Boolean(brief.savedIdeaId&&state.ideas.some(i=>i.id===brief.savedIdeaId));
  const save=action(saved?'Уже в коллекции ✓':'Сохранить в идеи →','Сохранить творческое задание в идеи',()=>{
    const current=state.brief;if(!current)return;if(current.savedIdeaId&&state.ideas.some(i=>i.id===current.savedIdeaId))return;
    const id=crypto.randomUUID();if(update(s=>{s.ideas.unshift({id,title:current.theme,description:'Свет: '+current.light+'\nОграничение: '+current.limit,tag:current.genre==='Портрет'?'Портрет':current.genre==='Предметы'?'Детали':'Локация',photo:'',favorite:false,created:Date.now()});s.brief.savedIdeaId=id;}))announce('Задание сохранено. Оно ждёт во «Вдохновении».');
  },'primary');save.disabled=saved;result.append(save);
}
$('#brief-form').addEventListener('submit',e=>{
  e.preventDefault();const selected=$('#brief-genre').value;const genre=selected==='Любой жанр'?pick(Object.keys(briefThemes)):selected;
  const themes=briefThemes[genre];if(!themes)return;
  const brief={genre,theme:pick(themes),light:pick(briefLights),limit:pick(briefLimits),savedIdeaId:null};
  if(state.brief && brief.theme===state.brief.theme && brief.light===state.brief.light && brief.limit===state.brief.limit)brief.theme=themes[(themes.indexOf(brief.theme)+1)%themes.length];
  update(s=>s.brief=brief);
});
for(const key of Object.keys(costDefaults)){
  const input=$('#cost-form').elements[key];const value=state.cost?.[key];
  input.value=Number.isFinite(value)&&value>=Number(input.min)&&value<=Number(input.max)?value:costDefaults[key];
}
toolsReady=true;renderLocations();renderCost();renderBrief();
