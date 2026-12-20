
window.initSearchableOrderFilters = function initSearchableFilters(){
  'use strict';
  const fields=[['filterTrangThai','Trạng thái','Tìm trạng thái…'],['filterNhanVien','NV bán','Tìm nhân viên bán…'],['filterNVQuet','NV quét','Tìm nhân viên quét…']];
  const fold=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').trim();
  if(window.__searchableOrderFiltersReady)return;
  const widgets=[];
  let active=null;
  function close(w,restore=false){
    if(!w)return;
    w.panel.hidden=true;w.trigger.setAttribute('aria-expanded','false');
    if(active===w)active=null;
    if(restore&&!w.trigger.disabled)w.trigger.focus({preventScroll:true});
  }
  function position(w){
    const r=w.trigger.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=window.innerHeight;
    const width=Math.min(Math.max(r.width,240),vw-16);
    const below=vh-r.bottom-8,above=r.top-8;
    const down=below>=190||below>=above;
    const height=Math.min(320,Math.max(60,down?below:above));
    w.panel.style.width=width+'px';w.panel.style.maxHeight=height+'px';
    w.panel.style.left=Math.max(8,Math.min(r.left,vw-width-8))+'px';
    w.panel.style.top=down?(r.bottom+4)+'px':'auto';
    w.panel.style.bottom=down?'auto':(vh-r.top+4)+'px';
  }
  function choose(w,opt){
    if(w.select.disabled||opt.disabled||opt.parentElement?.disabled||!Array.from(w.select.options).includes(opt))return;
    const before=w.select.value;
    w.select.selectedIndex=opt.index;
    close(w,true);
    if(before!==w.select.value)w.select.dispatchEvent(new Event('change',{bubbles:true}));
    sync(w);
  }
  function render(w){
    const query=fold(w.search.value);w.list.replaceChildren();
    for(const opt of w.select.options){
      if(opt.hidden||!(fold(opt.textContent).includes(query)||fold(opt.value).includes(query)))continue;
      const btn=document.createElement('button');btn.type='button';btn.className='sf-option';
      btn.disabled=opt.disabled||!!opt.parentElement?.disabled;
      const selected=opt.index===w.select.selectedIndex;
      btn.setAttribute('aria-pressed',String(selected));
      const name=document.createElement('span');name.textContent=opt.textContent;btn.append(name);
      if(selected){const check=document.createElement('span');check.textContent='✓';check.setAttribute('aria-hidden','true');btn.append(check);}
      btn.addEventListener('click',()=>choose(w,opt));w.list.append(btn);
    }
    if(!w.list.childElementCount){const empty=document.createElement('div');empty.className='sf-empty';empty.textContent='Không tìm thấy kết quả';w.list.append(empty);}
  }
  function sync(w){
    const opt=w.select.options[w.select.selectedIndex];
    w.caption.textContent=opt?.textContent||'Tất cả';w.trigger.title=opt?.textContent||w.label;
    w.trigger.disabled=w.select.disabled;
    if(active===w){if(w.select.disabled)close(w);else render(w);}
  }
  function open(w){
    if(w.select.disabled)return;
    if(active)close(active);
    sync(w);active=w;w.search.value='';render(w);
    w.panel.hidden=false;w.trigger.setAttribute('aria-expanded','true');position(w);w.search.focus({preventScroll:true});
  }
  for(const [id,label,placeholder] of fields){
    const select=document.getElementById(id);if(!select||select.classList.contains('sf-native'))continue;
    let wrap=null,panel=null,observer=null;
    try{
    wrap=document.createElement('span');wrap.className='sf-wrap';wrap.dataset.filter=id;
    const trigger=document.createElement('button');trigger.type='button';trigger.className='sf-trigger';trigger.id=id+'SearchButton';
    trigger.setAttribute('aria-label',label);trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',id+'SearchPanel');
    const caption=document.createElement('span');caption.className='sf-caption';
    const arrow=document.createElement('span');arrow.className='sf-arrow';arrow.setAttribute('aria-hidden','true');trigger.append(caption,arrow);wrap.append(trigger);
    panel=document.createElement('div');panel.id=id+'SearchPanel';panel.className='sf-panel';panel.hidden=true;panel.setAttribute('role','group');panel.setAttribute('aria-label',label);
    const search=document.createElement('input');search.type='search';search.className='sf-search';search.placeholder=placeholder;search.setAttribute('aria-label',placeholder);search.autocomplete='off';
    const list=document.createElement('div');list.className='sf-list';panel.append(search,list);
    select.after(wrap);document.body.append(panel);
    const w={select,wrap,trigger,caption,panel,search,list,label};
    trigger.addEventListener('click',()=>active===w?close(w,true):open(w));
    search.addEventListener('input',()=>render(w));
    panel.addEventListener('keydown',e=>{
      if(e.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(w,true);return;}
      const opts=[...list.querySelectorAll('button:not(:disabled)')],index=opts.indexOf(document.activeElement);
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();const next=e.key==='ArrowDown'?Math.min(index+1,opts.length-1):index-1;
        if(next<0)search.focus();else opts[next]?.focus();
      }else if(e.key==='Enter'&&document.activeElement===search){e.preventDefault();opts[0]?.click();}
    });
    select.addEventListener('change',()=>sync(w));
    if(typeof MutationObserver==='function'){observer=new MutationObserver(()=>{try{sync(w);}catch(error){console.warn('[FILTER] sync:',error);}});observer.observe(select,{attributes:true,attributeFilter:['disabled','selected','label','value'],childList:true,subtree:true,characterData:true});}
    sync(w);select.classList.add('sf-native');
    const lab=document.querySelector('label[for="'+id+'"]');if(lab)lab.htmlFor=trigger.id;
    widgets.push(w);
    }catch(error){
      observer?.disconnect();wrap?.remove();panel?.remove();select.classList.remove('sf-native');
      const lab=document.querySelector('label[for="'+id+'SearchButton"]');if(lab)lab.htmlFor=id;
      console.warn('[FILTER] Giữ combo gốc:',id,error);
    }
  }
  window.__searchableOrderFiltersReady=true;
  window.syncSearchableOrderFilters=()=>widgets.forEach(sync);
  document.addEventListener('pointerdown',e=>{if(active&&!active.panel.contains(e.target)&&!active.wrap.contains(e.target))close(active);});
  document.addEventListener('focusin',e=>{if(active&&!active.panel.contains(e.target)&&!active.wrap.contains(e.target))close(active);});
  window.addEventListener('resize',()=>{if(active)position(active);});
  window.visualViewport?.addEventListener('resize',()=>{if(active)position(active);});
};
