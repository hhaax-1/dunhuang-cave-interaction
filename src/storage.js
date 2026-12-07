const database = new Promise((resolve,reject)=>{
 const request=indexedDB.open('dunhuang-freehand-notebook',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('items',{keyPath:'id'});
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});
database.catch(()=>{});
async function transact(mode,action){const db=await database;return new Promise((resolve,reject)=>{
 const tx=db.transaction('items',mode);const req=action(tx.objectStore('items'));
 tx.oncomplete=()=>resolve(req?.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
});}
// A notebook lives only for the current page session. Reloading begins empty.
const cleared=transact('readwrite',s=>s.clear());
cleared.catch(()=>{});
export const readItems=()=>cleared.then(()=>transact('readonly',s=>s.getAll()));
export const saveItem=item=>cleared.then(()=>transact('readwrite',s=>s.put(item)));
export const removeItem=id=>cleared.then(()=>transact('readwrite',s=>s.delete(id)));
export const clearItems=()=>cleared.then(()=>transact('readwrite',s=>s.clear()));
