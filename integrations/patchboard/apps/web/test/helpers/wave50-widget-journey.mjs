import assert from "node:assert/strict";
import {historicalWidgetProof} from "./historical-widget-proof.mjs";
export async function wave50WidgetJourney({owner,viewer,board,origin,api,authorize,connect,success}){
  const page=owner.page;
  const invite=await api(page,"invite",{board_id:board,role:"viewer"});
  assert.equal(invite.status,201);
  assert.equal((await api(viewer.page,"join",{board_id:board,token:new URL(invite.body.invite_url).searchParams.get("invite")})).status,200);
  const client=await connect(await authorize(owner,board,"board:read board:write","Wave 50 historical widget writer"));
  const reader=await connect(await authorize(viewer,board,"board:read","Wave 50 historical widget reader"));
  const call=(name,args)=>client.callTool({name,arguments:{board_id:board,...args}}).then(success);
  try{await historicalWidgetProof({page,viewer,board,origin,reader,success,call,client});}finally{await reader.close();await client.close();}
}
