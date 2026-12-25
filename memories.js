// All memories live in this origin's IndexedDB. No account, server, or upload endpoint.
(() => {
  const $ = id => document.getElementById(id);
  const dialog=$('window');
  const panels=[...document.querySelectorAll('#content section')];
  const letters='letters', photos='photos';
  const authors=['LZH','LLZ'];
  let dbPromise, album=[], photo, note, onReturn, statusTimer, busy=false, revision=0;

  function database(){
    if(!dbPromise) dbPromise=new Promise((resolve,reject)=>{
      const request=indexedDB.open('lzhwithllz-v1',1);
      request.onupgradeneeded=()=>{
        for(const store of [photos,letters]) request.result.createObjectStore(store,{keyPath:'id'});
      };
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>resolve(request.result);
    });
    return dbPromise;
  }
  async function transaction(name,writable,action){
    const db=await database();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(name,writable?'readwrite':'readonly');
      tx.onabort=()=>reject(tx.error);
      const request=action(tx.objectStore(name));
      tx.oncomplete=()=>resolve(request?.result);
    });
  }
  const all=async name=>(await transaction(name,false,s=>s.getAll())).sort((a,b)=>b.date-a.date);
  const put=(name,item)=>transaction(name,true,s=>s.put(item));
  const erase=(name,key)=>transaction(name,true,s=>s.delete(key));
  const date=ms=>new Date(ms).toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'});

  function status(message='',persist=false){
    clearTimeout(statusTimer);
    $('status').textContent=message;
    if(!persist) statusTimer=setTimeout(()=>$('status').textContent='',4400);
  }
  function guarded(action){
    return async (...args)=>{
      if(busy) return;
      try{await action(...args)}
      catch(error){
        status(error?.name==='QuotaExceededError'?'浏览器空间不足，请先备份相册并腾出空间。':'无法保存或读取，请检查浏览器是否允许本地存储。');
      }
      finally{busy=false;dialog.removeAttribute('aria-busy')}
    };
  }
  const click=(id,fn)=>$(id).addEventListener('click',guarded(fn));
  function show(id,title,back){
    ++revision;
    status();
    for(const section of panels) section.hidden=section.id!==id;
    $('heading').textContent=title;
    $('back').hidden=!back;
    onReturn=back;
    if(!dialog.open) dialog.showModal();
    $('content').scrollTop=0;
    if(id==='writer') $('text').focus();
    else $('close').focus({preventScroll:true});
  }
  function close(){if(!busy) dialog.close()}
  $('close').onclick=close;
  $('back').onclick=guarded(()=>onReturn?.());
  dialog.addEventListener('click',e=>{if(e.target===dialog) close()});
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  dialog.addEventListener('close',()=>{
    ++revision;
    album=[];
    $('grid').replaceChildren();
    $('full').removeAttribute('src');
    $('notes').replaceChildren();
    $('copyManually').value='';
    photo=null;
    note=null;
  });
  function confirmDelete(question,back,remove){
    $('question').textContent=question;
    show('confirm','确认删除',back);
    $('cancel').onclick=guarded(back);
    $('remove').onclick=guarded(remove);
    $('cancel').focus();
  }
  function download(blob,name){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=name;
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  function button(parent,className){
    const b=document.createElement('button');
    b.type='button';b.className=className;parent.append(b);
    return b;
  }
  function drawAlbum(){
    $('emptyAlbum').hidden=album.length>0;
    $('export').hidden=!album.length;
    $('grid').replaceChildren();
    for(const [index,item] of album.entries()){
      const card=button($('grid'),'photo');
      const image=new Image();
      image.loading='lazy';image.alt='照片 '+(index+1);image.src=item.src;
      const caption=document.createElement('span');
      caption.textContent=item.caption||date(item.date);
      card.append(image,caption);
      card.onclick=()=>view(item);
    }
  }
  async function openAlbum(){
    show('album','我们的相册');
    const current=revision;
    const items=await all(photos);
    if(current!==revision)return;
    album=items;
    drawAlbum();
  }
  click('photos',openAlbum);
  function view(item){
    photo=item;
    $('prev').hidden=$('next').hidden=album.length<2;
    $('full').src=photo.src;
    $('caption').value=photo.caption;
    show('viewer','照片  '+(album.indexOf(item)+1)+' / '+album.length,openAlbum);
  }
  function move(n){
    if(album.length>1) view(album[(album.indexOf(photo)+n+album.length)%album.length]);
  }
  $('prev').onclick=()=>move(-1);
  $('next').onclick=()=>move(1);
  dialog.addEventListener('keydown',e=>{
    if(!$('viewer').hidden && e.target!==$('caption')){
      if(e.key==='ArrowLeft') move(-1);
      if(e.key==='ArrowRight') move(1);
    }
  });
  $('captionForm').onsubmit=guarded(async e=>{
    e.preventDefault();
    const updated={...photo,caption:$('caption').value.trim()};
    await put(photos,updated);
    await openAlbum();status('说明已保存');
  });
  click('savePhoto',async()=>{
    const link=document.createElement('a');
    link.download='LZH-LLZ-'+photo.date+'.jpg';link.href=photo.src;link.click();
  });
  click('deletePhoto',()=>confirmDelete('要从这台设备上删除这张照片吗？',()=>view(photo),async()=>{
    await erase(photos,photo.id);await openAlbum();status('已删除照片');
  }));

  async function makeImage(source){
    const image=new Image();
    image.src=source;
    await image.decode();
    const ratio=Math.min(1,1920/Math.max(image.naturalWidth,image.naturalHeight));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const result=canvas.toDataURL('image/jpeg',.9);
    if(!result.startsWith('data:image/jpeg;base64,'))throw new Error('decode');
    return result;
  }
  click('upload',()=>$('files').click());
  $('files').onchange=guarded(async e=>{
    const files=[...e.target.files];
    e.target.value='';
    if(!files.length)return;
    busy=true;dialog.setAttribute('aria-busy','true');
    const items=[];
    for(const [i,file] of files.entries()){
      status('正在整理照片 '+(i+1)+' / '+files.length,true);
      if(!file.type.startsWith('image/')||file.type.includes('svg')) continue;
      const url=URL.createObjectURL(file);
      try{
        const src=await makeImage(url);
        items.push({id:crypto.randomUUID(),src,date:Date.now(),caption:''});
      }catch{ /* Skip undecodable photos, retaining the rest of the selection. */ }
      finally{URL.revokeObjectURL(url)}
    }
    await addPhotos(items);
    status('已保存 '+items.length+' 张照片'+(items.length<files.length?'，部分文件无法读取，请尝试 JPG 或 PNG。':''));
  });
  async function addPhotos(items){
    if(!items.length)return;
    await transaction(photos,true,store=>{for(const item of items)store.add(item)});
    album=items.reverse().concat(album);drawAlbum();
    $('content').scrollTop=0;
  }
  click('export',()=>{
    const file=new Blob([JSON.stringify({format:'lzhwithllz/1',album})],{type:'application/json'});
    download(file,'LZH-LLZ-相册-'+new Date().toISOString().slice(0,10)+'.json');
    status('已打包 '+album.length+' 张照片和说明。文件内含原图内容，请只发给对方。');
  });
  click('import',()=>$('bundle').click());
  const validDate=value=>Number.isSafeInteger(value)&&value>0&&value<8640000000000000;
  const validId=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/.test(value);
  $('bundle').onchange=guarded(async e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(!file)return;
    busy=true;dialog.setAttribute('aria-busy','true');
    const items=[];
    try{
      const pack=JSON.parse(await file.text());
      if(pack.format!=='lzhwithllz/1'||!Array.isArray(pack.album))throw new Error();
      const known=new Set(album.map(p=>p.id));
      for(const [index,item] of pack.album.entries()){
        status('正在读取相册 '+(index+1)+' / '+pack.album.length,true);
        const {id,date,caption,src}=item;
        if(!validId(id)||!validDate(date)||typeof caption!=='string'||caption.length>60||
          typeof src!=='string'||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(src)) throw new Error();
        if(known.has(id))continue;
        const check=new Image();check.src=src;await check.decode();
        if(Math.max(check.width,check.height)>1920)throw new Error();
        known.add(id);items.unshift({id,date,caption,src});
      }
    }catch{return status('无法读取这个文件，请选择在本页打包的相册。')}
    await addPhotos(items);
    status(items.length?'已导入 '+items.length+' 张新照片':'这些照片已经在相册里了');
  });

  // Sharing uses a URL fragment. Only a reader's explicit save adds it to their inbox.
  async function inbox(){
    show('mail','留言信箱');
    const current=revision;
    const items=await all(letters);
    if(current!==revision)return;
    $('emptyMail').hidden=items.length>0;
    $('notes').replaceChildren();
    for(const item of items){
      const line=button($('notes'),'note');
      const meta=document.createElement('span'),preview=document.createElement('strong');
      meta.textContent=item.author+'  ·  '+date(item.date);
      preview.textContent=item.text;
      line.append(meta,preview);
      line.onclick=()=>read(item);
    }
  }
  click('letters',inbox);
  click('compose',()=>show('writer','写一封信',inbox));
  $('text').oninput=()=>$('count').textContent=$('text').value.length+' / 300';
  $('letterForm').onsubmit=guarded(async e=>{
    e.preventDefault();
    const text=$('text').value.trim();
    if(!text)return status('先写一点想说的话吧');
    const author=new FormData(e.target).get('author');
    const item={id:crypto.randomUUID(),text,date:Date.now(),author};
    await put(letters,item);
    $('text').value='';$('text').oninput();
    read(item);status('已收进这台设备的信箱');
  });
  function read(item,incoming=false){
    note=item;
    $('to').textContent='致 '+(item.author==='LZH'?'LLZ':'LZH');
    $('body').textContent=item.text;
    $('from').textContent=item.author+'  ·  '+date(item.date);
    $('keep').hidden=!incoming;
    $('deleteNote').hidden=$('copy').hidden=$('privacy').hidden=incoming;
    $('copyManually').hidden=true;
    show('read',incoming?'一封圣诞来信':'圣诞信笺',inbox);
  }
  click('deleteNote',()=>confirmDelete('要从这台设备上删除这封信吗？已分享的链接仍能打开。',()=>read(note),async()=>{
    await erase(letters,note.id);await inbox();status('已删除信件');
  }));
  click('copy',async()=>{
    const data=new TextEncoder().encode(JSON.stringify(note));
    const link=location.href.split('#')[0]+'#letter='+btoa(String.fromCharCode(...data));
    try{
      await navigator.clipboard.writeText(link);
      status('链接已复制，可以发给对方了');
    }catch{
      $('copyManually').value=link;
      $('copyManually').hidden=false;
      $('copyManually').select();
      status('长按选中的链接即可复制');
    }
  });
  click('keep',async()=>{
    const existing=(await all(letters)).find(n=>n.id===note.id);
    if(!existing || existing.text!==note.text || existing.author!==note.author) {
      await put(letters,{...note,id:existing?crypto.randomUUID():note.id});
    }
    await inbox();status('已收进这台设备的信箱');
  });
  function receive(){
    if(!location.hash.startsWith('#letter='))return;
    const hash=location.hash.slice(8);
    history.replaceState(null,'',location.pathname+location.search);
    try {
      if(hash.length>4000)throw new Error();
      const bytes=Uint8Array.from(atob(hash),c=>c.charCodeAt(0));
      const {id,date,text,author}=JSON.parse(new TextDecoder().decode(bytes));
      if(!authors.includes(author)||!validDate(date)||!validId(id)||typeof text!=='string'||!text.trim()||text.length>300)throw new Error();
      read({id,date,text,author},true);
    }catch{
      $('notice').textContent='来信链接不完整，请让对方再发一次。';
      setTimeout(()=>$('notice').textContent='',4500);
    }
  }
  if($('scene').classList.contains('arrived')) receive();
  else $('scene').addEventListener('arrival',()=>{
    if(dialog.open)dialog.addEventListener('close',receive,{once:true});
    else receive();
  },{once:true});
  window.addEventListener('hashchange',receive);
})();
