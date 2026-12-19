// Research-only: portable descriptions, not board snapshots. No external dependencies.
const exact = (obj, keys) => obj && typeof obj === 'object' && !Array.isArray(obj) &&
  Object.keys(obj).sort().join('|') === [...keys].sort().join('|') &&
  Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));
const spec = revision => ({format:'dim0.ride-view',schema:1,revision,slot:'selected-ride',
  blocks: revision === 1 ? ['meeting','route'] : ['route','meeting'],
  density:revision === 1 ? 'comfortable' : 'compact'});
// Immutable, closed catalog: revision denotes an exact presentation, not "latest".
export function publish(revision) {
  if(revision !== 1 && revision !== 2) throw Error('unrecognized revision');
  return JSON.stringify(spec(revision));
}
export function readPreset(text) {
  const x = JSON.parse(text), known=spec(x?.revision);
  if (!exact(x,Object.keys(known)) || (x.revision!==1 && x.revision!==2) ||
      x.format!==known.format || x.schema!==1 || x.slot!==known.slot ||
      x.density!==known.density || !Array.isArray(x.blocks) || x.blocks.length!==2 ||
      !x.blocks.every((part,i)=>part===known.blocks[i])) throw Error('unsupported portable preset');
  return Object.freeze({...known,blocks:Object.freeze(known.blocks)});
}
export async function bind(text, target, readBoard) {
  const preset=readPreset(text); // validate first; never load IDs or role from template
  const snapshot=await readBoard(target.board,target.account);
  const rec=snapshot.entities.find(e=>e.id===target.selected);
  if (snapshot.board_id!==target.board || !['owner','member','viewer'].includes(snapshot.role) ||
      !rec || rec.boardId!==target.board || rec.payload?.graphUid!==target.board ||
      rec.payload?.id!==target.selected || rec.kind!=='node' || rec.payload?.type!=='note') throw Error('No matching target ride');
  const raw=rec.payload.content?.markdown, match=typeof raw==='string' && /^Meeting \(UTC\): (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)\n\nMeet: ([^\r\n]+)\n\nRoute: ([^\r\n]+)$/.exec(raw);
  if(!match || match[0]!==raw)throw Error('Unsupported target note');
  const time=new Date(match[1]); if(!Number.isFinite(+time)||time.toISOString()!==match[1].replace('Z','.000Z'))throw Error('Unsupported meeting time');
  const parts={meeting:match[1]+' · '+match[2],route:match[3]};
  return Object.freeze({revision:preset.revision,density:preset.density,view:snapshot.role==='viewer'?'Member':'Organizer',
    id:rec.id,parts:preset.blocks.map(k=>[k,parts[k]])});
}
