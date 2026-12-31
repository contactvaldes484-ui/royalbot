import React, { useEffect, useRef, useImperativeHandle, forwardRef } from 'react'
import * as Blockly from 'blockly'
import {
  registerRoyalbotBlocks,
  RoyalbotBlocklyTheme,
  createDefaultBlocklyState,
  workspaceToXmlString,
  loadXmlIntoWorkspace,
} from './registerBlocks'
import { buildBlocklyToolbox } from './toolbox'

export interface BlocklyCanvasHandle {
  getJson: () => any
  getXml: () => string
  loadJson: (state: any) => void
  loadXml: (xml: string) => void
  resetDefault: () => void
  undo: () => void
  redo: () => void
  zoomIn: () => void
  zoomOut: () => void
  center: () => void
  cleanUp: () => void
  resize: () => void
}

interface BlocklyCanvasProps {
  initialJson?: any
  initialXml?: string
  supportedContracts: string[]
  readOnly?: boolean
  onWorkspaceChange?: (json: any, xml: string) => void
  onSymbolChange?: (symbol: string) => void
}

const BlocklyCanvas = forwardRef<BlocklyCanvasHandle, BlocklyCanvasProps>(function BlocklyCanvas(
  { initialJson, initialXml, supportedContracts, readOnly = false, onWorkspaceChange, onSymbolChange },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null)
  const lastSymbolRef = useRef<string>('R_100')
  const suppressingRef = useRef<boolean>(false)

  useEffect(() => {
    registerRoyalbotBlocks()
    if (!containerRef.current) return

    const ws = Blockly.inject(containerRef.current, {
      toolbox: buildBlocklyToolbox(supportedContracts),
      theme: RoyalbotBlocklyTheme,
      renderer: 'zelos',
      readOnly,
      grid: { spacing: 22, length: 2, colour: '#1e293b', snap: true },
      zoom: { controls: false, wheel: true, startScale: 0.9, maxScale: 1.8, minScale: 0.4, scaleSpeed: 1.15 },
      trashcan: !readOnly,
      move: { scrollbars: true, drag: true, wheel: true },
      sounds: false,
    })

    workspaceRef.current = ws

    // Load initial workspace state cleanly
    suppressingRef.current = true
    try {
      if (initialJson && initialJson?.blocks?.blocks) {
        Blockly.serialization.workspaces.load(initialJson, ws)
      } else if (initialXml && initialXml.trim()) {
        loadXmlIntoWorkspace(ws, initialXml)
      } else {
        Blockly.serialization.workspaces.load(createDefaultBlocklyState(), ws)
      }
      ws.scrollCenter()
    } catch (_) {
      Blockly.serialization.workspaces.load(createDefaultBlocklyState(), ws)
    } finally {
      suppressingRef.current = false
    }

    const handleChange = (ev: Blockly.Events.Abstract) => {
      if (suppressingRef.current || ev.isUiEvent) return
      const json = Blockly.serialization.workspaces.save(ws)
      const xml = workspaceToXmlString(ws)
      if (onWorkspaceChange) onWorkspaceChange(json, xml)

      // Detect selected Deriv symbol changes to dynamically refresh compatible SmartTrader contracts
      const tpBlocks = ws.getBlocksByType('rb_trade_parameters', false)
      const sym = tpBlocks?.[0]?.getFieldValue('SYMBOL')
      if (sym && sym !== lastSymbolRef.current) {
        lastSymbolRef.current = sym
        if (onSymbolChange) onSymbolChange(sym)
      }
    }

    ws.addChangeListener(handleChange)

    const ro = new ResizeObserver(() => {
      if (workspaceRef.current) Blockly.svgResize(workspaceRef.current)
    })
    ro.observe(containerRef.current)

    return () => {
      ro.disconnect()
      ws.removeChangeListener(handleChange)
      ws.dispose()
      workspaceRef.current = null
    }
  }, [readOnly])

  // Dynamically update the toolbox whenever Deriv `contracts_for` updates compatible contracts
  useEffect(() => {
    const ws = workspaceRef.current
    if (!ws || readOnly) return
    try {
      ws.updateToolbox(buildBlocklyToolbox(supportedContracts) as any)
    } catch (_) {}
  }, [supportedContracts, readOnly])

  useImperativeHandle(ref, () => ({
    getJson: () => (workspaceRef.current ? Blockly.serialization.workspaces.save(workspaceRef.current) : null),
    getXml: () => (workspaceRef.current ? workspaceToXmlString(workspaceRef.current) : ''),
    loadJson: (state: any) => {
      const ws = workspaceRef.current
      if (!ws) return
      suppressingRef.current = true
      try {
        ws.clear()
        Blockly.serialization.workspaces.load(state || createDefaultBlocklyState(), ws)
        ws.scrollCenter()
      } finally {
        suppressingRef.current = false
      }
    },
    loadXml: (xml: string) => {
      const ws = workspaceRef.current
      if (!ws) return
      suppressingRef.current = true
      try {
        loadXmlIntoWorkspace(ws, xml)
        ws.scrollCenter()
      } finally {
        suppressingRef.current = false
      }
    },
    resetDefault: () => {
      const ws = workspaceRef.current
      if (!ws) return
      suppressingRef.current = true
      try {
        ws.clear()
        Blockly.serialization.workspaces.load(createDefaultBlocklyState(), ws)
        ws.scrollCenter()
      } finally {
        suppressingRef.current = false
      }
    },
    undo: () => workspaceRef.current?.undo(false),
    redo: () => workspaceRef.current?.undo(true),
    zoomIn: () => workspaceRef.current?.zoomCenter(1),
    zoomOut: () => workspaceRef.current?.zoomCenter(-1),
    center: () => workspaceRef.current?.scrollCenter(),
    cleanUp: () => workspaceRef.current?.cleanUp(),
    resize: () => {
      if (workspaceRef.current) Blockly.svgResize(workspaceRef.current)
    },
  }))

  return (
    <div className="relative w-full h-full overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  )
})

export default BlocklyCanvas
