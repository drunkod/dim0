import {z} from "zod";

// Identical browser/server schema source, checked by the native template test.
const id=z.string().regex(/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i);
const point=z.object({x:z.number().finite(),y:z.number().finite()}).strict();
const size=z.object({width:z.number().finite().positive(),height:z.number().finite().positive()}).strict();
const color=z.string().regex(/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i);
const imageUrl=z.string().min(1).max(80000).refine(value=>{
  if(/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return true;
  try{const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password;}
  catch{return false;}
},"Use a public/approved HTTPS image URL or small raster data URL");
export const iconNameInput=z.string().max(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const imageReferenceInput=z.object({
  url:imageUrl,caption:z.string().max(2000).nullable().optional(),
}).strict();
export const inkStrokeInput=z.object({
  samples:z.array(z.object({x:z.number().finite(),y:z.number().finite(),pressure:z.number().min(0).max(1)}).strict()).min(1).max(2000),
  size:z.number().positive().max(128),thinning:z.number().min(-1).max(1).optional(),
  smoothing:z.number().min(0).max(1).optional(),streamline:z.number().min(0).max(1).optional(),
}).strict();
export const connectorAnchorInput=z.union([
  z.object({node_id:id,local_offset:point.optional()}).strict(),
  z.object({world_point:point}).strict(),
]);
export const connectorAnchorsInput=z.object({
  source:connectorAnchorInput,target:connectorAnchorInput,control_point:point.nullable().optional(),
}).strict();
export const writeArtifactInput=z.object({
  id,title:z.string().max(2000),parent_id:id.nullable().optional(),
  artifact:z.discriminatedUnion("type",[
    z.object({type:z.literal("image"),image:imageReferenceInput,position:point,size}).strict(),
    z.object({type:z.literal("icon"),icon_name:iconNameInput,position:point,size,color:color.optional()}).strict(),
    z.object({type:z.literal("ink"),stroke:inkStrokeInput,stroke_color:color.optional(),opacity:z.number().min(0).max(100).optional()}).strict(),
  ]),
}).strict();

/** Persist a Code Sandbox using the original editor language list. Not execution. */
export const codeSourceInput=z.string().max(16000).refine(value=>!value.includes("\u0000"));
export const codeLanguageInput=z.enum(["plaintext","typescript","javascript","tsx","jsx","python","rust","go","java","c","cpp","csharp","html","css","scss","json","yaml","toml","markdown","bash","sql","graphql","diff"]);
export const createCodeSandboxInput=z.object({
  id,title:z.string().max(2000),source:codeSourceInput,language:codeLanguageInput.default("python"),
  x:z.number().finite(),y:z.number().finite(),size:size.optional(),parent_id:id.nullable().optional(),
  request_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
}).strict();
