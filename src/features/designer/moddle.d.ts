declare module 'bpmn-moddle' {
  export class BpmnModdle {
    constructor(extensions?: Record<string, unknown>)
    fromXML(xml: string): Promise<{ rootElement: import('./model').BpmnElement; warnings: Error[] }>
    toXML(root: unknown, options?: { format?: boolean }): Promise<{ xml: string }>
  }
}
