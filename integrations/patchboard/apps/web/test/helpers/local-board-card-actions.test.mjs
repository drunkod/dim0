import assert from "node:assert/strict";
import test from "node:test";
import { localBoardCardAction } from "./local-board-card-actions.mjs";

const board=(title, pending)=>{
  const div={role:"group",name:title,children:[]};
  const openButton={role:"button",name:title,children:[],parent:div};
  const sync={role:"button",name:pending?"Resume sync":"Enable sync",children:[],parent:div};
  const remove={role:"button",name:"Delete board",disabled:pending,children:[],parent:div};
  div.children.push(openButton,sync,remove);
  return {div,openButton,sync,remove};
};
const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
const locator=(...items)=>({
  items,
  locator(path) {
    assert.equal(path,"..");
    return locator(...items.map(item=>item.parent));
  },
  getByRole(role,{name,exact}) {
    return locator(...items.flatMap(descendants).filter(node=>node.role===role &&
      (name instanceof RegExp ? name.test(node.name) : exact ? node.name===name : node.name.includes(name))));
  },
});

test("sync is found on the chosen card, not inside its opener or on an adjacent card",()=>{
  const desired=board("Local fixture",false),other=board("Other fixture",true);
  const dashboard=locator({children:[desired.div,other.div]});
  const open=dashboard.getByRole("button",{name:"Local fixture",exact:true});
  assert.equal(open.getByRole("button",{name:/^(Enable|Resume) sync$/}).items.length,0);
  assert.deepEqual(localBoardCardAction(open,/^(Enable|Resume) sync$/).items,[desired.sync]);
  assert.equal(dashboard.getByRole("button",{name:/^(Enable|Resume) sync$/}).items.length,2);
});
test("after a pending sync, Resume and disabled Delete stay scoped to the same card",()=>{
  const target=board("Local fixture",true),other=board("Other fixture",false);
  const open=locator({children:[target.div,other.div]}).getByRole("button",{name:"Local fixture",exact:true});
  assert.deepEqual(localBoardCardAction(open,"Resume sync").items,[target.sync]);
  const remove=localBoardCardAction(open,"Delete board").items;
  assert.deepEqual(remove,[target.remove]);
  assert.equal(remove[0].disabled,true);
});
