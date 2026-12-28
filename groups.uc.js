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
        button.title='Close group…';
        button.setAttribute('aria-label','Close tab group');
        for (const type of ['mousedown','pointerdown','dblclick']) button.addEventListener(type,e=>e.stopPropagation());
        button.addEventListener('click', async e=>{
          e.preventDefault(); e.stopPropagation();
          if (!group.isConnected || !group.matches(selector) || button.disabled) return;
          const save = typeof group.saveAndClose === 'function' && !window.PrivateBrowsingUtils?.isWindowPrivate?.(window);
          if (!save && typeof window.gBrowser?.removeTabGroup !== 'function') {
            window.alert('This Zen version does not expose the native close-group action.'); return;
          }
          const count = group.tabs?.length ?? group.querySelectorAll('tab').length;
          const name = group.label || 'this group';
          if (!window.confirm((save?'Save and close':'Close')+' “'+name+'” ('+count+' tabs)?'+(save?'':' This may remove the group permanently.'))) return;
          button.disabled=true;
          try { if(save) await group.saveAndClose(); else await window.gBrowser.removeTabGroup(group); }
          catch(error){window.alert('Zen could not complete that action. Check the group before retrying.'); console.error(error);}
          finally {button.disabled=false;}
        });
        row.append(button);
      }
    };
    let queued=false;
    const observer = new MutationObserver(()=>{
      if (!queued) {queued=true;window.requestAnimationFrame(()=>{queued=false;update()});}
    });
    observer.observe(root,{childList:true,subtree:true});
    update();
    root.addEventListener('wheel',e=>{
      if(e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY) return;
      const g=e.target.closest?.(selector);
      if(!g||g.hasAttribute('collapsed')||g.scrollHeight<=g.clientHeight) return;
      const delta=e.deltaY*(e.deltaMode===1?20:e.deltaMode===2?g.clientHeight:1);
      const next=Math.min(g.scrollHeight-g.clientHeight,Math.max(0,g.scrollTop+delta));
      if(next===g.scrollTop)return;
      g.scrollTop=next;e.preventDefault();e.stopPropagation();
    },{capture:true,passive:false});
    window.addEventListener('unload',()=>observer.disconnect(),{once:true});
  };
  if (document.readyState==='complete') start(); else window.addEventListener('load',start,{once:true});
})();
