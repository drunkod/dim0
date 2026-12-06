import {CanvasInvalid} from "./canvas-entity-service.ts";
import {validateMiniAppSource} from "./generated/mini-app-validator.mjs";
export class CanvasMiniAppInvalid extends CanvasInvalid{
  constructor(message:string){super(message);this.name="CanvasMiniAppInvalid";}
}
/** Exactly the original JSX/TypeScript syntax and component declaration
 * validator. No evaluation, networking, state access or runtime permission. */
export function assertMiniAppSource(source:string):void{
  if(source.length>16000||source.includes("\u0000"))throw new CanvasMiniAppInvalid("Mini-app source must be at most 16000 characters without NUL");
  const result=validateMiniAppSource(source);
  if(!result.ok)throw new CanvasMiniAppInvalid((result.message+(result.line?(" (line "+result.line+":"+result.column+")"):"")).slice(0,600));
}
