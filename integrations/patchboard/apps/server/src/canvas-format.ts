import {z} from "zod";
import type {Db,JsonValue} from "jazz-tools";
import {canvasEntityIdPattern,jazzCanvasStorageId,CanvasInvalid,CanvasPermissionDenied,type CanvasPayload,type CanvasEntity} from "./canvas-entity-service.ts";
import {canvasBatchIdentity,canonicalBatchTargets,batchEntityMetadata,executeCanvasBatch} from "./canvas-batch-command.ts";
import {connectorAnchorsInput,imageReferenceInput,inkStrokeInput,iconNameInput} from "./canvas-artifact-schemas.ts";
import {flattenCanvasAnchor,imageProperty,inkProperties} from "./canvas-artifact.ts";
const entityId=z.string().regex(canvasEntityIdPattern);
const color=z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i);
const point=z.object({x:z.number().finite(),y:z.number().finite()}).strict();
const size=z.object({width:z.number().finite().positive(),height:z.number().finite().positive()}).strict();
const arrow=z.enum(["none","arrow","barb","arrow-filled"]);
// Only ordinary drawn shape-to-shape conversions. Sheet/slide/text, media,
 // applet and hierarchy transitions retain their dedicated contracts.
const ordinaryShapeTypes=["rectangle","ellipse","diamond","soft-diamond","tag","layered-circle",
  "layered-rectangle","thought-cloud","capsule","layered-diamond"] as const;
const ordinaryShapeTypeSet=new Set<string>(ordinaryShapeTypes);
const formatStyle=z.object({
  angle:z.number().finite().optional(),strokeColor:color.optional(),backgroundColor:color.optional(),
  textColor:color.optional(),strokeWidth:z.number().finite().positive().max(64).optional(),
  strokeStyle:z.enum(["solid","dashed","dotted"]).optional(),
  fillStyle:z.enum(["solid","hachure","cross-hatch","zigzag","dots"]).optional(),
  opacity:z.number().min(0).max(100).optional(),roughness:z.number().min(0).max(1).optional(),
  roundness:z.number().min(0).max(2).optional(),
  fontFamily:z.enum(["handwriting","sans-serif","serif","monospace","informal"]).optional(),
  fontSize:z.enum(["S","M","L","XL"]).optional(),
  textAlign:z.enum(["left","center","right"]).optional(),
  textStyle:z.enum(["normal","bold","italic","underline","strikethrough"]).optional(),
  pathStyle:z.enum(["bezier","straight","polyline"]).optional(),
  sourceArrowhead:arrow.optional(),targetArrowhead:arrow.optional(),
}).strict().refine(value=>Object.keys(value).length>0,"Provide at least one style field");
export const canvasFormatPatch=z.object({
  position:point.optional(),size:size.optional(),style:formatStyle.optional(),shape_type:z.enum(ordinaryShapeTypes).optional(),
  z_index:z.number().int().safe().optional(),pinned:z.boolean().optional(),list_order:z.number().int().nonnegative().safe().optional(),
  link_label:z.string().max(2000).optional(),slide_name:z.string().max(2000).optional(),
  image_reference:imageReferenceInput.optional(),icon_name:iconNameInput.optional(),ink_stroke:inkStrokeInput.optional(),connector_anchors:connectorAnchorsInput.optional(),
  code_source:z.string().max(16000).refine(value=>!value.includes("\u0000")).optional(),code_language:z.enum(["plaintext","typescript","javascript","tsx","jsx","python","rust","go","java","c","cpp","csharp","html","css","scss","json","yaml","toml","markdown","bash","sql","graphql","diff"]).optional(),
  endpoints:z.object({source_id:entityId,target_id:entityId}).strict().optional(),
}).strict().refine(value=>Object.keys(value).length>0,"Provide at least one formatting field");
export const formatCanvasInput=z.object({
  entity_id:entityId,expected_version:z.number().int().min(1).max(Number.MAX_SAFE_INTEGER-1),
  request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),patch:canvasFormatPatch,
}).strict();

