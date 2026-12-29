import {renderHistory} from '../public/js/history.js'
import assert from 'node:assert/strict'
const buttons={}
const pre={hidden:true}
const root={querySelectorAll:()=>[{querySelector(selector){
 if(selector==='pre')return pre
 return buttons[selector]={addEventListener(_,fn){this.click=fn},setAttribute(){}}
}}]}
let clicked
const c={id:1,key:null,human:true,transcript:['Press 1 to confirm'],reason:'No answer. Retry later.'}
const props={root,data:{calls:[c],schedule:[{id:1}]},t:a=>a,home:id=>'Home '+id,esc:String,reply:()=>'',retry:item=>clicked=item.id,resolve:item=>clicked=item}
renderHistory(props)
for(const text of ['Home 1','No Answer','Unsuccessful','Human review','Retry later','No response.','Press 1','View JSON','Retry Call','Resolve Case','<pre hidden'])assert.ok(root.innerHTML.includes(text),text)
buttons['[data-json]'].onclick()
assert.equal(pre.hidden,false)
buttons['[data-retry]'].click()
assert.equal(clicked,1)
buttons['[data-review]'].click()
assert.equal(clicked,c)
c.resolution={action:'retry'}
renderHistory(props)
assert.doesNotMatch(root.innerHTML,/Retry Call|Resolve Case/)
console.log('History rendering and actions passed')
