/** Load the checked-out DIM0 Applet sources without changing package resolution on disk. */
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
const applet=resolve(process.env.DIM0_APPLET_SOURCE);
registerHooks({
 resolve(specifier, context, next) {
  const local = specifier.startsWith("@/") ? resolve(applet,"../..",specifier.slice(2)) : specifier;
  try { return next(local,context); }
  catch(e) {
   if(e.code==="ERR_UNSUPPORTED_DIR_IMPORT") return next(local+"/index.ts",context);
   if(e.code==="ERR_MODULE_NOT_FOUND" && (local.startsWith(".") || local.startsWith("/"))) return next(local+".ts",context);
   throw e;
  }
 }
});