type Input=z.infer<typeof formatCanvasInput>;
const results=z.array(batchEntityMetadata.strict()).length(1);
export function canvasFormatIdentity(boardId:string,actorId:string,input:Input){
  // Parse again to canonicalize object field order across clients.
  const parsed=formatCanvasInput.parse(input);
  return canvasBatchIdentity("format_canvas_entity",boardId,actorId,parsed.request_id,{
    entity_id:jazzCanvasStorageId(parsed.entity_id),expected_version:parsed.expected_version,patch:parsed.patch,
  });
}
const obj=(value:JsonValue|undefined):CanvasPayload=>value&&typeof value==="object"&&!Array.isArray(value)?value:{};
const linkStyleKeys=["pathStyle","sourceArrowhead","targetArrowhead"];
const documentLikeListTypes=new Set(["sheet","widget","code-sandbox","document","folder"]);
function planFormat(rows:ReadonlyMap<string,CanvasEntity>,selected:CanvasEntity[],patch:Input["patch"]){
  const entity=selected[0]!,old=entity.payload;
  const isLink=entity.kind==="link";
  if(isLink&&(patch.position||patch.size||patch.z_index!==undefined||patch.pinned!==undefined))
    throw new CanvasInvalid("Node geometry applies only to nodes");
  if(!isLink&&(patch.connector_anchors||patch.endpoints||patch.link_label!==undefined||Object.keys(patch.style??{}).some(key=>linkStyleKeys.includes(key))))
    throw new CanvasInvalid("Connector fields apply only to links");
  if(patch.list_order!==undefined&&(isLink||Object.hasOwn(old,"sheetParentId")||!documentLikeListTypes.has(old.type==="document"?"document":String(obj(old.style).type))))throw new CanvasInvalid("List order applies only to direct document-like nodes");
  if((patch.code_source!==undefined||patch.code_language!==undefined)&&(isLink||old.type!=="note"||obj(old.style).type!=="code-sandbox"))throw new CanvasInvalid("Code source/language applies only to existing code-sandbox notes");
  if(patch.slide_name!==undefined&&(isLink||obj(old.style).type!=="slide"))throw new CanvasInvalid("Slide name applies only to slide frames");
  if(patch.endpoints&&patch.connector_anchors)throw new CanvasInvalid("Choose endpoints or connector_anchors, not both");
  if(patch.image_reference&&(isLink||obj(old.style).type!=="image"))throw new CanvasInvalid("Image reference applies only to image nodes");
  if(patch.icon_name!==undefined&&(isLink||old.type!=="note"||obj(old.style).type!=="icon"))throw new CanvasInvalid("Icon name applies only to icon nodes");
  if(patch.ink_stroke&&(isLink||obj(old.style).type!=="ink"||patch.position||patch.size))throw new CanvasInvalid("Ink stroke applies only to ink nodes and determines position and size");
  if(patch.shape_type!==undefined){
    const from=obj(old.style).type;
    if(isLink||old.type!=="note"||typeof from!=="string"||!ordinaryShapeTypeSet.has(from)||Object.hasOwn(old,"sheetParentId"))
      throw new CanvasInvalid("Shape conversion requires an ordinary drawn shape");
  }
  const next:CanvasPayload={...old};
  if(patch.style||patch.shape_type!==undefined){
    const style=obj(old.style);
    const nextStyle={...style};
    for(const [key,value] of Object.entries(patch.style??{}))if(value!==undefined)nextStyle[key]=value;
    if(patch.shape_type!==undefined)nextStyle.type=patch.shape_type;
    next.style=nextStyle;
  }
  const properties={...obj(old.properties)};
  if(patch.image_reference)properties.imageUrl=imageProperty(patch.image_reference,properties.imageUrl);
  if(patch.icon_name!==undefined)properties.iconData={type:"icon",icon:{type:"icon",icon:patch.icon_name}};
  if(patch.code_source!==undefined)next.content={...obj(old.content),markdown:patch.code_source};
  if(patch.code_language!==undefined)properties.programmingLanguage={...obj(properties.programmingLanguage),type:"text",text:patch.code_language};
  if(patch.ink_stroke){
    const geometry=inkProperties(patch.ink_stroke);
    Object.assign(properties,geometry);
    next.minWidth=Math.min(typeof old.minWidth==="number"?old.minWidth:geometry.nodeSize.size.width,geometry.nodeSize.size.width);
    next.minHeight=Math.min(typeof old.minHeight==="number"?old.minHeight:geometry.nodeSize.size.height,geometry.nodeSize.size.height);
  }
  if(patch.connector_anchors){
    for(const [side,key] of [["source","startPoint"],["target","endPoint"]] as const){
      const anchor=flattenCanvasAnchor(patch.connector_anchors[side]);
      if(anchor.nodeId){
        const node=rows.get(jazzCanvasStorageId(anchor.nodeId));
        if(!node)throw new CanvasPermissionDenied();
        if(node.kind!=="node"||(node.payload.parentId??null)!==(old.parentId??null))
          throw new CanvasInvalid("Connector endpoints must be nodes in the current folder");
        next[side]=node.id;
      }else next[side]="";
      if(anchor.property)properties[key]=anchor.property;
      else delete properties[key];
    }
    const control=patch.connector_anchors.control_point;
    if(control!==undefined)properties.edgeControlPoint={type:"position",...(control?{position:control}:{})};
  }
  if(patch.position)properties.nodePosition={...obj(properties.nodePosition),type:"position",position:patch.position};
  if(patch.size)properties.nodeSize={...obj(properties.nodeSize),type:"size",size:patch.size};
  if(patch.z_index!==undefined)properties.nodeZIndex={...obj(properties.nodeZIndex),type:"number",number:patch.z_index};
  if(patch.pinned!==undefined)properties.pinned={...obj(properties.pinned),type:"boolean",boolean:patch.pinned};
  if(patch.list_order!==undefined)properties.listOrder={...obj(properties.listOrder),type:"number",number:patch.list_order};
  if(patch.slide_name!==undefined)properties.slideName={...obj(properties.slideName),type:"text",text:patch.slide_name};
  if(patch.link_label!==undefined)next.label={...obj(old.label),markdown:patch.link_label};
  if(patch.endpoints){
    const source=rows.get(jazzCanvasStorageId(patch.endpoints.source_id));
    const target=rows.get(jazzCanvasStorageId(patch.endpoints.target_id));
    if(!source||!target)throw new CanvasPermissionDenied();
    if(source.kind!=="node"||target.kind!=="node"||
      (source.payload.parentId??null)!==(old.parentId??null)||(target.payload.parentId??null)!==(old.parentId??null))
      throw new CanvasInvalid("Connector endpoints must be nodes in the current folder");
    // Attachment to a different node uses the canonical center default.
    if(source.id!==old.source){next.source=source.id;delete properties.startPoint;}
    if(target.id!==old.target){next.target=target.id;delete properties.endPoint;}
    if(next.source!==old.source||next.target!==old.target)properties.edgeControlPoint={type:"position"};
  }
  if(patch.position||patch.size||patch.z_index!==undefined||patch.pinned!==undefined||patch.list_order!==undefined||patch.endpoints||patch.slide_name!==undefined||patch.image_reference||patch.icon_name!==undefined||patch.ink_stroke||patch.connector_anchors||patch.code_language!==undefined)
    next.properties=properties;
  const payloads=new Map<string,CanvasPayload>();
  if(JSON.stringify(next)!==JSON.stringify(old))payloads.set(jazzCanvasStorageId(entity.id),next);
  return {payloads,project:(e:CanvasEntity)=>({id:e.id,version:e.version,updatedBy:e.updatedBy})};
}
export function formatCanvasEntity(db:Db,boardId:string,actorId:string,input:Input,options:{beforeWriteSubmit?:()=>void}={}){
  const parsed=formatCanvasInput.parse(input);
  const targets=canonicalBatchTargets([{entity_id:parsed.entity_id,expected_version:parsed.expected_version}]);
  return executeCanvasBatch(db,canvasFormatIdentity(boardId,actorId,parsed),"format",targets,results,
    (rows,selected)=>planFormat(rows,selected,parsed.patch),options);
}
