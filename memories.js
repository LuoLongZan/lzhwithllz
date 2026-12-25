(() => {
  const $ = id => document.getElementById(id);
  const dialog = $('window');
  const panels = [...document.querySelectorAll('#content section')];
  // Both hosts read and write the same GitHub data through this function.
  const onPages = location.hostname === 'luolongzan.github.io';
  const endpoints = onPages
    ? ['https://llzwithlzh.cn/api/memories','https://llzwithlzh-xlpzwjkm.edgeone.dev/api/memories']
    : [new URL('/api/memories', location.href).href];
  let api = endpoints[0];
  const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  const date = ms => new Date(ms).toLocaleDateString('zh-CN', {year:'numeric',month:'2-digit',day:'2-digit'});
  let data = {photos:[],letters:[]};
  let photo, note, editing, onReturn, statusTimer, revision = 0, busy = false;
  let loaded = false, refreshing = false, offline = false, current = '';
  let draft = '', draftAuthor = 'LZH';

  function status(message = '', persist = false) {
    clearTimeout(statusTimer);
    $('status').textContent = message;
    if (!persist) statusTimer = setTimeout(() => $('status').textContent = '', 4400);
  }
  function notice(message) {
    $('notice').textContent = message;
    setTimeout(() => $('notice').textContent = '', 4500);
  }
  class SyncError extends Error {}
  async function request(change) {
    const options = {cache:'no-store', signal:AbortSignal.timeout(change ? 50000 : 20000)};
    if (change) Object.assign(options, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(change)
    });
    try {
      let response;
      // Only discover endpoints with GET. Never replay a POST after an uncertain result.
      if (!change && endpoints.length > 1) {
        for (const url of [api,...endpoints.filter(endpoint => endpoint !== api)]) {
          try {
            response = await fetch(url,options);
            if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
              api = url;
              break;
            }
          } catch { /* Try the other public address. */ }
        }
        if (!response?.ok) throw new Error();
      } else response = await fetch(api,options);
      if (response.status === 409) throw new SyncError('内容已被其他设备修改或删除，请返回列表查看最新版本。');
      if (response.status === 413) throw new SyncError('图片太大，请换一张较小的照片。');
      if (response.status === 507) throw new SyncError('公开空间已满，请先整理相册或信箱。');
      if (response.status === 429) throw new SyncError('保存太频繁，请稍后再试。');
      if (response.status === 400) throw new SyncError('内容格式不正确，请检查后重试。');
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (!Array.isArray(result.photos) || !Array.isArray(result.letters)) throw new Error();
      return result;
    } catch (error) {
      if (error instanceof SyncError) throw error;
      if (change) throw new SyncError('暂时无法确认保存结果，请返回列表刷新后再试。');
      throw new SyncError('暂时无法读取，请检查网络。');
    }
  }
  function guarded(action) {
    return async event => {
      if (event?.type === 'submit') event.preventDefault();
      if (busy) return;
      try { await action(event); }
      catch (error) {
        status(error instanceof SyncError ? error.message : '操作失败，请稍后重试。',true);
      } finally {
        busy = false;
        dialog.removeAttribute('aria-busy');
      }
    };
  }
  const click = (id,fn) => $(id).addEventListener('click',guarded(fn));
  function lock(message) {
    ++revision;
    busy = true;
    dialog.setAttribute('aria-busy','true');
    status(message,true);
  }
  async function save(change, message = '正在保存到 GitHub…') {
    lock(message);
    data = await request(change);
    loaded = true;
    offline = false;
  }
  function show(id,title,back) {
    ++revision;
    current = id;
    status();
    for (const section of panels) section.hidden = section.id !== id;
    $('heading').textContent = title;
    $('back').hidden = !back;
    onReturn = back;
    if (!dialog.open) dialog.showModal();
    $('content').scrollTop = 0;
    if (id === 'writer') $('text').focus();
    else $('close').focus({preventScroll:true});
  }
  function close() { if (!busy) dialog.close(); }
  $('close').onclick = close;
  $('back').onclick = guarded(() => onReturn?.());
  dialog.addEventListener('click',e => { if (e.target === dialog) close(); });
  dialog.addEventListener('cancel',e => { if (busy) e.preventDefault(); });
  dialog.addEventListener('close',() => {
    ++revision;
    current = '';
    $('grid').replaceChildren();
    $('full').removeAttribute('src');
    $('notes').replaceChildren();
    $('copyManually').value = '';
    photo = note = editing = null;
  });
  function confirmDelete(question,back,remove) {
    $('question').textContent = question;
    show('confirm','确认删除',back);
    $('cancel').onclick = guarded(back);
    $('remove').onclick = guarded(remove);
    $('cancel').focus();
  }
  function button(parent,className) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = className;
    parent.append(b);
    return b;
  }

  // Refresh open lists without taking focus away from a draft or overwriting an edit.
  async function refresh() {
    if (busy || !dialog.open || !['album','mail'].includes(current) || document.hidden) return;
    const token = revision;
    if (refreshing === token) return;
    refreshing = token;
    const valid = () => token === revision && !busy && dialog.open;
    try {
      let next, fallback = false;
      try { next = await request(); }
      catch (error) {
        if (!valid() || loaded) throw error;
        const snapshot = await fetch('memories/index.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});
        if (!snapshot.ok) throw error;
        next = await snapshot.json();
        if (!Array.isArray(next.photos) || !Array.isArray(next.letters)) throw error;
        fallback = true;
      }
      if (!valid()) return;
      const changed = !loaded || offline !== fallback || JSON.stringify(next) !== JSON.stringify(data);
      if (!loaded || offline) status();
      data = next;
      loaded = true;
      offline = fallback;
      if (changed) drawList();
      if (offline) status('同步服务暂时无法连接，正在显示上次发布的内容。',true);
    } catch {
      if (!valid()) return;
      offline = true;
      status(loaded ? '同步暂时中断，稍后会自动重试。' : '暂时无法读取，稍后会自动重试。',true);
    } finally {
      if (refreshing === token) refreshing = false;
    }
  }
  function list(id, reload = true) {
    show(id,id === 'album' ? '我们的相册' : '留言信箱');
    drawList();
    if (!loaded) status('正在同步…',true);
    else if (offline) status('同步暂时中断，稍后会自动重试。',true);
    if (reload) refresh();
  }
  function drawList() {
    if (current === 'album') drawAlbum();
    else drawMail();
  }
  setInterval(refresh,15000);
  window.addEventListener('online',refresh);
  document.addEventListener('visibilitychange',refresh);
  const openAlbum = () => list('album');
  const inbox = () => list('mail');
  click('photos',openAlbum);
  click('letters',inbox);
  function photoURL(item) {
    if (offline) return 'memories/photos/'+item.id+'.jpg';
    const url = new URL(api);
    url.searchParams.set('photo',item.id);
    return url.href;
  }
  function drawAlbum() {
    $('emptyAlbum').hidden = !loaded || data.photos.length > 0;
    $('grid').replaceChildren();
    for (const [index,item] of data.photos.entries()) {
      const card = button($('grid'),'photo');
      const image = new Image();
      image.loading = 'lazy';
      image.alt = '照片 '+(index+1);
      image.src = photoURL(item);
      const caption = document.createElement('span');
      caption.textContent = item.caption || date(item.date);
      card.append(image,caption);
      card.onclick = () => view(item);
    }
  }
  function view(item) {
    photo = item;
    $('prev').hidden = $('next').hidden = data.photos.length < 2;
    $('full').src = photoURL(item);
    $('caption').value = photo.caption || '';
    show('viewer','照片  '+(data.photos.indexOf(item)+1)+' / '+data.photos.length,openAlbum);
  }
  function move(n) {
    const album = data.photos;
    if (!busy && album.length > 1) view(album[(album.indexOf(photo)+n+album.length)%album.length]);
  }
  $('prev').onclick = () => move(-1);
  $('next').onclick = () => move(1);
  dialog.addEventListener('keydown',e => {
    if (current === 'viewer' && e.target !== $('caption')) {
      if (e.key === 'ArrowLeft') move(-1);
      if (e.key === 'ArrowRight') move(1);
    }
  });
  $('captionForm').onsubmit = guarded(async () => {
    await save({action:'editPhoto',id:photo.id,version:photo.version,caption:$('caption').value.trim()});
    list('album',false);
    status('说明已同步');
  });
  click('savePhoto',async () => {
    lock('正在下载…');
    const response = await fetch(photoURL(photo));
    if (!response.ok) throw new Error();
    const link = document.createElement('a');
    link.download = 'LZH-LLZ-'+photo.date+'.jpg';
    link.href = URL.createObjectURL(await response.blob());
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),60000);
    status();
  });
  click('deletePhoto',() => confirmDelete('要从公开相册删除这张照片吗？',() => view(photo),async () => {
    await save({action:'deletePhoto',id:photo.id,version:photo.version});
    list('album',false);
    status('已删除照片');
  }));

  async function makeImage(file) {
    if (!file.type.startsWith('image/') || file.type.includes('svg')) throw new Error();
    const image = new Image();
    image.src = URL.createObjectURL(file);
    try {
      await image.decode();
      let ratio = Math.min(1,1920/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      for (let attempt = 0; attempt < 4; attempt++, ratio *= .8) {
        canvas.width = Math.max(1,Math.round(image.naturalWidth*ratio));
        canvas.height = Math.max(1,Math.round(image.naturalHeight*ratio));
        ctx.fillStyle = '#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        const jpeg = canvas.toDataURL('image/jpeg',.88);
        if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= 2400000) return jpeg.split(',')[1];
      }
      throw new Error();
    } finally { URL.revokeObjectURL(image.src); }
  }
  click('upload',() => $('files').click());
  $('files').onchange = guarded(async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    lock('正在整理照片…');
    let count = 0;
    for (const [index,file] of files.entries()) {
      let jpeg;
      try { jpeg = await makeImage(file); } catch { continue; }
      try {
        await save({action:'addPhoto',id:crypto.randomUUID(),jpeg},'正在公开照片 '+(index+1)+' / '+files.length);
      } catch (error) {
        throw new SyncError('已同步 '+count+' 张。'+error.message);
      }
      ++count;
      drawAlbum();
    }
    status('已同步 '+count+' 张照片'+(count < files.length ? '，部分文件无法读取，请尝试 JPG 或 PNG。' : ''));
  });

  function drawMail() {
    $('emptyMail').hidden = !loaded || data.letters.length > 0;
    $('notes').replaceChildren();
    for (const item of data.letters) {
      const line = button($('notes'),'note');
      const meta = document.createElement('span'), preview = document.createElement('strong');
      meta.textContent = item.author+'  ·  '+date(item.date);
      preview.textContent = item.text;
      line.append(meta,preview);
      line.onclick = () => read(item);
    }
  }
  function write(item) {
    editing = item;
    $('text').value = item ? item.text : draft;
    $('letterForm').elements.author.value = item ? item.author : draftAuthor;
    $('count').textContent = $('text').value.length+' / 300';
    $('send').textContent = item ? '保存修改' : '公开寄出';
    show('writer',item ? '编辑信件' : '写一封信',item ? () => read(item) : inbox);
  }
  click('compose',() => write(null));
  click('editNote',() => write(note));
  $('letterForm').oninput = () => {
    $('count').textContent = $('text').value.length+' / 300';
    if (!editing) {
      draft = $('text').value;
      draftAuthor = $('letterForm').elements.author.value;
    }
  };
  $('letterForm').onsubmit = guarded(async () => {
    const text = $('text').value.trim();
    if (!text) return status('先写一点想说的话吧');
    const author = $('letterForm').elements.author.value;
    const change = editing ? {action:'editLetter',id:editing.id,version:editing.version} :
      {action:'addLetter',id:crypto.randomUUID()};
    await save({...change,text,author});
    if (!editing) draft = '';
    read(data.letters.find(item => item.id === change.id));
    status(editing ? '修改已同步' : '信件已公开寄出');
  });
  function read(item,legacy = false) {
    note = item;
    $('to').textContent = '致 '+(item.author === 'LZH' ? 'LLZ' : 'LZH');
    $('body').textContent = item.text;
    $('from').textContent = item.author+'  ·  '+date(item.date);
    $('deleteNote').hidden = $('editNote').hidden = $('copy').hidden = $('privacy').hidden = legacy;
    $('copyManually').hidden = true;
    show('read',legacy ? '一封圣诞来信' : '圣诞信笺',inbox);
  }
  click('deleteNote',() => confirmDelete('要从公开信箱删除这封信吗？',() => read(note),async () => {
    await save({action:'deleteLetter',id:note.id,version:note.version});
    list('mail',false);
    status('已删除信件');
  }));
  click('copy',async () => {
    const link = location.href.split('#')[0]+'#letter='+note.id;
    try {
      await navigator.clipboard.writeText(link);
      status('链接已复制，可以发给对方了');
    } catch {
      $('copyManually').value = link;
      $('copyManually').hidden = false;
      $('copyManually').select();
      status('长按选中的链接即可复制');
    }
  });
  async function receive() {
    if (!location.hash.startsWith('#letter=')) return;
    if (dialog.open) return dialog.addEventListener('close',receive,{once:true});
    const hash = location.hash.slice(8);
    history.replaceState(null,'',location.pathname+location.search);
    if (idPattern.test(hash)) {
      const token = revision;
      try {
        const next = await request();
        if (revision !== token) return;
        data = next;
        loaded = true;
        offline = false;
        const item = data.letters.find(n => n.id === hash);
        if (item) read(item);
        else notice('这封信已被删除或不存在。');
      } catch { notice('暂时无法读取这封信，请稍后重试。'); }
      return;
    }
    // Existing self-contained links remain readable, but never publish their contents.
    try {
      if (hash.length > 4000) throw new Error();
      const bytes = Uint8Array.from(atob(hash),c => c.charCodeAt(0));
      const item = JSON.parse(new TextDecoder().decode(bytes));
      if (!['LZH','LLZ'].includes(item.author) || !Number.isSafeInteger(item.date) ||
          typeof item.text !== 'string' || !item.text.trim() || item.text.length > 300) throw new Error();
      read(item,true);
    } catch { notice('来信链接不完整，请让对方再发一次。'); }
  }
  if ($('scene').classList.contains('arrived')) receive();
  else $('scene').addEventListener('arrival',receive,{once:true});
  window.addEventListener('hashchange',receive);
})();
