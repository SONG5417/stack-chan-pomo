import './fsrs.js';
import { mobileRatings } from './storage.js';

// Keep the text library outside the small Web Storage quota. Only unacknowledged
// grades need synchronous storage when the user taps a button and closes the app.
async function library(key,value) {
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('stack-chan-mobile-cards',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('decks');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('decks',value?'readwrite':'readonly');
      const store=tx.objectStore('decks');
      const request=value?store.put(value,key):store.get(key);
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}

export async function openDeck(storage) {
  const scheduler=await globalThis.FSRS.DefaultScheduler({
    version:'FSRS-7',desiredRetention:0.9,enableFuzz:false,enableShortTerm:true,
    allowModelOverride:false,learningSteps:['1m','10m'],relearningSteps:['10m']
  });
  const device=storage.read('mobile_card_device',null)||crypto.randomUUID();
  storage.write('mobile_card_device',device);
  const prefix='mobile_reviews:';
  let scope=storage.read('mobile_card_scope',''), cards=new Map();
  const pending=key=>mobileRatings(storage.read(prefix+key,{version:1,reviews:[]}));
  const schedule=(item,grade,now)=>{
    const state=item.schedule;
    const card={...state,dueAt:new Date(state.dueAt),lastReviewAt:state.lastReviewAt?new Date(state.lastReviewAt):null};
    return scheduler.review({card,grade,now}).card;
  };
  function replay(key,base,cloud=[]) {
    const next=new Map(base.map(c=>[c.id,c]));
    const events=new Map([...cloud,...pending(key)].map(event=>[event.reviewId,event]));
    const reviews=[];
    for (const r of [...events.values()].sort((a,b)=>a.version-b.version)) {
      const item=next.get(r.id);
      if (!item || item.suspended || item.version>r.version) continue;
      const at=new Date(r.reviewedAt);
      if (item.version!==r.version || +at<+new Date(item.schedule.dueAt))
        throw new Error('手机与电脑的复习进度已分叉，请核对两端后再同步。');
      next.set(item.id,{...item,version:item.version+1,schedule:schedule(item,r.grade,at)});
      reviews.push(r);
    }
    const out={version:1,reviews};
    storage.write(prefix+key,out);
    cards=next;
    scope=key;
    return out;
  }
  if (scope) {
    const cached=await library(scope);
    if (cached) replay(scope,cached);
  }
  return {
    file:()=> 'memory-reviews-'+device+'.json',
    list:()=>[...cards.values()],
    preview:item=>[1,2,3].map(grade=>({grade,dueAt:schedule(item,grade,new Date()).dueAt})),
    rate(item,grade) {
      const now=new Date(), active=cards.get(item.id), reviews=pending(scope);
      if (!scope || !active || active.version!==item.version || active.suspended ||
          ![1,2,3].includes(grade) || +new Date(active.schedule.dueAt)>+now ||
          reviews.some(r=>r.id===item.id && r.version>=item.version)) {
        throw new Error('这张卡已经更新或尚未到期，请刷新复习列表。');
      }
      const next=schedule(active,grade,now);
      reviews.push({id:item.id,version:item.version,grade,reviewId:crypto.randomUUID(),reviewedAt:now.toISOString()});
      storage.write(prefix+scope,{version:1,reviews});
      cards.set(item.id,{...active,version:item.version+1,schedule:next});
    },
    async accept(key,deck,cloud,ensureCurrent) {
      ensureCurrent();
      await library(key,deck);
      ensureCurrent();
      const out=replay(key,deck,cloud);
      storage.write('mobile_card_scope',key);
      return out;
    }
  };
}
