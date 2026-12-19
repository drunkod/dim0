export const counts={reads:0,writes:0,deletes:0}
export async function fetchAppletState(){counts.reads++;return undefined}
export async function saveAppletState(){counts.writes++}
export async function deleteAppletState(){counts.deletes++}
