import {
  DeleteDialog,
  GearDialog,
  Info,
  LibraryDialog,
  Preferences,
  Rough,
  TierDialog,
  type ToolProps,
} from './Projects'
import { MaterialDialog, YieldDialog } from './Material'
import { TransformDialog } from './Transform'
import { AssistantDialog } from './Assistant'
import { InstructionsDialog } from './Instructions'
import { PathsDialog } from './Paths'
import { TiltDialog } from './Tilt'
import { OptimizerDialog } from './Optimizer'
import { ExportDialog } from './Export'
import { HelpDialog } from './Help'
import './tools.css'

export function Tools({ ws }: ToolProps) {
  switch (ws.tool) {
    case 'new':
    case 'rough':
      return <Rough ws={ws} />
    case 'library':
      return <LibraryDialog ws={ws} />
    case 'info':
      return <Info ws={ws} />
    case 'preferences':
      return <Preferences ws={ws} />
    case 'gear':
      return <GearDialog ws={ws} />
    case 'tier':
      return <TierDialog ws={ws} />
    case 'delete':
      return <DeleteDialog ws={ws} />
    case 'material':
      return <MaterialDialog ws={ws} />
    case 'yield':
      return <YieldDialog ws={ws} />
    case 'transform':
      return <TransformDialog ws={ws} />
    case 'assistant':
      return <AssistantDialog ws={ws} />
    case 'instructions':
      return <InstructionsDialog ws={ws} />
    case 'paths':
      return <PathsDialog ws={ws} />
    case 'tilt':
      return <TiltDialog ws={ws} />
    case 'optimizer':
      return <OptimizerDialog ws={ws} />
    case 'export':
      return <ExportDialog ws={ws} />
    case 'about':
    case 'help':
      return <HelpDialog ws={ws} />
    default:
      return null
  }
}
