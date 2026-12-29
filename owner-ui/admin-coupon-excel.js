(() => {
  const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const cellText = value => typeof value === "string" ? value.trim() : "";

  async function readCouponImages(buffer, candidates, groups) {
    const view=new DataView(buffer),decoder=new TextDecoder(),files=new Map(),cache=new Map();let end=-1,decoded=0;
    for(let i=view.byteLength-22;i>=Math.max(0,view.byteLength-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break;}
    if(end<0)throw new Error('El Excel no es válido.');
    let position=view.getUint32(end+16,true);
    for(let i=0;i<view.getUint16(end+10,true);i++){
      const nameLength=view.getUint16(position+28,true),extra=view.getUint16(position+30,true),comment=view.getUint16(position+32,true);
      const name=decoder.decode(new Uint8Array(buffer,position+46,nameLength));
      files.set(name,{method:view.getUint16(position+10,true),size:view.getUint32(position+24,true),compressed:view.getUint32(position+20,true),offset:view.getUint32(position+42,true)});
      position+=46+nameLength+extra+comment;
    }
    async function read(name){
      if(cache.has(name))return cache.get(name);
      const entry=files.get(name);if(!entry)return null;
      const offset=entry.offset;
      if(view.getUint32(offset,true)!==0x04034b50)throw new Error('La imagen del Excel está dañada.');
      const start=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true);
      const bytes=new Uint8Array(buffer,start,entry.compressed),parts=[];let size=0;
      if(entry.method===0){parts.push(bytes);size=bytes.length;}
      else if(entry.method===8){
        const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        try{while(true){const {done,value}=await stream.read();if(done)break;size+=value.length;if(size>entry.size||decoded+size>20*1024*1024){await stream.cancel();throw new Error('El contenido del Excel es demasiado grande.');}parts.push(value);}}finally{stream.releaseLock();}
      }else throw new Error('El Excel usa una compresión no compatible. Guárdalo como .xlsx.');
      if(size!==entry.size||decoded+size>20*1024*1024)throw new Error('El contenido del Excel no es válido.');
      decoded+=size;const result=new Uint8Array(size);let at=0;for(const part of parts){result.set(part,at);at+=part.length;}cache.set(name,result);return result;
    }
    const text=async name=>{const bytes=await read(name);return bytes?decoder.decode(bytes):'';};
    const decode=s=>s.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi,entity=>({ '&amp;':'&','&quot;':'"','&apos;':"'",'&lt;':'<','&gt;':'>' })[entity]||String.fromCodePoint(parseInt(entity.slice(2,-1).replace(/^x/i,''),/^&#x/i.test(entity)?16:10)));
    const attributes=source=>Object.fromEntries([...source.matchAll(/([\w:.-]+)\s*=\s*(["'])(.*?)\2/g)].map(m=>[m[1],decode(m[3])]));
    const tags=(source,name)=>[...source.matchAll(new RegExp('<(?:[\\w.-]+:)?'+name+'\\b([^>]*)>','g'))].map(m=>attributes(m[1]));
    const relationshipFile=name=>name.replace(/([^/]+)$/,'_rels/$1.rels');
    function target(base,value){if(!value)return'';const parts=(value.startsWith('/')?value.slice(1):base.slice(0,base.lastIndexOf('/')+1)+value).split('/'),out=[];for(const part of parts){if(part==='..')out.pop();else if(part&&part!=='.')out.push(part);}return out.join('/');}
    async function relationships(name){return new Map(tags(await text(relationshipFile(name)),'Relationship').filter(r=>r.TargetMode!=='External').map(r=>[r.Id,target(name,r.Target)]));}
    const workbook='xl/workbook.xml',sheets=tags(await text(workbook),'sheet'),sheetTargets=await relationships(workbook);
    const relation=attrs=>attrs?.[Object.keys(attrs||{}).find(k=>/(^|:)id$/.test(k))];
    for(const candidate of candidates){
      if(candidate.audience<0||candidate.category<0)continue;
      const sheet=sheets.find(s=>s.name===candidate.sheet),sheetName=sheetTargets.get(relation(sheet));if(!sheetName)continue;
      const drawings=await relationships(sheetName),drawingTag=tags(await text(sheetName),'drawing')[0],drawingName=drawings.get(relation(drawingTag));if(!drawingName)continue;
      const media=await relationships(drawingName),drawing=await text(drawingName);
      for(const anchor of drawing.matchAll(/<(?:[\w.-]+:)?(?:oneCellAnchor|twoCellAnchor)\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?(?:oneCellAnchor|twoCellAnchor)>/g)){
        const from=/<(?:[\w.-]+:)?from\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?from>/.exec(anchor[1]);
        const row=from&&/<(?:[\w.-]+:)?row\b[^>]*>\s*(\d+)\s*<\//.exec(from[1]);if(!row)continue;
        const rawId=candidate.data[Number(row[1])]?.[candidate.id],id=Number.isSafeInteger(rawId)?String(rawId):cellText(rawId),group=groups.get(id);if(!group?.catalog)continue;
        const blip=tags(anchor[1],'blip')[0],embed=blip?.[Object.keys(blip||{}).find(k=>/(^|:)embed$/.test(k))],name=media.get(embed),extension=/\.(png|jpe?g|webp)$/i.exec(name||'')?.[1].toLowerCase();if(!extension)continue;
        if(group.catalog.imageData)throw new Error(`En «${candidate.sheet}», fila ${Number(row[1])+1}, «${group.name || id}» (ID ${id}) tiene más de una imagen superpuesta. Elimina la sobrante en Excel y deja una sola en esa fila.`);
        const bytes=await read(name);if(!bytes?.length||bytes.length>130000)throw new Error(`La imagen del premio ${id} es demasiado grande.`);
        let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
        group.catalog.imageData=`data:image/${extension==='jpg'?'jpeg':extension};base64,${btoa(binary)}`;
      }
    }
  }

  async function readCouponExcel(readWorkbook, buffer, checkArchive) {
    checkArchive(buffer);
    const sheets = await readWorkbook(buffer);
    const consolidated = sheets.filter(({ sheet }) => ["cupones (uno por fila)", "todos (lista)"].includes(normalize(sheet)));
    const candidates = (consolidated.length ? consolidated : sheets).map(({ sheet, data }) => {
      const headers = (data[0] || []).map(normalize);
      return { sheet, data, code: headers.findIndex(h => ['codigo','codigos'].includes(h)), id: headers.indexOf("id"), name: headers.indexOf("nombre"), audience: headers.findIndex(h => ['genero','sexo'].includes(h)), category: headers.indexOf('categoria') };
    }).filter(columns => columns.code >= 0 && columns.id >= 0);
    if (!candidates.length) throw new Error("El Excel debe tener una hoja con las columnas Código e ID en la primera fila.");
    const groups = new Map(), seen = new Map();
    let total = 0;
    for (const { sheet, data, code: codeCol, id: idCol, name: nameCol, audience: audienceCol, category: categoryCol } of candidates) {
      for (let index = 1; index < data.length; index++) {
        const row = data[index], number = index + 1;
        const rawCode = row[codeCol], rawId = row[idCol];
        if (rawCode == null || rawCode === "" || (typeof rawCode === 'string' && !rawCode.trim())) continue;
        const codes = cellText(rawCode).split(/[\s,;\\]+/).filter(Boolean);
        const itemId = Number.isSafeInteger(rawId) ? String(rawId) : cellText(rawId);
        if (!/^\d{1,16}$/.test(itemId) || !codes.length || codes.some(code => code.length < 3 || code.length > 256 || /[\x00-\x1f]/.test(code))) {
          throw new Error(`En «${sheet}», fila ${number}, revisa el ID y guarda el código como texto.`);
        }
        total += codes.length;
        if (total > 20000) throw new Error("El Excel supera 20.000 entradas contando repetidos. Elimina las repeticiones y vuelve a revisarlo.");
        if (!groups.has(itemId)) groups.set(itemId, { itemId, name: "", codes: [], repeated: 0 });
        if (groups.size > 100) throw new Error("El Excel admite hasta 100 IDs de premio.");
        const group = groups.get(itemId);
        if (nameCol >= 0 && !group.name) group.name = cellText(row[nameCol]).slice(0, 100);
        if (audienceCol >= 0 && categoryCol >= 0) {
          const audience = ({ hombre:'hombre',mujer:'mujer',unisex:'unisex',ambos:'unisex' })[normalize(row[audienceCol])];
          const category = cellText(row[categoryCol]), name = cellText(row[nameCol]);
          if (!name || name.length > 80 || !audience || !category || category.length > 60) throw new Error(`En «${sheet}», fila ${number}, completa Nombre, Género y Categoría.`);
          const catalog = { label:name, audience, category };
          if (group.catalog && JSON.stringify(group.catalog) !== JSON.stringify(catalog)) throw new Error(`El ID ${itemId} tiene datos distintos en más de una fila.`);
          group.catalog = catalog;
        }
        for (const code of codes) {
          if (seen.has(code)) {
            if (seen.get(code) !== itemId) throw new Error(`En «${sheet}», fila ${number}, un código tiene dos IDs de premio. Corrige el Excel y vuelve a revisarlo.`);
            group.repeated++; continue;
          }
          seen.set(code, itemId);
          if (seen.size > 5000) throw new Error("El Excel admite hasta 5.000 códigos únicos de cupones por carga.");
          group.codes.push(code);
        }
      }
    }
    if (!groups.size) throw new Error("Todavía no hay códigos para cargar. Pégalos en las celdas amarillas de Códigos; puedes dejar los demás premios vacíos.");
    if ([...groups.values()].some(g => g.catalog)) await readCouponImages(buffer,candidates,groups);
    return [...groups.values()];
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { readCouponExcel };
    return;
  }

  const root = document.querySelector("[data-coupon-excel]");
  if (!root) return;
  const readerUrl = new URL("read-excel-file-9.3.12.min.js", document.currentScript.src);
  function loadReader() {
    if (window.readXlsxFile) return Promise.resolve(window.readXlsxFile);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = readerUrl;
      script.onload = () => typeof window.readXlsxFile === "function" ? resolve(window.readXlsxFile) : reject(new Error("No se pudo iniciar el lector de Excel."));
      script.onerror = () => { script.remove(); reject(new Error("No se pudo descargar el lector de Excel. Vuelve a intentarlo.")); };
      document.head.append(script);
    });
  }
  const find = suffix => root.querySelector(`[data-coupon-excel-${suffix}]`);
  const form = find("form"), file = form.elements.file, status = find("status");
  const review = find("review"), rows = find("rows"), recheck = find("recheck"), confirm = find("confirm"), mark = find("mark");
  let groups, result, revision = 0;
  const destinations = new Map();
  const selectedCodes = new Set();
  const central = adminCircleId === "main";
  const request = (action, body) => api(`/api/admin/rewards/restock-${action}`, { method: "POST", body: JSON.stringify(body) });
  const element = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  const classification = row => [({ hombre: "Hombre", mujer: "Mujer", unisex: "Unisex" })[row.audience] || "Sin grupo", row.category || "Sin categoría"].join(" · ");
  function omissions(row, repeated) {
    const external = row.externallyRedeemed || 0;
    const duplicates = row.registered - external + repeated;
    return `${duplicates} duplicados${external ? ` · ${external} canjeados fuera de la web` : ""}`;
  }

  function clear() {
    revision++;
    groups = result = undefined;
    destinations.clear();
    selectedCodes.clear();
    rows.replaceChildren();
    review.hidden = recheck.hidden = confirm.hidden = mark.hidden = true;
    status.textContent = "";
  }

  function render(data) {
    rows.replaceChildren();
    selectedCodes.clear();
    const list = element("ul", "");
    list.className = "settings-grid";
    for (const group of groups) {
      const row = data.groups.find(item => item.itemId === group.itemId);
      const line = element("li", "");
      line.className = "admin-subsection wide";
      line.append(element("strong", `${group.name || row.label || "Premio"} · ID ${group.itemId}`));
      const destination = row.batchId ? `Lote: ${row.batchName} · ${classification(row)}` :
        row.pending ? "Elige un lote para todos los códigos nuevos de este ID." : "Todos los códigos ya están registrados";
      line.append(element("div", destination));
      if(row.isNew){
        line.append(element('div','Se creará este premio con la categoría del Excel.'));
        if(group.catalog?.imageData){const image=document.createElement('img');image.src=group.catalog.imageData;image.alt=group.name||row.label;image.width=64;image.height=64;image.style.objectFit='contain';image.loading='lazy';line.prepend(image);}
        else line.append(element('div','Sin imagen en el Excel. Puedes añadirla a su fila antes de confirmar.'));
      }
      else if(row.batchId&&group.catalog)line.append(element('div','Este ID ya tiene un lote: se conservan su nombre, imagen y categoría guardados.'));
      const quantity = row.pending ? `${row.pending} pendientes de destino` : `${row.added || 0} para agregar`;
      line.append(element("div", `${quantity} · ${omissions(row, group.repeated)}`));
      if (row.selectable?.length) {
        const detail = document.createElement("details");
        detail.append(element("summary", `Marcar como canjeados fuera de la web (${row.selectable.length} revisables)`));
        for (const index of row.selectable) {
          const code = group.codes[index];
          const label = element("label", "");
          label.className = "switch-row";
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          const value = element("code", code);
          value.style.overflowWrap = "anywhere";
          checkbox.addEventListener("change", () => {
            if (checkbox.checked && selectedCodes.size === 300) {
              checkbox.checked = false;
              status.textContent = "Puedes marcar hasta 300 códigos a la vez.";
              return;
            }
            if (checkbox.checked) selectedCodes.add(code);
            else selectedCodes.delete(code);
            updateSelection();
          });
          label.append(checkbox, value);
          detail.append(label);
        }
        line.append(detail);
      }
      if (row.pending) {
        const label = element("label", "Lote para todos los códigos nuevos de este ID");
        const select = document.createElement("select");
        select.append(new Option("Elige un lote existente", ""));
        for (const lot of data.choices) select.append(new Option(`${lot.label} · ${lot.batchName} · ${classification(lot)}`, lot.batchId));
        select.value = destinations.get(group.itemId) || "";
        select.addEventListener("change", () => {
          if (select.value) destinations.set(group.itemId, select.value);
          else destinations.delete(group.itemId);
          updateDestinations(data);
        });
        label.append(select);
        line.append(label);
      }
      list.append(line);
    }
    rows.append(list);
    review.hidden = false;
    recheck.hidden = !!data.fingerprint;
    recheck.textContent = "Revisar destinos";
    confirm.hidden = !data.fingerprint || !data.added;
    mark.hidden = !data.groups.some(row => row.selectable?.length);
    confirm.textContent = `Confirmar carga de ${data.added} cupones`;
    updateSelection();
    updateDestinations(data);
    const repeated = groups.reduce((sum, group) => sum + group.repeated, 0);
    status.textContent = `${data.added} listos para agregar. Se omiten ${omissions(data, repeated)}.`;
    if (!data.fingerprint) status.textContent += " Elige el lote de cada ID pendiente y vuelve a revisar. Para crear premios nuevos automáticamente, incluye Nombre, Género, Categoría e imagen en la plantilla.";
  }

  function updateSelection() {
    const count = selectedCodes.size;
    mark.disabled = !count;
    mark.textContent = count ? `Marcar ${count} como canjeados` : "Marcar seleccionados como canjeados";
    confirm.disabled = count > 0;
  }

  function updateDestinations(data) {
    const pending = data.groups.filter(row => row.pending);
    const picks = pending.map(row => destinations.get(row.itemId));
    recheck.disabled = picks.some(value => !value) || new Set(picks).size !== picks.length;
    for (const select of rows.querySelectorAll("select")) {
      for (const option of select.options) option.disabled = !!option.value && option.value !== select.value && picks.includes(option.value);
    }
  }

  const payload = () => ({ groups: groups.map(({ itemId, codes, catalog }) => ({ itemId, codes, batchId: destinations.get(itemId), ...(catalog?{catalog}:{}) })) });
  async function run(action, prepare) {
    const version = ++revision;
    const controls = [...form.elements, recheck, confirm, mark, ...rows.querySelectorAll("select, input")];
    controls.forEach(control => { control.disabled = true; });
    status.textContent = action === "preview" ? "Revisando el Excel y el historial…" :
      action === "mark-redeemed" ? "Registrando los canjes externos…" : "Cargando cupones…";
    let marked = 0;
    try {
      if (prepare) {
        const parsed = await prepare();
        if (version !== revision) return;
        groups = parsed;
      }
      const body = payload();
      if (action === "confirm") {
        Object.assign(body, { confirmed: true, fingerprint: result.fingerprint });
      } else {
        body.includeSelectable = true;
        if (action === "mark-redeemed") {
          const saved = await request(action, { codes: [...selectedCodes] });
          if (version !== revision) return;
          marked = saved.total;
        }
      }
      const data = await request(action === "confirm" ? action : "preview", body);
      if (version !== revision) return;
      if (action !== "confirm") {
        result = data;
        render(data);
        if (marked) status.textContent = `${marked} códigos marcados como canjeados. ${status.textContent}`;
      } else {
        const repeated = groups.reduce((sum, group) => sum + group.repeated, 0);
        clear();
        file.value = "";
        status.textContent = `${data.added} cupones cargados en Mazino. Se omitieron ${omissions(data, repeated)}.`;
        void refreshAdminPrizes();
        if (typeof refreshOwnerOverview === "function") void refreshOwnerOverview();
      }
    } catch (error) {
      if (version === revision) {
        status.textContent = marked ? `${marked} códigos marcados. Vuelve a revisar el Excel para actualizar la vista previa.` : error.message;
        if (!marked && /^Ruta no encontrada\.?$/i.test(error.message) && ["127.0.0.1", "localhost"].includes(window.location?.hostname)) {
          status.textContent = "Reinicia el servidor local con INICIAR-MAZINO.cmd o abre tu panel en mazino.lat. Luego vuelve a revisar el Excel.";
        }
        if (action !== "preview") {
          result = undefined;
          confirm.hidden = mark.hidden = true;
          rows.replaceChildren();
          recheck.textContent = "Volver a revisar Excel";
          recheck.hidden = false;
        }
      }
    } finally {
      controls.forEach(control => { control.disabled = !central; });
      if (result && version === revision) {
        updateDestinations(result);
        updateSelection();
      }
    }
  }

  function reviewFile() {
    if (!central || !file.files.length) return;
    const selected = file.files[0];
    clear();
    void run("preview", async () => {
      if (!/\.xlsx$/i.test(selected.name) || selected.size > 2 * 1024 * 1024) throw new Error("Elige un archivo .xlsx de hasta 2 MB.");
      return readCouponExcel(await loadReader(), await selected.arrayBuffer(), DonationsExcel.safeArchive);
    });
  }
  file.addEventListener("change", () => { if(file.files.length)reviewFile();else clear(); });
  form.addEventListener("submit", event => {event.preventDefault();reviewFile();});
  recheck.addEventListener("click", () => { if (groups) void run("preview"); });
  confirm.addEventListener("click", () => { if (!selectedCodes.size && result?.fingerprint && result.added) void run("confirm"); });
  mark.addEventListener("click", () => {
    if (result && selectedCodes.size && window.confirm(`¿Marcar ${selectedCodes.size} códigos como canjeados? Se omitirán en futuras cargas.`)) {
      void run("mark-redeemed");
    }
  });
  window.addEventListener("mazino-owner-session-cleared", () => { clear(); file.value = ""; });
  if (!central) {
    for (const control of form.elements) control.disabled = true;
    status.textContent = "Selecciona Mazino arriba para cargar el Excel en el inventario central.";
  }
})();
