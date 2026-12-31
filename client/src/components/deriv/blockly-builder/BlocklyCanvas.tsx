import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react'
import * as Blockly from 'blockly'
import {
  registerRoyalbotBlocks,
  getRoyalbotBlocklyTheme,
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
  const [initError, setInitError] = useState<string>('')

  useEffect(() => {
    registerRoyalbotBlocks()
    if (!containerRef.current) return

    let ws: Blockly.WorkspaceSvg | null = null
    try {
      ws = Blockly.inject(containerRef.current, {
        toolbox: buildBlocklyToolbox(supportedContracts),
        theme: getRoyalbotBlocklyTheme(),
        renderer: 'zelos',
        readOnly,
        grid: { spacing: 22, length: 2, colour: '#1e293b', snap: true },
        zoom: { controls: false, wheel: true, startScale: 0.9, maxScale: 1.8, minScale: 0.4, scaleSpeed: 1.15 },
        trashcan: !readOnly,
        move: { scrollbars: true, drag: true, wheel: true },
        sounds: false,
      })
      setInitError('')
    } catch (err: any) {
      setInitError(err?.message || 'Erreur lors de l\'initialisation de Google Blockly.')
      return
    }

    if (!ws) return
    const activeWs = ws
    workspaceRef.current = activeWs

    // Load initial workspace state cleanly
    suppressingRef.current = true
    try {
      if (initialJson && initialJson?.blocks?.blocks) {
        Blockly.serialization.workspaces.load(initialJson, activeWs)
      } else if (initialXml && initialXml.trim()) {
        loadXmlIntoWorkspace(activeWs, initialXml)
      } else {
        Blockly.serialization.workspaces.load(createDefaultBlocklyState(), activeWs)
      }
      activeWs.scrollCenter()
    } catch (_) {
      Blockly.serialization.workspaces.load(createDefaultBlocklyState(), activeWs)
    } finally {
      suppressingRef.current = false
    }

    const handleChange = (ev: Blockly.Events.Abstract) => {
      if (suppressingRef.current || ev.isUiEvent) return
      const json = Blockly.serialization.workspaces.save(activeWs)
      const xml = workspaceToXmlString(activeWs)
      if (onWorkspaceChange) onWorkspaceChange(json, xml)

      // Detect selected Deriv symbol changes to dynamically refresh compatible SmartTrader contracts
      const tpBlocks = activeWs.getBlocksByType('rb_trade_parameters', false)
      const sym = tpBlocks?.[0]?.getFieldValue('SYMBOL')
      if (sym && sym !== lastSymbolRef.current) {
        lastSymbolRef.current = sym
        if (onSymbolChange) onSymbolChange(sym)
      }
    }

    activeWs.addChangeListener(handleChange)

    const ro = new ResizeObserver(() => {
      if (workspaceRef.current) Blockly.svgResize(workspaceRef.current)
    })
    ro.observe(containerRef.current)

    return () => {
      ro.disconnect()
      activeWs.removeChangeListener(handleChange)
      activeWs.dispose()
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
      {initError ? (
        <div className="w-full h-full flex items-center justify-center p-6 text-center">
          <div className="max-w-md p-4 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs space-y-2">
            <div className="font-bold text-rose-300">Erreur d'initialisation de l'éditeur Blockly</div>
            <div>{initError}</div>
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="w-full h-full" />
      )}
    </div>
  )
})

export default BlocklyCanvas
