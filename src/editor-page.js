import {createOutfitEditor} from './outfit-editor.js';
import {readItems,clearItems} from './storage.js';
const editor=createOutfitEditor({mount:document.querySelector('#editor-mount'),onClearMotifs:()=>clearItems().catch(()=>console.warn('浏览器未能更新纹样存储')),onClose:()=>location.assign('/')});
editor.element.querySelector('#editor-back').innerHTML='<span aria-hidden="true">←</span> 返回洞窟';
let items=[];
try{items=await readItems();}catch{ /* An empty collection still permits choosing styles. */ }
document.querySelector('#editor-start').remove();
editor.open(items);
