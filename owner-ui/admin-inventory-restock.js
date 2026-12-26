(() => {
function selectInventoryAlerts(groups, options = {}) {
  const norm = (v) =>
    String(v ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const list = Array.isArray(groups) ? groups : [];
  const opts = options && typeof options === 'object' ? options : {};
  const validShows = new Set(['low', 'empty', 'all', 'retired']);
  const show = validShows.has(opts.show) ? opts.show : 'low';
  const threshold =
    Number.isInteger(opts.threshold) && opts.threshold >= 0 && opts.threshold <= 1000
      ? opts.threshold
      : 5;
  const query = typeof opts.search === 'string' ? norm(opts.search).trim() : '';

  const count = (v) => Number.isSafeInteger(v) && v >= 0 ? v : 0;
  const projected = list.map((r) => {
    const distributable = count(r.available) + (opts.stockScope === 'circle' ? count(r.leaderAvailable) : 0);
    return { ...r, distributable, alertLevel: distributable === 0 ? 'empty' : distributable <= threshold ? 'low' : 'normal' };
  });
  const active = projected.filter((r) => !r.retired);
  const emptyCount = active.filter((r) => r.distributable <= 0).length;
  const lowCount = active.filter((r) => r.distributable > 0 && r.distributable <= threshold).length;

  let pool;
  if (show === 'retired') {
    pool = projected.filter((r) => Boolean(r.retired));
  } else if (show === 'empty') {
    pool = active.filter((r) => r.distributable <= 0);
  } else if (show === 'all') {
    pool = active;
  } else {
    pool = active.filter((r) => r.distributable <= threshold);
  }

  const rows = pool
    .filter(
      (r) => !query || [r.label, r.batchName, r.category].some((f) => norm(f).includes(query))
    )
    .map((r) => ({ ...r }))
    .sort(
      (a, b) => a.distributable - b.distributable || norm(a.label).localeCompare(norm(b.label), 'es')
    );

  return { rows, emptyCount, lowCount, totalAvailable: active.reduce((total, r) => total + r.distributable, 0) };
}
  const slot=document.querySelector('[data-inventory-restock]');
  if(!slot)return;
  const section=slot.closest('details'),dashboard=document.querySelector('[data-dashboard]');
  const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text)n.textContent=text;for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);return n;};
  const field=(text,n)=>{const label=el('label',text);label.append(n);return label;};
  const btn=text=>el('button',text,{type:'button',class:'ghost-button'});
  const audienceNames={hombre:'Hombre',mujer:'Mujer',unisex:'Unisex','':'Sin clasificar'};
  let data=null,busy=false,revision=0,preview=null,loaded=false,images=new Map();
  const status=el('p','',{role:'status','aria-live':'polite'});
  const refresh=btn('Actualizar existencias'),search=el('input','',{type:'search',placeholder:'Buscar premio, lote o categoría'});
  const threshold=el('input','',{type:'number',min:'0',max:'1000',value:'5',inputmode:'numeric'});
  try{const raw=localStorage.getItem('mazino-low-stock-threshold'),saved=raw===null?NaN:Number(raw);if(Number.isInteger(saved)&&saved>=0&&saved<=1000)threshold.value=String(saved);}catch{}
  const show=el('select');for(const [v,t]of [['low','Por agotarse y agotados'],['empty','Solo agotados'],['all','Todos los premios activos'],['retired','Retirados de las alertas']])show.append(el('option',t,{value:v}));
  const summary=el('p','Consulta el inventario para ver qué necesitas reponer.'),heading=el('h3','Inventario y reposición'),circleHint=el('p'),changeCircle=btn('Cambiar círculo');
  changeCircle.onclick=()=>{const control=document.querySelector('[data-admin-circle-select]');if(control){control.scrollIntoView({block:'center',behavior:'smooth'});control.focus();}};
  const controls=el('div','',{class:'restock-fields'}),list=el('div','',{class:'restock-list'});
  controls.append(field('Buscar',search),field('Avisar cuando queden',threshold),field('Mostrar',show),refresh);
  const editor=el('details','',{class:'restock-editor'});editor.append(el('summary','Reponer cupones'));
  const form=el('form','',{class:'restock-fields'}),mode=el('select'),target=el('select');
  mode.append(el('option','Premio existente',{value:'existing'}),el('option','Crear premio nuevo',{value:'new'}));
  const label=el('input','',{maxlength:'80',placeholder:'Nombre del premio'}),batchName=el('input','',{maxlength:'100',placeholder:'Opcional: nombre del lote'});
  const audience=el('select');for(const v of ['unisex','hombre','mujer'])audience.append(el('option',audienceNames[v],{value:v}));
  const category=el('input','',{maxlength:'60',placeholder:'Elige o escribe una categoría',list:'restock-categories'}),suggestions=el('datalist','',{id:'restock-categories'});
  const moveExisting=el('input','',{type:'checkbox'}),moveField=field('Reubicar también los códigos disponibles que ya cargué en otro lote de este círculo',moveExisting);
  const codes=el('textarea','',{rows:'5',required:'',autocomplete:'off',spellcheck:'false',placeholder:'Pega los códigos, uno por línea. También admite listas con barras al final.'});
  const newFields=el('div','',{class:'restock-fields restock-wide'});
  newFields.append(field('Nombre del premio',label),field('Lote nuevo (opcional)',batchName),field('Hombre, Mujer o Unisex',audience),field('Categoría nueva o existente',category),suggestions);
  const existingField=field('Premio y lote de destino',target),destination=el('p','',{class:'restock-wide'});
  const reviewButton=el('button','Revisar reposición',{type:'submit',class:'primary-action small-action'});
  const review=el('div','',{class:'restock-review restock-wide',hidden:''}),confirm=btn('Confirmar reposición'),edit=btn('Volver a editar');
  form.append(field('Qué vas a reponer',mode),existingField,newFields,destination,moveField,field('Códigos nuevos',codes),reviewButton,review);editor.append(form);
  slot.append(heading,circleHint,changeCircle,summary,controls,list,editor,status);
  const style=el('style');style.textContent='.restock-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px;align-items:end}.restock-fields[hidden],.restock-review[hidden],.restock-fields [hidden],.restock-row [hidden]{display:none!important}.restock-fields label{display:flex;flex-direction:column;gap:6px}.restock-wide,.restock-fields label:has(textarea){grid-column:1/-1}.restock-list{display:grid;gap:8px;margin:14px 0}.restock-row{display:flex;align-items:center;gap:12px;border:1px solid #51434a;border-radius:8px;padding:10px}.restock-row[data-low=true]{border-color:#b74453;background:#5a152122}.restock-row img{width:44px;height:44px;object-fit:contain;flex:none}.restock-row>div{flex:1;min-width:0}.restock-row small{display:block;overflow-wrap:anywhere}.restock-row button{flex:none}.restock-editor{padding:12px;border:1px solid #573640;border-radius:8px}.restock-editor>summary{cursor:pointer;font-weight:bold;margin-bottom:12px}.restock-review{padding:12px;border:1px solid #735f37;border-radius:8px}.restock-review button{margin:8px 8px 0 0}@media(max-width:480px){.restock-row{flex-wrap:wrap}.restock-row button{margin-left:auto}.restock-fields{grid-template-columns:1fr}}';slot.prepend(style);
  const request=(action,body={})=>api('/api/admin/rewards/inventory-'+action,{method:'POST',body:JSON.stringify(body)});
  function invalidate(){revision++;preview=null;review.hidden=true;confirm.disabled=true;}
  function selected(){return data?.groups.find(g=>g.key===target.value);}
  function stockLabel(g){return data?.stockScope==='circle'?`${g.available+(g.leaderAvailable||0)} disponibles para repartir`:`${g.available} disponibles centrales${g.delegated?` · ${g.delegated} en cupos`:''}`;}
  function stockDetail(g){const other=Math.max(0,(g.delegated||0)-(g.leaderAvailable||0));return `${g.available} en inventario central · ${g.leaderAvailable||0} en el cupo de la líder${other?` · ${other} en otros cupos (separados)`:''}`;}
  function renderDestination(){const g=selected();destination.textContent=mode.value==='new'?'Se creará un lote nuevo en la categoría que elijas.':g?`${g.label} → ${audienceNames[g.audience]} → ${g.category||'Sin categoría'} · ${stockLabel(g)}. Se conservarán la imagen y la clasificación del lote.`:'Elige un premio y lote de destino.';}
  function updateMode(){newFields.hidden=mode.value!=='new';moveField.hidden=mode.value!=='existing';existingField.hidden=mode.value!=='existing';label.required=category.required=mode.value==='new';target.required=mode.value==='existing';renderDestination();invalidate();}
  function prefetchImages(groups){
    const ids=[...new Set(groups.map(g=>g.batchId))].filter(id=>!images.has(id));
    for(let i=0;i<ids.length;i+=20){const chunk=ids.slice(i,i+20);const response=api('/api/admin/rewards/batch-image-list',{method:'POST',body:JSON.stringify({batchIds:chunk})}).then(r=>new Map((r.images||[]).map(row=>[row.batchId,row.imageData]))).catch(()=>new Map());for(const id of chunk)images.set(id,response.then(rows=>rows.get(id)));}
  }
  async function image(row,g){const source=await images.get(g.batchId);if(source&&/^data:image\/(png|jpeg|webp);base64,/i.test(source)&&row.isConnected)row.prepend(el('img','',{src:source,alt:g.label,loading:'lazy',decoding:'async'}));}
  function render(){
    if(!data)return;
    const limit=Number(threshold.value),term=search.value.trim().toLocaleLowerCase('es');
    const filtered=selectInventoryAlerts(data.groups,{show:show.value,threshold:limit,search:term,stockScope:data.stockScope}),groups=filtered.rows;
    heading.textContent='Inventario y reposición de '+(data.circleName||'Mazino');circleHint.textContent='Estás viendo '+(data.circleName||'Mazino')+'. Cada círculo tiene inventario separado; usa Cambiar círculo para ver los cupones de otro.';
    summary.textContent=data.stockScope==='circle'?`${data.circleName||'Círculo'} · ${filtered.totalAvailable} cupones disponibles para repartir · ${filtered.emptyCount} premios agotados · ${filtered.lowCount} por agotarse (hasta ${limit}). Incluye inventario central y cupo de la líder; los demás cupos se muestran por separado.`:`${data.circleName||'Mazino'} · ${filtered.emptyCount} premios sin stock central · ${filtered.lowCount} por agotarse (hasta ${limit}). Los cupones enviados a líderes y sublíderes se muestran por separado.`;
    list.replaceChildren();
    prefetchImages(groups.slice(0,40));
    for(const g of groups.slice(0,40)){
      const row=el('div','',{class:'restock-row','data-empty':String(g.distributable===0),'data-low':String(!g.retired&&g.alertLevel!=='normal')}),title=el('div'),replenish=btn('Reponer');
      title.append(el('strong',g.label),el('small',`${audienceNames[g.audience]} · ${g.category||'Sin categoría'} · ${g.batchName}`),el('small',stockLabel(g)));
      if(data.stockScope==='circle')title.append(el('small',stockDetail(g)));
      const hide=btn(g.retired?'Reactivar':'Quitar de las alertas');hide.disabled=busy;hide.onclick=()=>setHidden(g.label,!g.retired);
      replenish.hidden=!!g.retired;replenish.disabled=busy;replenish.onclick=()=>{mode.value='existing';target.value=g.key;editor.open=true;updateMode();target.focus();};row.append(title,replenish);if(g.retired||(!g.available&&!g.delegated))row.append(hide);list.append(row);void image(row,g);
    }
    if(!groups.length)list.append(el('p',show.value==='low'?'No hay premios agotados ni por agotarse. Elige Todos los premios activos para ver las existencias.':'No hay premios con este filtro.'));
    if(groups.length>40)list.append(el('p',`Mostrando 40 de ${groups.length}. Usa el buscador para encontrar el premio.`));
    renderDestination();
  }
  async function setHidden(label,hidden){if(busy)return;invalidate();busy=true;try{await request('hide',{labels:[label],hidden});}catch(e){status.textContent=e.message;}finally{busy=false;loaded=false;await load();}}
  async function load(){
    if(busy)return;busy=true;refresh.disabled=true;status.textContent='Consultando existencias…';const ticket=revision;const circle=typeof adminCircleId==='string'?adminCircleId:'main';
    try{const result=await request('state',{includeRetired:true});if(circle!==(typeof adminCircleId==='string'?adminCircleId:'main'))return;if(dashboard.hidden||section.hidden||!section.open)return;if(data?.circleId!==result.circleId)show.value=result.stockScope==='circle'?'all':'low';data=result;loaded=true;const previous=target.value;target.replaceChildren(el('option','Elige premio y lote',{value:''}));for(const g of data.groups.filter(g=>!g.retired))target.append(el('option',`${g.label} · ${stockLabel(g)} · ${audienceNames[g.audience]} / ${g.category||'Sin categoría'} · ${g.batchName}`,{value:g.key}));if(data.groups.some(g=>g.key===previous))target.value=previous;suggestions.replaceChildren(...[...new Set(['Fondos','Game ID','Ropa','Mascotas','Accesorios',...data.groups.map(g=>g.category).filter(Boolean)])].sort().map(c=>el('option','',{value:c})));status.textContent='Existencias actualizadas.';render();}
    catch(e){status.textContent=e.message;}finally{busy=false;refresh.disabled=false;if(ticket!==revision)invalidate();render();}
  }
  form.oninput=()=>{invalidate();renderDestination();};mode.onchange=updateMode;target.onchange=()=>{invalidate();renderDestination();};
  for(const n of [search,show,threshold])n.oninput=()=>{if(n===threshold){const value=Number(threshold.value);if(!Number.isInteger(value)||value<0||value>1000)return;try{localStorage.setItem('mazino-low-stock-threshold',String(value));}catch{}}render();};
  form.onsubmit=async event=>{
    event.preventDefault();if(busy)return;invalidate();const ticket=revision;
    const body={mode:mode.value,targetKey:target.value,label:label.value,batchName:batchName.value,audience:audience.value,category:category.value,codes:codes.value,moveExisting:moveExisting.checked};busy=true;reviewButton.disabled=true;status.textContent='Revisando códigos y destino…';
    try{const result=await request('preview',body);if(ticket!==revision||dashboard.hidden||section.hidden)return;preview={body,result,ticket};review.replaceChildren(el('strong',result.label),el('p',`${audienceNames[result.audience]} → ${result.category||'Sin categoría'} · Lote: ${result.batchName}`),el('p',`${result.added} códigos nuevos · ${result.moved||0} disponibles a reubicar · ${result.registered} ya registrados omitidos · ${result.repeated} repetidos en la lista.`),el('p',data.stockScope==='circle'?`Disponibles para repartir: ${(selected()?.leaderAvailable||0)+result.availableBefore} → ${(selected()?.leaderAvailable||0)+result.availableAfter}.`:`Disponibles centrales: ${result.availableBefore} → ${result.availableAfter}.`),el('p','Solo se reubican disponibles de este círculo si marcas esa opción. Se omiten otros círculos, entregados, archivados y canjeados. El destino conserva su imagen y categoría.'),edit,confirm);review.hidden=false;confirm.disabled=!(result.added||result.moved);status.textContent='Revisa el destino y confirma para agregar los códigos.';}catch(e){status.textContent=e.message;}finally{busy=false;reviewButton.disabled=false;}
  };
  edit.onclick=()=>invalidate();
  confirm.onclick=async()=>{
    if(busy||!preview||preview.ticket!==revision)return;const saved=preview;let completion='';busy=true;confirm.disabled=true;edit.disabled=true;reviewButton.disabled=true;status.textContent='Guardando reposición…';
    try{const result=await request('confirm',{...saved.body,fingerprint:saved.result.fingerprint,confirmed:true});codes.value='';invalidate();loaded=false;completion=`${result.added} cupones nuevos y ${result.moved||0} reubicados en ${result.label}.`;status.textContent=completion;if(typeof refreshAdminPrizes==='function')await refreshAdminPrizes();}catch(e){invalidate();status.textContent=e.message;}finally{busy=false;edit.disabled=false;reviewButton.disabled=false;await load();if(completion)status.textContent=completion;}
  };
  refresh.onclick=()=>{invalidate();void load();};
  function visibility(){if(dashboard.hidden||section.hidden||!section.open){invalidate();loaded=false;data=null;images=new Map();return;}if(!loaded&&!busy)void load();}
  section.addEventListener('toggle',visibility);new MutationObserver(visibility).observe(dashboard,{attributes:true,attributeFilter:['hidden']});new MutationObserver(visibility).observe(section,{attributes:true,attributeFilter:['hidden']});
  updateMode();visibility();
})();
