// Small dependency-injection adapter; all business validation remains in model.ts.
interface Shape {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
}
interface Factory {
  createShape(options: { type: string }): Shape
}
interface Create {
  start(event: Event, shape: Shape, context?: { source: Shape }): void
}
interface Entry {
  group?: string
  className: string
  title: string
  action: { click?: (event: Event) => void; dragstart?: (event: Event) => void }
}
class PaletteTools {
  static $inject = ['palette', 'create', 'elementFactory', 'globalConnect', 'handTool']
  constructor(
    palette: { registerProvider(provider: PaletteTools): void },
    private create: Create,
    private factory: Factory,
    private connect: { start(event: Event): void },
    private hand: { activateHand(event: Event): void },
  ) {
    palette.registerProvider(this)
  }
  getPaletteEntries(): Record<string, Entry> {
    const entries: Record<string, Entry> = {}
    for (const [type, icon, title] of [
      ['bpmn:StartEvent', 'start-event-none', '拖拽：开始'],
      ['bpmn:UserTask', 'user-task', '拖拽：用户任务'],
      ['bpmn:EndEvent', 'end-event-none', '拖拽：结束'],
    ]) {
      const start = (event: Event) => this.create.start(event, this.factory.createShape({ type }))
      entries[type] = {
        group: 'model',
        className: 'bpmn-icon-' + icon,
        title,
        action: { click: start, dragstart: start },
      }
    }
    entries.connect = {
      group: 'tools',
      className: 'bpmn-icon-connection-multi',
      title: '连接节点',
      action: { click: event => this.connect.start(event) },
    }
    entries.hand = {
      group: 'tools',
      className: 'bpmn-icon-hand-tool',
      title: '移动画布',
      action: { click: event => this.hand.activateHand(event) },
    }
    return entries
  }
}
class ContextTools {
  static $inject = ['contextPad', 'create', 'elementFactory', 'connect', 'modeling', 'autoPlace']
  constructor(
    contextPad: { registerProvider(provider: ContextTools): void },
    private create: Create,
    private factory: Factory,
    private connect: { start(event: Event, element: Shape): void },
    private modeling: { removeElements(elements: Shape[]): void },
    private autoPlace: { append(source: Shape, shape: Shape): void },
  ) {
    contextPad.registerProvider(this)
  }
  getContextPadEntries(element: Shape): Record<string, Entry> {
    if (
      !['bpmn:StartEvent', 'bpmn:UserTask', 'bpmn:EndEvent', 'bpmn:SequenceFlow'].includes(
        element.type,
      )
    )
      return {}
    const entries: Record<string, Entry> = {
      delete: {
        className: 'bpmn-icon-trash',
        title: '删除',
        action: { click: () => this.modeling.removeElements([element]) },
      },
    }
    if (!['bpmn:EndEvent', 'bpmn:SequenceFlow'].includes(element.type)) {
      entries.connect = {
        className: 'bpmn-icon-connection-multi',
        title: '连接节点',
        action: { click: event => this.connect.start(event, element) },
      }
      entries.append = {
        className: 'bpmn-icon-user-task',
        title: '新增用户任务（点击或拖拽）',
        action: {
          click: () =>
            this.autoPlace.append(element, this.factory.createShape({ type: 'bpmn:UserTask' })),
          dragstart: event =>
            this.create.start(event, this.factory.createShape({ type: 'bpmn:UserTask' }), {
              source: element,
            }),
        },
      }
    }
    return entries
  }
}
class TaskPropertiesCommand {
  static $inject = ['modeling']
  constructor(
    private modeling: {
      updateProperties(element: unknown, values: unknown): void
      updateModdleProperties(element: unknown, object: unknown, values: unknown): void
    },
  ) {}
  preExecute(context: {
    element: unknown
    properties: unknown
    loop?: unknown
    loopProperties?: unknown
  }) {
    this.modeling.updateProperties(context.element, context.properties)
    if (context.loop && context.loopProperties)
      this.modeling.updateModdleProperties(context.element, context.loop, context.loopProperties)
  }
}
class RegisterCommands {
  static $inject = ['commandStack']
  constructor(commandStack: { registerHandler(name: string, handler: unknown): void }) {
    commandStack.registerHandler('twinkle.updateTask', TaskPropertiesCommand)
  }
}
export const designerTools = {
  __init__: ['twinkleCommands'],
  twinkleCommands: ['type', RegisterCommands],
  paletteProvider: ['type', PaletteTools],
  contextPadProvider: ['type', ContextTools],
}
