import { DeleteDialog, GearDialog, Info, LibraryDialog, Preferences, Rough, TierDialog, type ToolProps } from './Projects'
import './tools.css'

export function Tools({ws}:ToolProps){
  switch(ws.tool){
    case 'new':case 'rough':return <Rough ws={ws}/>
    case 'library':return <LibraryDialog ws={ws}/>
    case 'info':return <Info ws={ws}/>
    case 'preferences':return <Preferences ws={ws}/>
    case 'gear':return <GearDialog ws={ws}/>
    case 'tier':return <TierDialog ws={ws}/>
    case 'delete':return <DeleteDialog ws={ws}/>
    default:return null
  }
}
