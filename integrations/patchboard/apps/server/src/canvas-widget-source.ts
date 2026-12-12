import {CanvasInvalid} from "./canvas-entity-service.ts";

/** This validates the authoring envelope, not HTML/JS safety or syntax.
 * The existing browser WidgetIframe/buildWidgetDocument owns HTML parsing,
 * the opaque-origin sandbox and CSP. Never execute, rewrite or fetch source
 * here. Keep the original fragment/full-document bytes. */
export class CanvasWidgetInvalid extends CanvasInvalid{
  constructor(){super("Widget source must be nonempty HTML markup without NUL characters (maximum 16000 characters)");this.name="CanvasWidgetInvalid";}
}
export function assertWidgetSource(source:string):void{
  if(source.length>16000||source.includes("\u0000")||!/<(?:!doctype\s+html\b|[a-z][a-z0-9:-]*(?=[\s/>]))/i.test(source))
    throw new CanvasWidgetInvalid();
}
