import {validateMiniAppSource} from "./generated/mini-app-validator.mjs";
import {CanvasInvalid} from "./canvas-entity-service.ts";

/** Original native syntax/Widget/App validation only. Never executes source. */
export class CanvasMiniAppInvalid extends CanvasInvalid {
 constructor(message:string){super(message);this.name="CanvasMiniAppInvalid";}
}
export function assertMiniAppSource(source:string):void{
 const result=validateMiniAppSource(source);
 if(!result.ok)throw new CanvasMiniAppInvalid(
  ((result.line!==undefined?result.line+":"+(result.column??0)+" ":"")+result.message).slice(0,600));
}
