// Optional Zen browser-window helper. No external requests, preference changes or startup jobs.
(() => {
  const start = () => {
    const root = document.getElementById('tabbrowser-tabs');
    if (!root || root.hasAttribute('data-ag-ready')) return;
    root.setAttribute('data-ag-ready','');
    const selector = 'tab-group:not([split-view-group],[zen-essential="true"])';
    const update = () => {
      for (const group of root.querySelectorAll(selector)) {
        const row = group.querySelector(':scope > .tab-group-label-container');
        if (!row || row.querySelector('.ag-close')) continue;
        const button = document.createElementNS('http://www.w3.org/1999/xhtml','button');
        button.className='ag-close';
        button.type='button';
        button.textContent='×';
        button.title='Close group · Zen Tab Groups 1.2.1';
        button.setAttribute('aria-label','Close tab group');
        for (const type of ['mousedown','pointerdown','dblclick']) button.addEventListener(type,e=>e.stopPropagation());
        button.addEventListener('click', async e=>{
          e.preventDefault(); e.stopPropagation();
          if (!group.isConnected || !group.matches(selector) || button.disabled) return;
          const save = typeof group.saveAndClose === 'function' && !window.PrivateBrowsingUtils?.isWindowPrivate?.(window);
          if (!save && typeof window.gBrowser?.removeTabGroup !== 'function') {
            window.alert('This Zen version does not expose the native close-group action.'); return;
          }
          button.disabled=true;
          try { if(save) await group.saveAndClose(); else await window.gBrowser.removeTabGroup(group); }
          catch(error){window.alert('Zen could not complete that action. Check the group before retrying.'); console.error(error);}
          finally {button.disabled=false;}
        });
        row.append(button);
      }
    };
    // Use layout coordinates, not animated screen positions. Keep the guide in
    // the same scroll region as the rows and out of the tab collection.
    const watched = new Set();
    const resize = new ResizeObserver(schedule);
    function draw() {
      const live = new Set();
      for (const g of root.querySelectorAll(selector)) {
        if (g.hasAttribute('collapsed') || g.hidden) continue;
        const body=g.querySelector(':scope > .tab-group-container');
        if (!body) continue;
        live.add(body);
        const bars=[];
        for (const tab of body.querySelectorAll(':scope > tab:not([hidden],[closing],[zen-glance-tab])')) {
          live.add(tab);
          const height=tab.offsetHeight ?? tab.getBoundingClientRect().height;
          if(height<=8) continue;
          const top=tab.offsetParent===body ? tab.offsetTop :
            tab.getBoundingClientRect().top-body.getBoundingClientRect().top+body.scrollTop;
          bars.push('linear-gradient(currentColor,currentColor) 0 '+(Math.round(top)+4)+'px / 2px '+(Math.round(height)-8)+'px no-repeat');
        }
        const val=bars.join(', ')||'none';
        if(body.style.getPropertyValue('--ztg-bars')!==val) body.style.setProperty('--ztg-bars',val);
      }
      for (const el of watched) if(!live.has(el)){resize.unobserve(el);watched.delete(el)}
      for (const el of live) if(!watched.has(el)){resize.observe(el);watched.add(el)}
    }
    let queued=false;
    function schedule(){
      if(queued)return;
      queued=true;window.requestAnimationFrame(()=>{queued=false;update();draw()});
    }
    const observer = new MutationObserver(schedule);
    observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['collapsed','hidden','closing','split-view-group']});
    update();schedule();

    // Only take over same-window moves across native group boundaries.
    // Zen keeps control of links, pinned tabs, split views and in-group sorting.
    let source=null,highlight=null;
    function clear(){
      highlight?.removeAttribute('data-ztg-drop');highlight=null;
    }
    function eligible(t){
      return t?.localName==='tab' && root.contains(t) && !t.pinned && !t.splitview &&
        !t.matches('[pinned],[zen-essential="true"],[zen-glance-tab],[zen-empty-tab],[closing]') &&
        !t.closest('zen-folder,tab-group[split-view-group],tab-split-view');
    }
    function regularGroup(t){return t?.closest?.(selector)}
    function locate(e){
      if(e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||!e.dataTransfer)return;
      let tab=source;
      try{tab=e.dataTransfer.mozGetDataAt?.('application/x-moz-tabbrowser-tab',0)||tab}catch{}
      if(!eligible(tab))return;
      const moving=tab._dragData?.movingTabs;
      const tabs=moving?.length?Array.from(moving):[tab];
      if(!tabs.every(eligible))return;
      let el=e.target;
      if(tab.contains(el)||el.id==='zen-dragover-background'){
        el=document.elementsFromPoint(e.clientX,e.clientY).find(n=>root.contains(n)&&!tabs.some(t=>t.contains(n))&&n.id!=='zen-dragover-background');
      }
      if(!el||!root.contains(el)||el.closest('zen-folder,tab-group[split-view-group],tab-split-view,[zen-essential="true"],[pinned]'))return;
      const dest=regularGroup(el);
      if(dest){
        if(tabs.some(t=>regularGroup(t)===dest)||typeof dest.addTabs!=='function')return;
        return {tabs,element:dest,mode:'in'};
      }
      if(!tabs.every(t=>regularGroup(t)))return;
      const target=el.closest('tab');
      if(target){
        if(!eligible(target)||tabs.includes(target))return;
        const rect=target.getBoundingClientRect();
        const before=e.clientY<rect.top+rect.height/2;
        const method=before?'moveTabBefore':'moveTabAfter';
        if(typeof window.gBrowser?.[method]!=='function')return;
        return {tabs,element:target,mode:before?'before':'after',method};
      }
      if(el.closest('toolbarbutton,button,input,menupopup,#zen-essentials')||!window.gBrowser?.ungroupTab)return;
      return {tabs,element:root,mode:'out'};
    }
    const capture={capture:true};
    window.addEventListener('dragstart',e=>{clear();source=e.target.closest?.('tab')||null},capture);
    function handle(e){
      const plan=locate(e);
      if(!plan){clear();return}
      e.preventDefault();e.stopImmediatePropagation();
      e.dataTransfer.dropEffect='move';
      const {tabs,element,mode,method}=plan;
      if(e.type==='dragover'){
        if(highlight!==element){clear();highlight=element}
        if(element.getAttribute('data-ztg-drop')!==mode)element.setAttribute('data-ztg-drop',mode);
        return;
      }
      source=null;clear();
      try{
        if(mode==='in'){
          element.addTabs(tabs);
          element.collapsed=false;
          element.removeAttribute('collapsed');
        }else if(mode==='out'){
          for(const tab of [...tabs].reverse())window.gBrowser.ungroupTab(tab);
        }else{
          for(const tab of mode==='before'?tabs:[...tabs].reverse())window.gBrowser[method](tab,element);
        }
      }catch(err){console.error('Zen Tab Groups drop failed',err)}
      finally{schedule()}
    }
    window.addEventListener('dragover',handle,capture);
    window.addEventListener('drop',handle,capture);
    window.addEventListener('dragend',()=>{source=null;clear();schedule()},capture);
    root.addEventListener('dragleave',e=>{if(!root.contains(e.relatedTarget))clear()});
    root.addEventListener('wheel',e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY) return;
      const g=e.target.closest?.(selector);
      if(!g||g.hasAttribute('collapsed')||g.scrollHeight<=g.clientHeight) return;
      const delta=e.deltaY*(e.deltaMode===1?20:e.deltaMode===2?g.clientHeight:1);
      const next=Math.min(g.scrollHeight-g.clientHeight,Math.max(0,g.scrollTop+delta));
      if(next===g.scrollTop)return;
      g.scrollTop=next;e.preventDefault();e.stopPropagation();
    },{capture:true,passive:false});
    window.addEventListener('unload',()=>{observer.disconnect();resize.disconnect()},{once:true});
  };
  if (document.readyState==='complete') start(); else window.addEventListener('load',start,{once:true});
})();
