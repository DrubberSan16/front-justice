// Requiere Playwright con Chromium (instalado o usando PLAYWRIGHT_DIR).
// node scripts/test-purchase-order-browser.cjs [--smoke] [--session] [--offline] [--preview]
// Todo es local y sintético. Se bloquea el tráfico externo y se interceptan las rutas de API.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const front = path.resolve(process.env.FRONT_DIR || path.join(__dirname, '..'));
const { chromium } = require(process.env.PLAYWRIGHT_DIR || 'playwright');
const smoke = process.argv.includes('--smoke');
const offline = process.argv.includes('--offline');
const session = process.argv.includes('--session');
const oc = '/kpi_inventory/ordenes-compra';
const draftRoute = oc + '/borradores';
const branch = {id: randomUUID(), codigo: 'PRUEBA', nombre: 'Sucursal sintética'};
const auth = {
  accessToken: 'local-testing-only', expiresAt: Date.now()+3600000, tokenType: 'Bearer',
  user: {id: randomUUID(), nameUser: 'operador.prueba', nameSurname: 'Operador de prueba', role: {nombre:'ADMINISTRADOR'}, effectiveSucursales:[branch,{id:randomUUID(),codigo:'OTRA',nombre:'Otra sucursal'}]}
};
const menu = [{id: randomUUID(), nombre:'Órdenes de compra', urlComponent:'ordenes-compra', status: 'ACTIVE', menuPosition:'1', permissions:{isReaded:true,isCreated:true,isEdited:true},children:[]}];
const supplier = {id: randomUUID(), razon_social:'Proveedor sintético', identificacion:'0000000000000'};
const warehouse = {id:randomUUID(), codigo:'B1', nombre:'Bodega sintética', es_default_compra:true};
const catalog = Array.from({length:2601},(_,i)=>({id:randomUUID(), codigo:`MAT${10000+i}`, nombre:`Material ${i+1}`, es_servicio:false, costo_promedio:1.5 + i}));
const details = catalog.slice(0,95).map((product,idx)=>({
  local_id: randomUUID(), producto_id: product.id, cantidad:String(idx+1), costo_unitario:String(product.costo_promedio),
  descuento: '0', porcentaje_descuento: '1.25', iva_porcentaje: '15', observacion:`Ítem ${idx+1}`
}));
const source = {
  id:randomUUID(), revision:1, updatedAt:new Date().toISOString(),
  data:{ editingId:null, originalUpdatedAt:null, form:{
    codigo:'JCTI-OC000001', fecha_emision:'2026-12-23', fecha_requerida:'2026-12-28', proveedor_id:supplier.id,
    bodega_destino_id:warehouse.id, vendedor:'Sede de prueba', condicion_pago:'CONTADO', referencia:'IB-00000001',
    observacion:'Prueba con 95 filas', moneda:'USD', tipo_cambio:'1', detalles:details
  }}
};
const store = new Map([[source.id,source]]);
const errors = [], submitted = [], writes = [], rejected = [];
let failure = null;
const lastNote = 'Último material 95 con revisión';
const expectLast = form => form.detalles[94].observacion === lastNote;
async function until(test, note, max = 12000) {
  const stop = Date.now()+max;
  while (!(await test())) {
    if (Date.now()>stop) throw new Error('No se cumplió: '+note);
    await delay(100);
  }
}
async function run() {
  process.chdir(front);
  process.env.VITE_API_BASE_URL = '/';
  const {createServer,preview} = await import(pathToFileURL(path.join(front, 'node_modules/vite/dist/node/index.js')).href);
  const built = process.argv.includes('--preview');
  const vite = built ? await preview({root:front,logLevel:'error',preview:{host:'127.0.0.1',port:5278,open:false}}) :
    await createServer({root: front, logLevel: 'error', server: {host:'127.0.0.1', port:5277, open:false,watch:null}});
  let browser, page;
  try {
    if (!built) await vite.listen();
    const origin = new URL(vite.resolvedUrls.local[0]).origin;
    const url = origin + '/app/ordenes-compra';
    browser = await chromium.launch({headless:true});
    const context = await browser.newContext({viewport:{width:1610,height:970},locale:'es-EC',serviceWorkers:'block'});
    await context.routeWebSocket('**/*', ws=>{if (ws.url().startsWith(origin.replace('http://','ws://')+'/')&&ws.url().includes('token=')) ws.connectToServer(); else ws.close()});
    await context.route('**/*', async route=>{
      const req=route.request(), u=new URL(req.url()), endpoint = u.pathname, method=req.method();
      if (u.origin!==origin) return route.abort('blockedbyclient');
      if (endpoint==='/__qa_boot__') return route.fulfill({contentType:'text/html',body:'<!doctype html><title>QA</title>'});
      if (!endpoint.startsWith('/kpi_')) return route.continue();
      const send = (json,status=200)=>route.fulfill({status,json});
      if (endpoint.startsWith('/kpi_security/menu-users/tree/')) return send(menu);
      if (endpoint==='/kpi_inventory/terceros') return send([supplier]);
      if (endpoint==='/kpi_inventory/bodegas') return send([warehouse]);
      if (endpoint==='/kpi_inventory/productos') {
        const limit = Number(u.searchParams.get('limit')||1000), page = Number(u.searchParams.get('page')||1);
        return send({data:catalog.slice((page-1)*limit,page*limit),pagination:{total:catalog.length,page,limit,totalPages:Math.ceil(catalog.length/limit)}});
      }
      if (endpoint===draftRoute && method==='GET') {
        if (req.headers()['x-sucursal-id']!==branch.id) errors.push('GET sin alcance de sucursal');
        return send([...store.values()]);
      }
      if (endpoint.startsWith(draftRoute+'/')) {
        const id = endpoint.split('/').pop(), record=store.get(id);
        if (req.headers()['x-sucursal-id']!==branch.id || req.headers().authorization!=='Bearer '+auth.accessToken) errors.push('Sesión o sucursal incorrecta al persistir');
        if (method==='PUT') {
          const body=req.postDataJSON();
          if (failure) {
            rejected.push(failure);
            if (failure==='offline') return route.abort('internetdisconnected');
            return send({message:'Sesión vencida'},401);
          }
          if (body.revision!==(record?.revision||0)) return send({message:'Conflicto'},409);
          const next = {id,revision:body.revision+1,updatedAt:new Date().toISOString(),data:body.data};
          writes.push(next);
          store.set(id,next);
          return send(next);
        }
        if (method==='DELETE') {
          if (record?.revision!==Number(u.searchParams.get('revision'))) return send({},409);
          store.delete(id);
          return send({id});
        }
      }
      if (endpoint===oc && method==='GET') return send([]);
      if (endpoint===oc && method==='POST') {
        const body = req.postDataJSON();
        submitted.push(body);
        if (body.borrador) {
          const {id, revision}=body.borrador;
          if (store.get(id)?.revision!==revision) return send({message:'Conflicto en emisión'},409);
          store.delete(id);
        }
        return send({id:randomUUID(),codigo:'JCTI-OC000001'},201);
      }
      if (endpoint.startsWith('/kpi_inventory/')) errors.push(method+' '+endpoint+' inesperado');
      return send([]);
    });
    page = await context.newPage();
    page.on('dialog',d=>d.type()==='beforeunload'?d.accept():d.dismiss());
    page.on('framenavigated',f=>{if(f===page.mainFrame()) console.log('Navegación',f.url())});
    page.on('pageerror',err=>{errors.push(err.message); console.error('ERROR WEB',err.message)});
    page.on('console',msg=>{if (msg.type()==='error' && !msg.text().includes('Failed to load resource')) console.error(msg.text().slice(0,250))});
    page.setDefaultTimeout(60000);
    page.setDefaultNavigationTimeout(140000);
    // Se siembra la sesión solo al entrar, nunca en cada recarga.
    await page.goto(origin+'/__qa_boot__');
    const login = async()=>page.evaluate(v=>localStorage.setItem('kpi_auth_v1',JSON.stringify(v)),auth);
    await login();
    await page.evaluate(({id,selected}) => localStorage.setItem('kpi_branch_scope_v1:' + id,selected),{id:auth.user.id,selected:branch.id});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const button = name=>page.getByRole('button',{name:new RegExp('^'+name+'$', 'i')});
    const rows = page.locator('.order-details-table tbody tr');
    const observation = rows.last().locator('input').last();
    const quantity = rows.first().locator('input[type="number"]').first();
    async function openDraft() {
      await button('Nueva orden').waitFor();
      if (!await button('Continuar').first().isVisible()) {
        const toggle=page.getByRole('button',{name:/Borradores/i}).first();
        if (await toggle.isVisible() && !await button('Continuar').first().isVisible()) await toggle.click();
      }
      await button('Continuar').first().click();
      await rows.nth(94).waitFor();
      assert.equal(await rows.count(),95);
    }
    await button('Nueva orden').waitFor();
    console.log('Vista de OC abierta en Chromium con datos simulados.');
    if (smoke) {
      await button('Nueva orden').click();
      await rows.first().waitFor();
      assert.equal(await rows.count(),1);
      const product = rows.first().locator('input').first();
      await product.click();
      await product.fill('MAT10101');
      await page.getByText('MAT10101-Material 102',{exact:false}).first().click();
      await quantity.focus();
      await until(async()=>Number(await rows.first().locator('input[type="number"]').nth(1).inputValue())===catalog[101].costo_promedio,'costo unitario precargado');
      const label = await product.inputValue();
      assert.ok((label+' '+await rows.first().innerText()).includes('MAT10101-Material 102'),'título al salir del selector, recibido: '+label);
      await until(()=>writes.some(w=>w.data.form.detalles[0].producto_id===catalog[101].id),'nuevo material autoguardado');
      await button('Guardar borrador').click();
      await rows.first().waitFor({state:'hidden'});
      await button('Aceptar').click();
      assert.equal(store.size,2);
      const partial = [...store.values()].find(row=>row.id!==source.id);
      assert.ok(!partial.data.form.proveedor_id);
      assert.equal(partial.data.form.detalles[0].producto_id,catalog[101].id);
      assert.equal(submitted.length,0);
      const partialRow=page.locator('.draft-row').filter({hasText:'Sin proveedor'});
      await partialRow.getByRole('button',{name:'Descartar'}).click();
      await button('Descartar borrador').click();
      await until(()=>store.size===1,'descarte de formulario incompleto');
      assert.ok(store.has(source.id));
      assert.deepEqual(errors,[]);
      console.log('OK selección, costo, autoguardado, guardado parcial y descarte sin emitir.');
      return;
    }
    await openDraft();
    assert.equal(await observation.inputValue(),details[94].observacion);
    assert.equal(await quantity.inputValue(),'1');
    await quantity.fill('7.25');
    await until(()=>writes.some(w=>w.data.form.detalles[0].cantidad==='7.25'),'autoguardado en API');
    console.log('OK autoguardado con 95 filas');
    if (offline || session) failure=session?'session':'offline';
    await observation.fill(lastNote);
    if (failure) {
      await until(()=>rejected.length>0,'simulación de fallo de guardado');
      console.log('Rechazo simulado',failure);
      if (session) {
        await page.waitForURL(/\/login/);
        await login();
      }
      failure=null;
    } else await until(()=>writes.some(w=>expectLast(w.data.form)),'persistencia del último campo');
    if (session) await page.goto(url,{waitUntil:'domcontentloaded'});
    else await page.reload({waitUntil:'domcontentloaded'});
    await openDraft();
    assert.equal(await observation.inputValue(),lastNote);
    assert.equal(await quantity.inputValue(),'7.25');
    console.log('OK restauración tras '+(session?'sesión vencida':offline?'fallo de red y recarga':'recarga'));
    await button('Guardar orden').click();
    await until(()=>submitted.length===1&&store.size===0,'una sola emisión con consumo del borrador');
    await rows.first().waitFor({state:'hidden'});
    const sent = submitted[0];
    assert.equal(sent.proveedor_id,supplier.id);
    assert.equal(sent.bodega_destino_id,warehouse.id);
    assert.equal(sent.observacion,source.data.form.observacion);
    assert.equal(sent.detalles.length,95);
    for (const [i,detail] of details.entries()) {
      const actual=sent.detalles[i];
      assert.equal(actual.producto_id,detail.producto_id);
      assert.equal(actual.cantidad,i===0?7.25:Number(detail.cantidad));
      for (const field of ['costo_unitario','iva_porcentaje','descuento','porcentaje_descuento']) assert.equal(actual[field],Number(detail[field]));
      assert.equal(actual.observacion,i===94?lastNote:detail.observacion);
    }
    await page.reload({waitUntil:'domcontentloaded'});
    await button('Nueva orden').waitFor();
    await delay(800);
    assert.equal(await button('Continuar').count(),0);
    assert.deepEqual(errors,[]);
    assert.equal(submitted.length,1);
    assert.equal(store.size,0);
    console.log('OK emisión única, campos de los 95 ítems preservados, sin borrador residual.',{escrituras:writes.length,rechazos:rejected.length});
  } catch (err) {
    if (page && !page.isClosed()) console.log('Estado al fallar:',page.url(),(await page.locator('body').innerText({timeout:2000}).catch(()=>'' )).slice(0,1200),{escrituras:writes.length,emitidas:submitted.length,borradores:store.size,errors});
    throw err;
  } finally {
    await browser?.close();
    if (typeof vite.close==='function') await vite.close();
    else vite.httpServer.close();
  }
}
run().catch(err=>{console.error(err);process.exitCode=1});
