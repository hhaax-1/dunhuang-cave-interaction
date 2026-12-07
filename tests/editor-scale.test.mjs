import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultOptions,readDraft} from '../src/editor-data.js';

test('each clothing position starts with an independent size',()=>{
 const options=defaultOptions('clothing');
 options.scaleByPosition['衣缘']=.65;
 options.scaleByPosition['前襟']=1.4;
 assert.deepEqual(options.scaleByPosition,{衣缘:.65,前襟:1.4,裙摆:1});
});

test('older saved size migrates to three independent values',()=>{
 const oldStorage=globalThis.localStorage;
 globalThis.localStorage={getItem:()=>JSON.stringify({version:1,options:{ruqun:{position:'裙摆',scale:1.25}}})};
 try{
  const options=readDraft().options.ruqun;
  assert.deepEqual(options.scaleByPosition,{衣缘:1.25,前襟:1.25,裙摆:1.25});
  options.scaleByPosition['衣缘']=.8;
  assert.equal(options.scaleByPosition['裙摆'],1.25);
 }finally{globalThis.localStorage=oldStorage;}
});
