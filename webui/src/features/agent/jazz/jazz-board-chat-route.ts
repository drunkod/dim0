/** Match a board-scoped route, including an invalid target so it can fail
 * closed instead of silently falling through to the newest conversation. */
export function boardChatThreadFromPath(pathname:string,boardId:string):string|null{
  const parts=pathname.replace(/\/$/,"").split("/")
  if(parts.length!==5||parts[1]!=="boards"||parts[2]!==boardId||parts[3]!=="chats"||!parts[4])return null
  return parts[4]
}
