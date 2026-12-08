import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trackSlotTextSelection} from '../web/slot-resume.mjs';

function fixture(){
  const document=Object.assign(new EventTarget(),{visibilityState:'visible',hasFocus:()=>true});
  const form=Object.assign(new EventTarget(),{ownerDocument:document,isConnected:true});
  const input={value:'120,50',selectionStart:1,selectionEnd:5,selectionDirection:'backward',
    matches:()=>true,closest:()=>form,
    focus(options){assert.deepEqual(options,{preventScroll:true});document.activeElement=this;},
    setSelectionRange(start,end,direction){Object.assign(this,{selectionStart:start,selectionEnd:end,selectionDirection:direction});}};
  document.body={}; document.activeElement=input;
  const tracker=trackSlotTextSelection(form);
  return {document,form,input,tracker};
}

test('return to slot form restores exact selected text without scrolling',()=>{
  const {document,input,tracker}=fixture();
  document.dispatchEvent(new Event('selectionchange'));
  document.visibilityState='hidden'; document.activeElement=document.body;
  input.selectionStart=input.selectionEnd=6;
  document.dispatchEvent(new Event('selectionchange'));
  document.visibilityState='visible';
  assert.equal(tracker.restore(),true);
  assert.equal(document.activeElement,input);
  assert.deepEqual([input.selectionStart,input.selectionEnd,input.selectionDirection],[1,5,'backward']);
});

test('selection restore does not override another focused control or a closed form',()=>{
  const {document,form,input,tracker}=fixture();
  document.dispatchEvent(new Event('selectionchange'));
  document.activeElement={};
  assert.equal(tracker.restore(),false);
  document.activeElement=input;form.isConnected=false;
  assert.equal(tracker.restore(),false);
});

test('selection restore cannot override newly typed text',()=>{
  const {document,input,tracker}=fixture();
  document.dispatchEvent(new Event('selectionchange'));
  input.value='77';
  assert.equal(tracker.restore(),false);
});
