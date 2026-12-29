// Optional Zen browser-window helper. No external requests, preference changes or startup jobs.
(() => {
  const start = () => {
    const root = document.getElementById('tabbrowser-tabs');
    if (!root || root.hasAttribute('data-ag-ready')) return;
    root.setAttribute('data-ag-ready','');
    const selector = 'tab-group:not([split-view-group],[zen-essential="true"])';
    // Only ordinary group headers, never tab rows, split views or pinned folders.
    const groupFrom = el => {
      const row=el?.closest?.('.tab-group-label-container');
      const group=row?.parentElement;
      if(!group?.matches(selector)||!root.contains(group)||group.isZenFolder||
         el.closest('input,textarea,button,[contenteditable="true"]')) return null;
      return group;
    };
    function rename(group){
      const label=group.labelElement || group.querySelector(':scope > .tab-group-label-container .tab-group-label');
      if(!label||document.getElementById('tab-label-input'))return;
      if(typeof window.gZenTabRenamer?.start==='function'){
        label.onRenameFinished ??= name=>{group.label=name||''};
        window.gZenTabRenamer.start({target:label,explicit:true});
        if(document.getElementById('tab-label-input')||label.classList.contains('tab-label-container-editing'))return;
      }
      // Compact mode and older Zen versions can lack an inline editor.
      const value=window.prompt('Rename Group',group.label||'');
      if(value!==null && group.isConnected)group.label=value.trim();
    }
    function ungroup(group){
      const body=group.groupContainer||group.querySelector(':scope > .tab-group-container')||group;
      const items=Array.from(body.children).filter(n=>n.matches('tab,tab-group,tab-split-view'));
      if(!items.length)return;
      const browser=window.gBrowser;
      // Firefox's native group collection can be empty with Zen's inner wrapper.
      const nativeItems=Array.from(group.tabsAndSplitViews||[]);
      const nativeOK=typeof group.ungroupTabs==='function' &&
        items.every((n,i)=>n===nativeItems[i] && n.localName==='tab') && items.length===nativeItems.length;
      if(!nativeOK && !items.every(n=>typeof browser?.[n.localName==='tab'?'ungroupTab':'moveTabAfter']==='function')){
        window.alert('Zen cannot ungroup this selection on this version.');return;
      }
      group.collapsed=false;
      if(nativeOK){group.ungroupTabs();return}
      // Inserting after the group in reverse preserves the original order.
      for(const item of items.reverse()){
        if(item.localName==='tab')browser.ungroupTab(item);
        else browser.moveTabAfter(item,group);
      }
    }
    let pending=null, timer=0, fallback=null;
    function clearPending(){pending=null;window.clearTimeout(timer)}
    function attach(menu,group){
      clearPending();
      const added=[];
      const add=tag=>{
        const node=document.createXULElement(tag);
        node.classList.add('ztg-menu-action');
        added.push(node);return node;
      };
      let action=null,hidden=false,queuedAction=false;
      function runWhenHidden(){
        if(!action||!hidden||queuedAction)return;
        queuedAction=true;
        window.setTimeout(()=>{
          if(group.isConnected&&group.matches(selector))action(group);
        },0);
      }
      for(const [title,run] of [['Rename Group',rename],['Ungroup Tabs',ungroup]]){
        const duplicate=Array.from(menu.children).some(n=>!n.hidden&&!n.disabled&&
          (n.getAttribute('label')||'').replace(/[… .]+$/u,'').toLowerCase()===title.toLowerCase());
        if(duplicate)continue;
        const node=add('menuitem');
        node.setAttribute('label',title);
        node.addEventListener('command',()=>{action=run;if(!hidden)menu.hidePopup();runWhenHidden()});
      }
      if(!added.length)return;
      if(menu.children.length)add('menuseparator');
      menu.prepend(...added);
      function hide(e){
        if(e.target!==menu)return;
        menu.removeEventListener('popuphidden',hide);
        for(const node of added)node.remove();
        // Native menu focus restoration must finish before opening the editor.
        hidden=true;
        runWhenHidden();
      }
      menu.addEventListener('popuphidden',hide);
    }
    // Keep other native commands when Zen supplies a context menu.
    window.addEventListener('popupshowing',e=>{
      const menu=e.target;
      if(menu.localName!=='menupopup'||menu.parentElement?.localName==='menu'||menu===fallback)return;
      const group=groupFrom(menu.triggerNode)||pending;
      if(group&&!menu.querySelector('.ztg-menu-action'))attach(menu,group);
    },true);
    window.addEventListener('contextmenu',e=>{
      clearPending();
      const group=groupFrom(e.target);
      if(!group)return;
      pending=group;
      const x=e.screenX,y=e.screenY;
      timer=window.setTimeout(()=>{
        if(pending!==group||!group.isConnected){clearPending();return}
        clearPending();
        if(!fallback){
          fallback=document.createXULElement('menupopup');
          fallback.id='ztg-group-context';
          (document.getElementById('mainPopupSet')||document.documentElement).append(fallback);
        }
        attach(fallback,group);
        fallback.openPopupAtScreen(x,y,true);
      },120);
    },true);
    const update = () => {
      for (const group of root.querySelectorAll(selector)) {
        const row = group.querySelector(':scope > .tab-group-label-container');
        if (!row || row.querySelector('.ag-close')) continue;
        const button = document.createElementNS('http://www.w3.org/1999/xhtml','button');
        button.className='ag-close';
        button.type='button';
        button.textContent='×';
        button.title='Close group · Zen Tab Groups 1.3.0';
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
    let queued=false;
    function schedule(){
      if(queued)return;
      queued=true;window.requestAnimationFrame(()=>{queued=false;update()});
    }
    const observer = new MutationObserver(schedule);
    observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['collapsed','hidden','closing','split-view-group']});
    update();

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
    window.addEventListener('unload',()=>{observer.disconnect()},{once:true});
  };
  if (document.readyState==='complete') start(); else window.addEventListener('load',start,{once:true});
})();
