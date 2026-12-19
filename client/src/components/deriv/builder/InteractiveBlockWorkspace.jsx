import React, { useState, useRef } from 'react'
import {
  Search, ChevronRight, ChevronLeft, Settings, Lock, Plus, Trash2,
  ArrowUp, ArrowDown, Unlink, GripVertical
} from 'lucide-react'
import {
  BLOCK_COLORS, TOOLBOX_TREE, createBlock, cloneBlock, getFlyoutBlocks
} from './blockDefinitions'

// Helpers to immutably update AST nodes by id
function mapBlockInList(list, fn) {
  return (list || []).map((b) => mapBlockRecursive(b, fn)).filter(Boolean)
}

function mapBlockRecursive(blk, fn) {
  if (!blk) return null
  const updated = fn(blk)
  if (!updated) return null
  const nextInputs = {}
  if (updated.inputs) {
    for (const [k, v] of Object.entries(updated.inputs)) {
      nextInputs[k] = v ? mapBlockRecursive(v, fn) : null
    }
  }
  const nextStacks = {}
  if (updated.stacks) {
    for (const [k, s] of Object.entries(updated.stacks)) {
      nextStacks[k] = Array.isArray(s) ? mapBlockInList(s, fn) : []
    }
  }
  return { ...updated, inputs: nextInputs, stacks: nextStacks }
}

function findAndRemoveBlock(ast, targetId) {
  let removed = null
  const strip = (arr) =>
    (arr || []).reduce((acc, blk) => {
      if (blk.id === targetId) {
        removed = blk
        return acc
      }
      const nextInputs = {}
      for (const [k, v] of Object.entries(blk.inputs || {})) {
        if (v?.id === targetId) {
          removed = v
          nextInputs[k] = null
        } else {
          nextInputs[k] = v ? stripNode(v) : null
        }
      }
      const nextStacks = {}
      for (const [k, s] of Object.entries(blk.stacks || {})) {
        nextStacks[k] = strip(s)
      }
      acc.push({ ...blk, inputs: nextInputs, stacks: nextStacks })
      return acc
    }, [])

  const stripNode = (node) => {
    const nextInputs = {}
    for (const [k, v] of Object.entries(node.inputs || {})) {
      if (v?.id === targetId) {
        removed = v
        nextInputs[k] = null
      } else {
        nextInputs[k] = v ? stripNode(v) : null
      }
    }
    const nextStacks = {}
    for (const [k, s] of Object.entries(node.stacks || {})) {
      nextStacks[k] = strip(s)
    }
    return { ...node, inputs: nextInputs, stacks: nextStacks }
  }

  const nextAst = {
    ...ast,
    skills: strip(ast.skills),
    runOnce: strip(ast.runOnce),
    tradeOptions: strip(ast.tradeOptions),
    beforePurchase: strip(ast.beforePurchase),
    duringPurchase: strip(ast.duringPurchase),
    afterPurchase: strip(ast.afterPurchase),
    floatingBlocks: strip(ast.floatingBlocks),
  }
  return { nextAst, removed }
}

function PillSelect({ value, onChange, options, disabled, style }) {
  return (
    <select
      value={value}
      disabled={disabled}
      onMouseDown={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
      style={style}
      className={`rounded-full px-2 py-0.5 text-[11px] font-bold text-slate-900 outline-none ${
        disabled ? 'cursor-not-allowed opacity-85' : 'cursor-pointer'
      }`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-slate-900 text-white">
          {o.label}
        </option>
      ))}
    </select>
  )
}

export default function InteractiveBlockWorkspace({
  ast,
  onChangeAst,
  canEdit,
  zoomLevel,
  collapsedBlocks,
  toolboxOpen,
  onToggleToolbox,
  searchBlock,
  onSearchBlockChange,
}) {
  const [expandedNodes, setExpandedNodes] = useState({ advanced: false, elements: false, el_during: false })
  const [activeCat, setActiveCat] = useState(null)
  const [selectedSlotKey, setSelectedSlotKey] = useState('beforePurchase')
  const [newVarInput, setNewVarInput] = useState('')
  const [showNewVarBox, setShowNewVarBox] = useState(false)
  const [mutatorBlockId, setMutatorBlockId] = useState(null)
  const dragPayloadRef = useRef(null)

  const variablesList = ast?.variables?.length ? ast.variables : ['smartRisk', 'item', 'i']
  const customFunctions = (ast?.floatingBlocks || [])
    .filter((b) => b.type === 'procedures_defnoreturn' || b.type === 'procedures_defreturn')
    .map((b) => ({ name: b.fields?.NAME || 'do something', hasReturn: b.type === 'procedures_defreturn' }))

  const updateBlock = (blockId, updater) => {
    if (!canEdit) return
    const next = {
      ...ast,
      skills: mapBlockInList(ast.skills, (b) => (b.id === blockId ? updater(b) : b)),
      runOnce: mapBlockInList(ast.runOnce, (b) => (b.id === blockId ? updater(b) : b)),
      tradeOptions: mapBlockInList(ast.tradeOptions, (b) => (b.id === blockId ? updater(b) : b)),
      beforePurchase: mapBlockInList(ast.beforePurchase, (b) => (b.id === blockId ? updater(b) : b)),
      duringPurchase: mapBlockInList(ast.duringPurchase, (b) => (b.id === blockId ? updater(b) : b)),
      afterPurchase: mapBlockInList(ast.afterPurchase, (b) => (b.id === blockId ? updater(b) : b)),
      floatingBlocks: mapBlockInList(ast.floatingBlocks, (b) => (b.id === blockId ? updater(b) : b)),
    }
    onChangeAst(next)
  }

  const updateBlockField = (blockId, key, val) =>
    updateBlock(blockId, (b) => ({ ...b, fields: { ...(b.fields || {}), [key]: val } }))

  const deleteBlock = (blockId) => {
    if (!canEdit) return
    const { nextAst } = findAndRemoveBlock(ast, blockId)
    onChangeAst(nextAst)
  }

  const getDraggedBlock = () => {
    const p = dragPayloadRef.current
    if (!p) return null
    if (p.source === 'flyout') {
      return { block: createBlock(p.type, p.overrides), fromAst: false }
    }
    if (p.source === 'workspace') {
      return { blockId: p.blockId, kind: p.kind, fromAst: true }
    }
    return null
  }

  const dropIntoValueSocket = (parentId, inputKey) => {
    if (!canEdit) return
    const dragged = getDraggedBlock()
    dragPayloadRef.current = null
    if (!dragged) return

    let workingAst = ast
    let node = dragged.block
    if (dragged.fromAst) {
      if (dragged.blockId === parentId) return
      const res = findAndRemoveBlock(ast, dragged.blockId)
      if (!res.removed) return
      workingAst = res.nextAst
      node = res.removed
    }
    if (node.kind !== 'value') return

    const attach = (b) => (b.id === parentId ? { ...b, inputs: { ...(b.inputs || {}), [inputKey]: node } } : b)
    onChangeAst({
      ...workingAst,
      runOnce: mapBlockInList(workingAst.runOnce, attach),
      tradeOptions: mapBlockInList(workingAst.tradeOptions, attach),
      beforePurchase: mapBlockInList(workingAst.beforePurchase, attach),
      duringPurchase: mapBlockInList(workingAst.duringPurchase, attach),
      afterPurchase: mapBlockInList(workingAst.afterPurchase, attach),
      floatingBlocks: mapBlockInList(workingAst.floatingBlocks, attach),
    })
  }

  const dropIntoRootStack = (stackKey, insertIdx = null) => {
    if (!canEdit) return
    const dragged = getDraggedBlock()
    dragPayloadRef.current = null
    if (!dragged) return

    let workingAst = ast
    let node = dragged.block
    if (dragged.fromAst) {
      const res = findAndRemoveBlock(ast, dragged.blockId)
      if (!res.removed) return
      workingAst = res.nextAst
      node = res.removed
    }
    if (stackKey === 'skills') {
      if (node.kind !== 'skill') return
      const exists = (workingAst.skills || []).some((s) => s.type === node.type)
      if (exists) return
      onChangeAst({ ...workingAst, skills: [...(workingAst.skills || []), node] })
      return
    }
    if (stackKey === 'floatingBlocks') {
      onChangeAst({ ...workingAst, floatingBlocks: [...(workingAst.floatingBlocks || []), node] })
      return
    }
    if (node.kind !== 'statement') return
    const arr = [...(workingAst[stackKey] || [])]
    if (insertIdx === null || insertIdx >= arr.length) arr.push(node)
    else arr.splice(Math.max(0, insertIdx), 0, node)
    onChangeAst({ ...workingAst, [stackKey]: arr })
  }

  const dropIntoBlockStack = (parentId, subStackKey) => {
    if (!canEdit) return
    const dragged = getDraggedBlock()
    dragPayloadRef.current = null
    if (!dragged) return

    let workingAst = ast
    let node = dragged.block
    if (dragged.fromAst) {
      if (dragged.blockId === parentId) return
      const res = findAndRemoveBlock(ast, dragged.blockId)
      if (!res.removed) return
      workingAst = res.nextAst
      node = res.removed
    }
    if (node.kind !== 'statement') return
    const attach = (b) => {
      if (b.id !== parentId) return b
      const cur = Array.isArray(b.stacks?.[subStackKey]) ? b.stacks[subStackKey] : []
      return { ...b, stacks: { ...(b.stacks || {}), [subStackKey]: [...cur, node] } }
    }
    onChangeAst({
      ...workingAst,
      runOnce: mapBlockInList(workingAst.runOnce, attach),
      tradeOptions: mapBlockInList(workingAst.tradeOptions, attach),
      beforePurchase: mapBlockInList(workingAst.beforePurchase, attach),
      duringPurchase: mapBlockInList(workingAst.duringPurchase, attach),
      afterPurchase: mapBlockInList(workingAst.afterPurchase, attach),
      floatingBlocks: mapBlockInList(workingAst.floatingBlocks, attach),
    })
  }

  const quickInsertFromFlyout = (item) => {
    if (!canEdit) return
    const node = createBlock(item.type, item.overrides)
    if (node.kind === 'floating') {
      onChangeAst({ ...ast, floatingBlocks: [...(ast.floatingBlocks || []), node] })
      return
    }
    if (node.kind === 'skill') {
      if (!(ast.skills || []).some((s) => s.type === node.type)) {
        onChangeAst({ ...ast, skills: [...(ast.skills || []), node] })
      }
      return
    }
    if (node.kind === 'statement') {
      if (['form_field', 'form_separator', 'form_text', 'form_alert'].includes(node.type)) {
        const hasFormContainer = (ast.floatingBlocks || []).some((b) => b.type === 'form_builder_container')
        if (hasFormContainer) {
          onChangeAst({
            ...ast,
            floatingBlocks: (ast.floatingBlocks || []).map((b) =>
              b.type === 'form_builder_container'
                ? { ...b, stacks: { ...(b.stacks || {}), FIELDS: [...(b.stacks?.FIELDS || []), node] } }
                : b
            ),
          })
          return
        }
      }
      const target = ['runOnce', 'tradeOptions', 'beforePurchase', 'duringPurchase', 'afterPurchase'].includes(selectedSlotKey)
        ? selectedSlotKey
        : 'beforePurchase'
      onChangeAst({ ...ast, [target]: [...(ast[target] || []), node] })
    } else {
      // Wrap value expression nicely into print/variable set if clicked directly
      const wrapped = createBlock('variables_set', { VAR: variablesList[1] || 'item', VALUE: node })
      const target = ['runOnce', 'tradeOptions', 'beforePurchase', 'duringPurchase', 'afterPurchase'].includes(selectedSlotKey)
        ? selectedSlotKey
        : 'beforePurchase'
      onChangeAst({ ...ast, [target]: [...(ast[target] || []), wrapped] })
    }
  }

  const moveBlockInRoot = (stackKey, idx, dir) => {
    if (!canEdit) return
    const arr = [...(ast[stackKey] || [])]
    const target = idx + dir
    if (target < 0 || target >= arr.length) return
    const [el] = arr.splice(idx, 1)
    arr.splice(target, 0, el)
    onChangeAst({ ...ast, [stackKey]: arr })
  }

  // Value socket component (accepts drag-and-drop of value blocks)
  const ValueSocket = ({ parentId, inputKey, valueBlock, placeholder = '' }) => {
    const [over, setOver] = useState(false)
    if (valueBlock) {
      return (
        <div
          className={`inline-flex items-center rounded transition ${over ? 'ring-2 ring-amber-300' : ''}`}
          onDragOver={(e) => {
            if (!canEdit) return
            e.preventDefault()
            e.stopPropagation()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setOver(false)
            dropIntoValueSocket(parentId, inputKey)
          }}
        >
          {renderBlockNode(valueBlock, { isNestedValue: true })}
        </div>
      )
    }

    return (
      <div
        onDragOver={(e) => {
          if (!canEdit) return
          e.preventDefault()
          e.stopPropagation()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOver(false)
          dropIntoValueSocket(parentId, inputKey)
        }}
        title={canEdit ? 'Glissez un bloc valeur ici' : ''}
        className={`inline-flex items-center justify-center min-w-[26px] h-[22px] px-1.5 rounded bg-white/95 border border-slate-300 shadow-inner text-[10px] text-slate-400 font-mono transition ${
          over ? 'ring-2 ring-amber-400 bg-amber-50 scale-105' : ''
        }`}
      >
        {placeholder || ' '}
      </div>
    )
  }

  // Statement Stack Dropzone
  const StackDropzone = ({ blocks, onDropBlock, rootKey = null, parentId = null, subKey = null, emptyLabel = 'Drop blocks here' }) => {
    const [over, setOver] = useState(false)
    return (
      <div
        onDragOver={(e) => {
          if (!canEdit) return
          e.preventDefault()
          e.stopPropagation()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOver(false)
          onDropBlock()
        }}
        className={`rounded-lg transition space-y-1 p-1.5 min-h-[34px] ${
          over ? 'bg-amber-400/20 ring-2 ring-amber-400' : 'bg-[#e9edf2]/90'
        }`}
      >
        {(blocks || []).length === 0 ? (
          <div className="text-[10px] text-slate-400 italic px-2 py-1">{emptyLabel}</div>
        ) : (
          blocks.map((blk, idx) => (
            <div key={blk.id} className="group/row flex items-start gap-1">
              <div className="flex-1">{renderBlockNode(blk)}</div>
              {canEdit && rootKey && (
                <div className="opacity-0 group-hover/row:opacity-100 flex items-center gap-0.5 pt-1 transition">
                  <button type="button" onClick={() => moveBlockInRoot(rootKey, idx, -1)} className="p-0.5 rounded bg-white border text-slate-500 hover:text-slate-900 cursor-pointer">
                    <ArrowUp className="w-2.5 h-2.5" />
                  </button>
                  <button type="button" onClick={() => moveBlockInRoot(rootKey, idx, 1)} className="p-0.5 rounded bg-white border text-slate-500 hover:text-slate-900 cursor-pointer">
                    <ArrowDown className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    )
  }

  // Recursive visual block renderer matching exact screenshots 1-15
  function renderBlockNode(blk, opts = {}) {
    if (!blk) return null
    const theme = BLOCK_COLORS[blk.colorGroup] || BLOCK_COLORS.logic
    const f = blk.fields || {}
    const inp = blk.inputs || {}
    const st = blk.stacks || {}
    const varOpts = variablesList.map((v) => ({ value: v, label: v }))

    const shellProps = {
      draggable: canEdit && !opts.isFlyout,
      onDragStart: (e) => {
        if (!canEdit || opts.isFlyout) return
        e.stopPropagation()
        dragPayloadRef.current = { source: 'workspace', blockId: blk.id, kind: blk.kind }
      },
      style: { backgroundColor: theme.bg, borderColor: theme.border, color: theme.text },
    }

    const RemoveBtn = () =>
      canEdit && !opts.isFlyout ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            deleteBlock(blk.id)
          }}
          title="Retirer ce bloc"
          className="ml-1.5 w-4 h-4 rounded-full bg-black/25 hover:bg-rose-600 text-white/80 hover:text-white inline-flex items-center justify-center text-[10px] shrink-0 cursor-pointer"
        >
          {opts.isNestedValue ? <Unlink className="w-2.5 h-2.5" /> : '×'}
        </button>
      ) : null

    const MutatorBtn = ({ children }) => (
      <div className="relative inline-flex items-center">
        <button
          type="button"
          disabled={!canEdit || opts.isFlyout}
          onClick={(e) => {
            e.stopPropagation()
            setMutatorBlockId((prev) => (prev === blk.id ? null : blk.id))
          }}
          className="w-4 h-4 rounded bg-blue-900/60 hover:bg-blue-950 text-white inline-flex items-center justify-center cursor-pointer mr-1"
        >
          <Settings className="w-2.5 h-2.5" />
        </button>
        {mutatorBlockId === blk.id && canEdit && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute left-0 top-6 z-40 w-44 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 p-2.5 text-[11px] space-y-2"
          >
            {children}
            <button type="button" onClick={() => setMutatorBlockId(null)} className="w-full py-1 rounded bg-slate-900 text-white font-bold text-[10px] cursor-pointer">
              OK
            </button>
          </div>
        )}
      </div>
    )

    switch (blk.type) {
      // ── LOGIC ──
      case 'controls_if':
        return (
          <div {...shellProps} className="rounded-lg border shadow-sm text-[11px] overflow-visible">
            <div className="px-2.5 py-1.5 flex items-center gap-1.5 flex-wrap">
              <MutatorBtn>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={Boolean(f.hasElseIf)} onChange={(e) => updateBlockField(blk.id, 'hasElseIf', e.target.checked)} />
                  <span>else if</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={Boolean(f.hasElse)} onChange={(e) => updateBlockField(blk.id, 'hasElse', e.target.checked)} />
                  <span>else</span>
                </label>
              </MutatorBtn>
              <span className="font-bold">if</span>
              <ValueSocket parentId={blk.id} inputKey="IF0" valueBlock={inp.IF0} />
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-stretch pl-2 pb-1">
              <span className="w-9 font-bold py-2 text-[11px]">do</span>
              <div className="flex-1">
                <StackDropzone blocks={st.DO0} parentId={blk.id} subKey="DO0" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO0')} />
              </div>
            </div>
            {f.hasElseIf && (
              <>
                <div className="px-2.5 py-1 flex items-center gap-1.5 border-t border-white/15">
                  <span className="font-bold">else if</span>
                  <ValueSocket parentId={blk.id} inputKey="ELSEIF0" valueBlock={inp.ELSEIF0} />
                </div>
                <div className="flex items-stretch pl-2 pb-1">
                  <span className="w-9 font-bold py-2 text-[11px]">do</span>
                  <div className="flex-1">
                    <StackDropzone blocks={st.DO_ELSEIF0} parentId={blk.id} subKey="DO_ELSEIF0" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO_ELSEIF0')} />
                  </div>
                </div>
              </>
            )}
            {f.hasElse && (
              <div className="flex items-stretch pl-2 pb-1.5 border-t border-white/15 pt-1">
                <span className="w-9 font-bold py-2 text-[11px]">else</span>
                <div className="flex-1">
                  <StackDropzone blocks={st.ELSE} parentId={blk.id} subKey="ELSE" onDropBlock={() => dropIntoBlockStack(blk.id, 'ELSE')} />
                </div>
              </div>
            )}
          </div>
        )

      case 'logic_compare':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] shadow-xs">
            <ValueSocket parentId={blk.id} inputKey="A" valueBlock={inp.A} />
            <PillSelect
              value={f.OP || 'EQ'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'OP', v)}
              options={[
                { value: 'EQ', label: '=' },
                { value: 'NEQ', label: '≠' },
                { value: 'LT', label: '<' },
                { value: 'LTE', label: '≤' },
                { value: 'GT', label: '>' },
                { value: 'GTE', label: '≥' },
              ]}
            />
            <ValueSocket parentId={blk.id} inputKey="B" valueBlock={inp.B} />
            <RemoveBtn />
          </div>
        )

      case 'logic_operation':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] shadow-xs">
            <ValueSocket parentId={blk.id} inputKey="A" valueBlock={inp.A} />
            <PillSelect
              value={f.OP || 'AND'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'OP', v)}
              options={[{ value: 'AND', label: 'and' }, { value: 'OR', label: 'or' }]}
            />
            <ValueSocket parentId={blk.id} inputKey="B" valueBlock={inp.B} />
            <RemoveBtn />
          </div>
        )

      case 'logic_negate':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <span className="font-bold">not</span>
            <ValueSocket parentId={blk.id} inputKey="BOOL" valueBlock={inp.BOOL} />
            <RemoveBtn />
          </div>
        )

      case 'logic_boolean':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px]">
            <PillSelect
              value={f.BOOL || 'TRUE'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'BOOL', v)}
              options={[{ value: 'TRUE', label: 'true' }, { value: 'FALSE', label: 'false' }]}
            />
            <RemoveBtn />
          </div>
        )

      case 'logic_null':
        return (
          <div {...shellProps} className="inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-bold">
            <span>null</span>
            <RemoveBtn />
          </div>
        )

      case 'logic_ternary':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1 px-2.5 py-1.5 rounded border text-[11px]">
            <div className="flex items-center gap-2"><span className="w-12 font-bold">test</span><ValueSocket parentId={blk.id} inputKey="IF" valueBlock={inp.IF} /><RemoveBtn /></div>
            <div className="flex items-center gap-2"><span className="w-12 font-bold">if true</span><ValueSocket parentId={blk.id} inputKey="THEN" valueBlock={inp.THEN} /></div>
            <div className="flex items-center gap-2"><span className="w-12 font-bold">if false</span><ValueSocket parentId={blk.id} inputKey="ELSE" valueBlock={inp.ELSE} /></div>
          </div>
        )

      // ── MATH ──
      case 'math_number':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px]">
            <input
              type="number"
              step="any"
              disabled={!canEdit || opts.isFlyout}
              onMouseDown={(e) => e.stopPropagation()}
              value={f.NUM ?? 0}
              onChange={(e) => updateBlockField(blk.id, 'NUM', e.target.value)}
              className="w-12 px-1 py-0.5 rounded bg-white/90 text-slate-900 font-mono font-bold text-center text-[11px] outline-none"
            />
            <RemoveBtn />
          </div>
        )

      case 'math_arithmetic':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <ValueSocket parentId={blk.id} inputKey="A" valueBlock={inp.A} />
            <PillSelect
              value={f.OP || 'ADD'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'OP', v)}
              options={[
                { value: 'ADD', label: '+' },
                { value: 'MINUS', label: '-' },
                { value: 'MULTIPLY', label: '×' },
                { value: 'DIVIDE', label: '÷' },
                { value: 'POWER', label: '^' },
              ]}
            />
            <ValueSocket parentId={blk.id} inputKey="B" valueBlock={inp.B} />
            <RemoveBtn />
          </div>
        )

      case 'math_single':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <PillSelect
              value={f.OP || 'ROOT'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'OP', v)}
              options={[
                { value: 'ROOT', label: 'square root' },
                { value: 'ABS', label: 'abs' },
                { value: 'NEG', label: '-' },
                { value: 'LN', label: 'ln' },
                { value: 'LOG10', label: 'log10' },
                { value: 'EXP', label: 'e^' },
                { value: 'POW10', label: '10^' },
              ]}
            />
            <ValueSocket parentId={blk.id} inputKey="NUM" valueBlock={inp.NUM} />
            <RemoveBtn />
          </div>
        )

      case 'math_trig':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <PillSelect
              value={f.OP || 'SIN'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'OP', v)}
              options={[
                { value: 'SIN', label: 'sin' },
                { value: 'COS', label: 'cos' },
                { value: 'TAN', label: 'tan' },
                { value: 'ASIN', label: 'asin' },
                { value: 'ACOS', label: 'acos' },
                { value: 'ATAN', label: 'atan' },
              ]}
            />
            <ValueSocket parentId={blk.id} inputKey="NUM" valueBlock={inp.NUM} />
            <RemoveBtn />
          </div>
        )

      case 'math_constant':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px]">
            <PillSelect
              value={f.CONSTANT || 'PI'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'CONSTANT', v)}
              options={[
                { value: 'PI', label: 'π' },
                { value: 'E', label: 'e' },
                { value: 'GOLDEN_RATIO', label: 'φ' },
                { value: 'SQRT2', label: 'sqrt(2)' },
                { value: 'SQRT1_2', label: 'sqrt(½)' },
                { value: 'INFINITY', label: '∞' },
              ]}
            />
            <RemoveBtn />
          </div>
        )

      case 'math_number_property':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <ValueSocket parentId={blk.id} inputKey="NUMBER_TO_CHECK" valueBlock={inp.NUMBER_TO_CHECK} />
            <span className="font-semibold">is</span>
            <PillSelect
              value={f.PROPERTY || 'EVEN'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'PROPERTY', v)}
              options={[
                { value: 'EVEN', label: 'even' },
                { value: 'ODD', label: 'odd' },
                { value: 'PRIME', label: 'prime' },
                { value: 'WHOLE', label: 'whole' },
                { value: 'POSITIVE', label: 'positive' },
                { value: 'NEGATIVE', label: 'negative' },
                { value: 'DIVISIBLE_BY', label: 'divisible by' },
              ]}
            />
            {f.PROPERTY === 'DIVISIBLE_BY' && <ValueSocket parentId={blk.id} inputKey="DIVISOR" valueBlock={inp.DIVISOR} />}
            <RemoveBtn />
          </div>
        )

      case 'math_round':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <PillSelect
              value={f.OP || 'ROUND'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'OP', v)}
              options={[{ value: 'ROUND', label: 'round' }, { value: 'ROUNDUP', label: 'round up' }, { value: 'ROUNDDOWN', label: 'round down' }]}
            />
            <ValueSocket parentId={blk.id} inputKey="NUM" valueBlock={inp.NUM} />
            <RemoveBtn />
          </div>
        )

      case 'math_on_list':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <PillSelect
              value={f.OP || 'SUM'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'OP', v)}
              options={[
                { value: 'SUM', label: 'sum' }, { value: 'MIN', label: 'min' }, { value: 'MAX', label: 'max' },
                { value: 'AVERAGE', label: 'average' }, { value: 'MEDIAN', label: 'median' },
                { value: 'STD_DEV', label: 'std dev' }, { value: 'RANDOM', label: 'random item' },
              ]}
            />
            <span>of list</span>
            <ValueSocket parentId={blk.id} inputKey="LIST" valueBlock={inp.LIST} />
            <RemoveBtn />
          </div>
        )

      case 'math_modulo':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <span>remainder of</span>
            <ValueSocket parentId={blk.id} inputKey="DIVIDEND" valueBlock={inp.DIVIDEND} />
            <span>÷</span>
            <ValueSocket parentId={blk.id} inputKey="DIVISOR" valueBlock={inp.DIVISOR} />
            <RemoveBtn />
          </div>
        )

      case 'math_constrain':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] flex-wrap">
            <span>constrain</span><ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} />
            <span>low</span><ValueSocket parentId={blk.id} inputKey="LOW" valueBlock={inp.LOW} />
            <span>high</span><ValueSocket parentId={blk.id} inputKey="HIGH" valueBlock={inp.HIGH} />
            <RemoveBtn />
          </div>
        )

      case 'math_random_int':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2 py-1 rounded border text-[11px]">
            <span>random integer from</span><ValueSocket parentId={blk.id} inputKey="FROM" valueBlock={inp.FROM} />
            <span>to</span><ValueSocket parentId={blk.id} inputKey="TO" valueBlock={inp.TO} />
            <RemoveBtn />
          </div>
        )

      case 'math_random_float':
        return <div {...shellProps} className="inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-semibold"><span>random fraction</span><RemoveBtn /></div>

      // ── TEXT ──
      case 'text':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px]">
            <span className="font-bold">“</span>
            <input
              type="text"
              disabled={!canEdit || opts.isFlyout}
              onMouseDown={(e) => e.stopPropagation()}
              value={f.TEXT ?? ''}
              onChange={(e) => updateBlockField(blk.id, 'TEXT', e.target.value)}
              className="w-24 px-1.5 py-0.5 rounded bg-white/90 text-slate-900 font-semibold text-[11px] outline-none"
            />
            <span className="font-bold">”</span>
            <RemoveBtn />
          </div>
        )

      case 'text_join':
      case 'lists_create_with': {
        const count = Number(f.ITEM_COUNT || (blk.type === 'lists_create_with' ? 3 : 2))
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1 px-2.5 py-1.5 rounded border text-[11px]">
            <div className="flex items-center gap-1.5 font-bold">
              <MutatorBtn>
                <div className="font-bold">Items: {count}</div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => updateBlockField(blk.id, 'ITEM_COUNT', Math.min(8, count + 1))} className="px-2 py-0.5 rounded bg-emerald-600 text-white cursor-pointer">+ Add</button>
                  <button type="button" onClick={() => updateBlockField(blk.id, 'ITEM_COUNT', Math.max(1, count - 1))} className="px-2 py-0.5 rounded bg-rose-600 text-white cursor-pointer">- Remove</button>
                </div>
              </MutatorBtn>
              <span>{blk.type === 'text_join' ? 'create text with' : 'create list with'}</span>
              <RemoveBtn />
            </div>
            {Array.from({ length: count }).map((_, k) => (
              <div key={k} className="flex justify-end pl-6">
                <ValueSocket parentId={blk.id} inputKey={`ADD${k}`} valueBlock={inp[`ADD${k}`]} />
              </div>
            ))}
          </div>
        )
      }

      case 'text_append':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border-2 border-amber-400 text-[11px]">
            <span>to</span>
            <PillSelect value={f.VAR || 'item'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
            <span>append text</span>
            <ValueSocket parentId={blk.id} inputKey="TEXT" valueBlock={inp.TEXT} />
            <RemoveBtn />
          </div>
        )

      case 'text_length':
      case 'lists_length':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]"><span>length of</span><ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} /><RemoveBtn /></div>

      case 'text_isEmpty':
      case 'lists_isEmpty':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]"><ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} /><span>is empty</span><RemoveBtn /></div>

      case 'text_indexOf':
      case 'lists_indexOf':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>{blk.type === 'text_indexOf' ? 'in text' : 'in list'}</span>
            <ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} />
            <span>find</span>
            <PillSelect value={f.END || 'FIRST'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'END', v)} options={[{ value: 'FIRST', label: 'first' }, { value: 'LAST', label: 'last' }]} />
            <span>occurrence of {blk.type === 'text_indexOf' ? 'text' : 'item'}</span>
            <ValueSocket parentId={blk.id} inputKey="FIND" valueBlock={inp.FIND} />
            <RemoveBtn />
          </div>
        )

      case 'text_charAt':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>in text</span><ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} /><span>get</span>
            <PillSelect value={f.WHERE || 'FROM_START'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'WHERE', v)} options={[{ value: 'FROM_START', label: 'letter #' }, { value: 'FROM_END', label: 'letter # from end' }, { value: 'FIRST', label: 'first letter' }, { value: 'LAST', label: 'last letter' }, { value: 'RANDOM', label: 'random letter' }]} />
            {['FROM_START', 'FROM_END'].includes(f.WHERE || 'FROM_START') && <ValueSocket parentId={blk.id} inputKey="AT" valueBlock={inp.AT} />}
            <RemoveBtn />
          </div>
        )

      case 'text_getSubstring':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>in text</span><ValueSocket parentId={blk.id} inputKey="STRING" valueBlock={inp.STRING} /><span>get substring from</span>
            <PillSelect value={f.WHERE1 || 'FROM_START'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'WHERE1', v)} options={[{ value: 'FROM_START', label: 'letter #' }, { value: 'FROM_END', label: 'from end #' }, { value: 'FIRST', label: 'first' }]} />
            <ValueSocket parentId={blk.id} inputKey="AT1" valueBlock={inp.AT1} /><span>to</span>
            <PillSelect value={f.WHERE2 || 'FROM_START'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'WHERE2', v)} options={[{ value: 'FROM_START', label: 'letter #' }, { value: 'FROM_END', label: 'from end #' }, { value: 'LAST', label: 'last' }]} />
            <ValueSocket parentId={blk.id} inputKey="AT2" valueBlock={inp.AT2} />
            <RemoveBtn />
          </div>
        )

      case 'text_changeCase':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]">
            <span>to</span>
            <PillSelect value={f.CASE || 'UPPERCASE'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'CASE', v)} options={[{ value: 'UPPERCASE', label: 'UPPER CASE' }, { value: 'LOWERCASE', label: 'lower case' }, { value: 'TITLECASE', label: 'Title Case' }]} />
            <ValueSocket parentId={blk.id} inputKey="TEXT" valueBlock={inp.TEXT} />
            <RemoveBtn />
          </div>
        )

      case 'text_print':
        return <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1 rounded border text-[11px] font-semibold"><span>print</span><ValueSocket parentId={blk.id} inputKey="TEXT" valueBlock={inp.TEXT} /><RemoveBtn /></div>

      case 'notify':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-3 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Notify</span>
            <PillSelect value={f.NOTIFICATION_TYPE || 'yellow'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'NOTIFICATION_TYPE', v)} options={[{ value: 'yellow', label: 'yellow' }, { value: 'green', label: 'green' }, { value: 'red', label: 'red' }, { value: 'blue', label: 'blue' }]} />
            <span>with sound:</span>
            <PillSelect value={f.NOTIFICATION_SOUND || 'Silent'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'NOTIFICATION_SOUND', v)} options={[{ value: 'Silent', label: 'Silent' }, { value: 'Announcement', label: 'Announcement' }, { value: 'Earned money', label: 'Earned money' }]} />
            <ValueSocket parentId={blk.id} inputKey="MESSAGE" valueBlock={inp.MESSAGE} />
            <RemoveBtn />
          </div>
        )

      // ── LISTS (EXTRA) ──
      case 'lists_repeat':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap"><span>create list with item</span><ValueSocket parentId={blk.id} inputKey="ITEM" valueBlock={inp.ITEM} /><span>repeated</span><ValueSocket parentId={blk.id} inputKey="NUM" valueBlock={inp.NUM} /><span>times</span><RemoveBtn /></div>

      case 'lists_getIndex':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>in list</span><ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} />
            <PillSelect value={f.MODE || 'GET'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'MODE', v)} options={[{ value: 'GET', label: 'get' }, { value: 'GET_REMOVE', label: 'get and remove' }, { value: 'REMOVE', label: 'remove' }]} />
            <PillSelect value={f.WHERE || 'FROM_START'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'WHERE', v)} options={[{ value: 'FROM_START', label: '#' }, { value: 'FROM_END', label: '# from end' }, { value: 'FIRST', label: 'first' }, { value: 'LAST', label: 'last' }, { value: 'RANDOM', label: 'random' }]} />
            {['FROM_START', 'FROM_END'].includes(f.WHERE || 'FROM_START') && <ValueSocket parentId={blk.id} inputKey="AT" valueBlock={inp.AT} />}
            <RemoveBtn />
          </div>
        )

      case 'lists_setIndex':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>in list</span><ValueSocket parentId={blk.id} inputKey="LIST" valueBlock={inp.LIST} />
            <PillSelect value={f.MODE || 'SET'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'MODE', v)} options={[{ value: 'SET', label: 'set' }, { value: 'INSERT', label: 'insert at' }]} />
            <PillSelect value={f.WHERE || 'FROM_START'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'WHERE', v)} options={[{ value: 'FROM_START', label: '#' }, { value: 'FROM_END', label: '# from end' }, { value: 'FIRST', label: 'first' }, { value: 'LAST', label: 'last' }]} />
            {['FROM_START', 'FROM_END'].includes(f.WHERE || 'FROM_START') && <ValueSocket parentId={blk.id} inputKey="AT" valueBlock={inp.AT} />}
            <span>as</span><ValueSocket parentId={blk.id} inputKey="TO" valueBlock={inp.TO} />
            <RemoveBtn />
          </div>
        )

      case 'lists_getSublist':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>in list</span><ValueSocket parentId={blk.id} inputKey="LIST" valueBlock={inp.LIST} /><span>get sub-list from</span>
            <PillSelect value={f.WHERE1 || 'FROM_START'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'WHERE1', v)} options={[{ value: 'FROM_START', label: '#' }, { value: 'FIRST', label: 'first' }]} />
            <ValueSocket parentId={blk.id} inputKey="AT1" valueBlock={inp.AT1} /><span>to</span>
            <PillSelect value={f.WHERE2 || 'FROM_START'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'WHERE2', v)} options={[{ value: 'FROM_START', label: '#' }, { value: 'LAST', label: 'last' }]} />
            <ValueSocket parentId={blk.id} inputKey="AT2" valueBlock={inp.AT2} />
            <RemoveBtn />
          </div>
        )

      case 'lists_sort':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]">
            <span>sort</span>
            <PillSelect value={f.TYPE || 'NUMERIC'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'TYPE', v)} options={[{ value: 'NUMERIC', label: 'numeric' }, { value: 'TEXT', label: 'alphabetic' }]} />
            <PillSelect value={f.DIRECTION || '1'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'DIRECTION', v)} options={[{ value: '1', label: 'ascending' }, { value: '-1', label: 'descending' }]} />
            <ValueSocket parentId={blk.id} inputKey="LIST" valueBlock={inp.LIST} />
            <RemoveBtn />
          </div>
        )

      case 'lists_split':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <PillSelect value={f.MODE || 'SPLIT'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'MODE', v)} options={[{ value: 'SPLIT', label: 'make list from text' }, { value: 'JOIN', label: 'make text from list' }]} />
            <ValueSocket parentId={blk.id} inputKey="INPUT" valueBlock={inp.INPUT} /><span>with delimiter</span><ValueSocket parentId={blk.id} inputKey="DELIM" valueBlock={inp.DELIM} />
            <RemoveBtn />
          </div>
        )

      // ── VARIABLES ──
      case 'variables_set':
        return (
          <div {...shellProps} className="flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] flex-wrap">
            <span className="font-semibold">set</span>
            <PillSelect value={f.VAR || 'smartRisk'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
            <span className="font-semibold">to</span>
            <ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} />
            <div className="ml-auto"><RemoveBtn /></div>
          </div>
        )

      case 'math_change':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-[11px]">
            <span>change</span>
            <PillSelect value={f.VAR || 'item'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
            <span>by</span>
            <ValueSocket parentId={blk.id} inputKey="DELTA" valueBlock={inp.DELTA} />
            <RemoveBtn />
          </div>
        )

      case 'variables_get':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px]">
            <PillSelect value={f.VAR || 'smartRisk'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
            <RemoveBtn />
          </div>
        )

      // ── FUNCTIONS ──
      case 'procedures_defnoreturn':
      case 'procedures_defreturn':
        return (
          <div {...shellProps} className="rounded-lg border shadow-md text-[11px] min-w-[270px]">
            <div className="px-3 py-1.5 flex items-center gap-2">
              <MutatorBtn>
                <div className="font-bold">Parameters (comma-sep)</div>
                <input
                  type="text"
                  value={f.PARAMS || ''}
                  onChange={(e) => updateBlockField(blk.id, 'PARAMS', e.target.value)}
                  placeholder="x, y"
                  className="w-full px-2 py-1 border rounded text-xs"
                />
              </MutatorBtn>
              <span className="font-bold">to</span>
              <input
                type="text"
                disabled={!canEdit || opts.isFlyout}
                value={f.NAME || 'do something'}
                onChange={(e) => updateBlockField(blk.id, 'NAME', e.target.value)}
                className="px-2 py-0.5 rounded bg-white/90 text-slate-900 font-bold text-[11px] w-32 outline-none"
              />
              {f.PARAMS && <span className="text-[10px] text-purple-200">with: {f.PARAMS}</span>}
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="px-2 pb-1.5">
              <StackDropzone blocks={st.STACK} parentId={blk.id} subKey="STACK" onDropBlock={() => dropIntoBlockStack(blk.id, 'STACK')} />
            </div>
            {blk.type === 'procedures_defreturn' && (
              <div className="px-3 py-1.5 border-t border-white/20 flex items-center justify-end gap-2">
                <span className="font-bold">return</span>
                <ValueSocket parentId={blk.id} inputKey="RETURN" valueBlock={inp.RETURN} />
              </div>
            )}
          </div>
        )

      case 'procedures_ifreturn':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]">
            <span className="font-bold">if</span><ValueSocket parentId={blk.id} inputKey="CONDITION" valueBlock={inp.CONDITION} />
            <span className="font-bold">return</span><ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} />
            <RemoveBtn />
          </div>
        )

      case 'procedures_call':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]">
            <span className="font-bold">{f.NAME || 'do something'}</span>
            <ValueSocket parentId={blk.id} inputKey="ARG0" valueBlock={inp.ARG0} placeholder="arg" />
            <RemoveBtn />
          </div>
        )

      // ── LOOPS ──
      case 'controls_repeat_ext':
        return (
          <div {...shellProps} className="rounded-lg border text-[11px]">
            <div className="px-3 py-1.5 flex items-center gap-1.5"><span className="font-bold">repeat</span><ValueSocket parentId={blk.id} inputKey="TIMES" valueBlock={inp.TIMES} /><span className="font-bold">times</span><div className="ml-auto"><RemoveBtn /></div></div>
            <div className="flex items-stretch pl-2 pb-1.5"><span className="w-9 font-bold py-2">do</span><div className="flex-1"><StackDropzone blocks={st.DO} parentId={blk.id} subKey="DO" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO')} /></div></div>
          </div>
        )

      case 'controls_repeat':
        return (
          <div {...shellProps} className="rounded-lg border text-[11px]">
            <div className="px-3 py-1.5 flex items-center gap-1.5">
              <span className="font-bold">repeat</span>
              <input type="number" disabled={!canEdit} value={f.TIMES ?? 10} onChange={(e) => updateBlockField(blk.id, 'TIMES', e.target.value)} className="w-12 px-1 py-0.5 rounded bg-white/90 text-slate-900 font-bold text-center" />
              <span className="font-bold">times</span><div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-stretch pl-2 pb-1.5"><span className="w-9 font-bold py-2">do</span><div className="flex-1"><StackDropzone blocks={st.DO} parentId={blk.id} subKey="DO" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO')} /></div></div>
          </div>
        )

      case 'controls_whileUntil':
        return (
          <div {...shellProps} className="rounded-lg border text-[11px]">
            <div className="px-3 py-1.5 flex items-center gap-1.5">
              <span className="font-bold">repeat</span>
              <PillSelect value={f.MODE || 'WHILE'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'MODE', v)} options={[{ value: 'WHILE', label: 'while' }, { value: 'UNTIL', label: 'until' }]} />
              <ValueSocket parentId={blk.id} inputKey="BOOL" valueBlock={inp.BOOL} />
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-stretch pl-2 pb-1.5"><span className="w-9 font-bold py-2">do</span><div className="flex-1"><StackDropzone blocks={st.DO} parentId={blk.id} subKey="DO" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO')} /></div></div>
          </div>
        )

      case 'controls_for':
        return (
          <div {...shellProps} className="rounded-lg border text-[11px]">
            <div className="px-3 py-1.5 flex items-center gap-1.5 flex-wrap">
              <span className="font-bold">count with</span>
              <PillSelect value={f.VAR || 'i'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
              <span>from</span><ValueSocket parentId={blk.id} inputKey="FROM" valueBlock={inp.FROM} />
              <span>to</span><ValueSocket parentId={blk.id} inputKey="TO" valueBlock={inp.TO} />
              <span>by</span><ValueSocket parentId={blk.id} inputKey="BY" valueBlock={inp.BY} />
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-stretch pl-2 pb-1.5"><span className="w-9 font-bold py-2">do</span><div className="flex-1"><StackDropzone blocks={st.DO} parentId={blk.id} subKey="DO" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO')} /></div></div>
          </div>
        )

      case 'controls_forEach':
        return (
          <div {...shellProps} className="rounded-lg border text-[11px]">
            <div className="px-3 py-1.5 flex items-center gap-1.5 flex-wrap">
              <span className="font-bold">for each item</span>
              <PillSelect value={f.VAR || 'i'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
              <span>in list</span><ValueSocket parentId={blk.id} inputKey="LIST" valueBlock={inp.LIST} />
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-stretch pl-2 pb-1.5"><span className="w-9 font-bold py-2">do</span><div className="flex-1"><StackDropzone blocks={st.DO} parentId={blk.id} subKey="DO" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO')} /></div></div>
          </div>
        )

      case 'controls_flow_statements':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]">
            <PillSelect value={f.FLOW || 'BREAK'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'FLOW', v)} options={[{ value: 'BREAK', label: 'break out' }, { value: 'CONTINUE', label: 'continue with next iteration' }]} />
            <span>of loop</span><RemoveBtn />
          </div>
        )

      // ── ELEMENTS: TRADE DEFINITION ──
      case 'trade_definition_tradeoptions':
      case 'trade_definition_tradeoptions_payout': {
        const isPay = blk.type === 'trade_definition_tradeoptions_payout'
        return (
          <div {...shellProps} className="inline-flex flex-col rounded-lg border text-[11px] shadow">
            <div className="px-3 py-1.5 flex items-center gap-2">
              <span className="font-semibold">Duration:</span>
              <PillSelect value={f.DURATIONTYPE || 't'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'DURATIONTYPE', v)} options={[{ value: 't', label: 'Ticks' }, { value: 'm', label: 'Minutes' }, { value: 's', label: 'Seconds' }, { value: 'h', label: 'Hours' }]} />
              <ValueSocket parentId={blk.id} inputKey="DURATION" valueBlock={inp.DURATION} />
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="px-3 py-1.5 flex items-center gap-2 border-t border-black/20">
              <span className="font-semibold">{isPay ? 'Payout: USD' : 'Stake: USD'}</span>
              <ValueSocket parentId={blk.id} inputKey={isPay ? 'PAYOUT' : 'AMOUNT'} valueBlock={isPay ? inp.PAYOUT : inp.AMOUNT} />
              {!isPay && ['digits_over_under', 'digits_matches_differs'].includes(ast.tradeDef?.tradeType) && (
                <div className="flex items-center gap-1 ml-2 pl-2 border-l border-white/20">
                  <span>Prediction:</span>
                  <ValueSocket parentId={blk.id} inputKey="PREDICTION" valueBlock={inp.PREDICTION} />
                </div>
              )}
            </div>
          </div>
        )
      }

      case 'take_profit_usd':
        return <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-semibold"><span>Take Profit: USD</span><ValueSocket parentId={blk.id} inputKey="AMOUNT" valueBlock={inp.AMOUNT} /><RemoveBtn /></div>

      case 'virtual_hook':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1.5 px-3 py-2.5 rounded-lg border-2 text-[11px] min-w-[270px] shadow">
            <div className="flex items-center justify-between font-bold text-white"><span>Virtual Hook</span><RemoveBtn /></div>
            <div className="flex items-center justify-between gap-2"><span>Start when:</span><PillSelect value={f.START_WHEN || 'loss'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'START_WHEN', v)} options={[{ value: 'loss', label: 'Loss' }, { value: 'win', label: 'Win' }]} /></div>
            <div className="flex items-center justify-between gap-2"><span>With State:</span><PillSelect value={f.STATE || 'enabled'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'STATE', v)} options={[{ value: 'enabled', label: 'Enabled' }, { value: 'disabled', label: 'Disabled' }]} /></div>
            <div className="flex items-center justify-between gap-2"><span>Trigger</span><ValueSocket parentId={blk.id} inputKey="TRIGGER" valueBlock={inp.TRIGGER} /></div>
            <div className="flex items-center justify-between gap-2"><span>Fixed Stake</span><ValueSocket parentId={blk.id} inputKey="FIXED_STAKE" valueBlock={inp.FIXED_STAKE} /></div>
            <div className="flex items-center justify-between gap-2"><span>Max. Negative Streak</span><ValueSocket parentId={blk.id} inputKey="MAX_NEGATIVE_STREAK" valueBlock={inp.MAX_NEGATIVE_STREAK} /></div>
            <div className="flex items-center justify-between gap-2"><span>After Win - Tolerance</span><ValueSocket parentId={blk.id} inputKey="AFTER_WIN_TOLERANCE" valueBlock={inp.AFTER_WIN_TOLERANCE} /></div>
            <div className="flex items-center justify-between gap-2"><span>After Win - Max. Positive Streak</span><ValueSocket parentId={blk.id} inputKey="AFTER_WIN_MAX_POS_STREAK" valueBlock={inp.AFTER_WIN_MAX_POS_STREAK} /></div>
            <div className="flex items-center justify-between gap-2"><span>After Win - Max. Trades</span><ValueSocket parentId={blk.id} inputKey="AFTER_WIN_MAX_TRADES" valueBlock={inp.AFTER_WIN_MAX_TRADES} /></div>
          </div>
        )

      // ── BEFORE / DURING / ACCUMULATOR / AFTER PURCHASE ──
      case 'purchase':
        return (
          <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-bold">
            <span>Purchase:</span>
            <PillSelect
              value={f.PURCHASE_LIST || 'CALL'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'PURCHASE_LIST', v)}
              options={[
                { value: 'CALL', label: 'Rise' }, { value: 'PUT', label: 'Fall' },
                { value: 'HIGHER', label: 'Higher' }, { value: 'LOWER', label: 'Lower' },
                { value: 'DIGITEVEN', label: 'Even' }, { value: 'DIGITODD', label: 'Odd' },
                { value: 'DIGITOVER', label: 'Over' }, { value: 'DIGITUNDER', label: 'Under' },
                { value: 'DIGITMATCH', label: 'Matches' }, { value: 'DIGITDIFF', label: 'Differs' },
                { value: 'RUNHIGH', label: 'Only Ups' }, { value: 'RUNLOW', label: 'Only Downs' },
              ]}
            />
            <RemoveBtn />
          </div>
        )

      case 'payout':
      case 'ask_price':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold">
            <span>{blk.type === 'payout' ? 'Payout:' : 'Ask Price:'}</span>
            <PillSelect value={f.TYPE || 'CALL'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'TYPE', v)} options={[{ value: 'CALL', label: 'Higher' }, { value: 'PUT', label: 'Lower' }, { value: 'DIGITOVER', label: 'Over' }, { value: 'DIGITEVEN', label: 'Even' }]} />
            <RemoveBtn />
          </div>
        )

      case 'restart_trade_options':
        return <div {...shellProps} className="inline-flex items-center px-3 py-1.5 rounded-lg border text-[11px] font-bold"><span>Restart trade options</span><RemoveBtn /></div>

      case 'sell_is_available':
      case 'sell_pl':
      case 'sell_at_market':
      case 'accu_current_payout':
      case 'accu_payout_multiple':
      case 'accu_tick_count':
      case 'accu_dist_high_barrier':
      case 'accu_dist_low_barrier':
      case 'accu_barrier_width': {
        const labels = {
          sell_is_available: 'Sell is available',
          sell_pl: 'Sell profit/loss',
          sell_at_market: 'Sell at market',
          accu_current_payout: 'Accumulator - Current Payout',
          accu_payout_multiple: 'Accumulator - Payout Multiple',
          accu_tick_count: 'Accumulator - Tick Count',
          accu_dist_high_barrier: 'Accumulator - Distance to High Barrier',
          accu_dist_low_barrier: 'Accumulator - Distance to Low Barrier',
          accu_barrier_width: 'Accumulator - Barrier Width',
        }
        return <div {...shellProps} className="inline-flex items-center px-3 py-1.5 rounded-lg border text-[11px] font-bold"><span>{labels[blk.type]}</span><RemoveBtn /></div>
      }

      case 'contract_check_result':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold">
            <span>Result is</span>
            <PillSelect value={f.CHECK_RESULT || 'win'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'CHECK_RESULT', v)} options={[{ value: 'win', label: 'Win' }, { value: 'loss', label: 'Loss' }]} />
            <RemoveBtn />
          </div>
        )

      case 'read_details':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold">
            <span>Contract details:</span>
            <PillSelect
              value={f.DETAIL_INDEX || '1'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'DETAIL_INDEX', v)}
              options={[
                { value: '1', label: 'deal reference id' },
                { value: '2', label: 'is win' },
                { value: '3', label: 'purchase price (stake)' },
                { value: '4', label: 'sell price (payout)' },
                { value: '5', label: 'profit' },
                { value: '6', label: 'contract type' },
                { value: '7', label: 'entry tick' },
                { value: '8', label: 'exit tick' },
              ]}
            />
            <RemoveBtn />
          </div>
        )

      case 'trade_again':
        return <div {...shellProps} className="inline-flex items-center px-3.5 py-1.5 rounded-lg border text-[11px] font-bold shadow"><span>Trade Again</span><RemoveBtn /></div>

      // ── SKILLS ──
      case 'sequential_skill':
      case 'multi_contract_skill':
      case 'form_skill':
        return (
          <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1 rounded-md border text-[11px] font-bold">
            <span>{blk.type === 'multi_contract_skill' ? 'Multi-Contract Skill' : blk.type === 'form_skill' ? 'Form Skill' : 'Sequential Skill'}</span>
            {blk.type === 'multi_contract_skill' && <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold">BETA</span>}
            {blk.type === 'form_skill' && <Settings className="w-3 h-3 text-slate-300" />}
            <RemoveBtn />
          </div>
        )

      // ── SMART RISK ──
      case 'smart_risk_settings':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1.5 px-3 py-2.5 rounded-lg border text-[11px] min-w-[240px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-bold">Smart Risk - Settings</span>
                <PillSelect value={f.MODE || 'Martingale'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'MODE', v)} options={[{ value: 'Martingale', label: 'Martingale' }, { value: 'Oscar Grind', label: 'Oscar Grind' }, { value: 'Dalembert', label: "D'Alembert" }]} />
              </div>
              <RemoveBtn />
            </div>
            <div className="flex items-center justify-between gap-3"><span>Investment</span><ValueSocket parentId={blk.id} inputKey="INVESTMENT" valueBlock={inp.INVESTMENT} /></div>
            <div className="flex items-center justify-between gap-3"><span>Take Profit</span><ValueSocket parentId={blk.id} inputKey="TAKE_PROFIT" valueBlock={inp.TAKE_PROFIT} /></div>
            <div className="flex items-center justify-between gap-3"><span>Stop Loss</span><ValueSocket parentId={blk.id} inputKey="STOP_LOSS" valueBlock={inp.STOP_LOSS} /></div>
            <div className="flex items-center justify-between gap-3 pt-1"><span>Parameters</span><ValueSocket parentId={blk.id} inputKey="PARAMETERS" valueBlock={inp.PARAMETERS} /></div>
          </div>
        )

      case 'smart_risk_params':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1.5 px-3 py-2.5 rounded-lg border text-[11px] min-w-[255px]">
            <div className="flex items-center justify-between font-bold"><span>Smart Risk Parameters - Martingale</span><RemoveBtn /></div>
            <div className="flex items-center justify-between gap-3"><span>Compound - Level</span><ValueSocket parentId={blk.id} inputKey="COMPOUND_LEVEL" valueBlock={inp.COMPOUND_LEVEL} /></div>
            <div className="flex items-center justify-between gap-3"><span>Martingale - Factor</span><ValueSocket parentId={blk.id} inputKey="FACTOR" valueBlock={inp.FACTOR} /></div>
            <div className="flex items-center justify-between gap-3"><span>Martingale - Start after loss</span><ValueSocket parentId={blk.id} inputKey="START_AFTER_LOSS" valueBlock={inp.START_AFTER_LOSS} /></div>
            <div className="flex items-center justify-between gap-3"><span>Martingale - Split</span><ValueSocket parentId={blk.id} inputKey="SPLIT" valueBlock={inp.SPLIT} /></div>
            <div className="flex items-center justify-between gap-3"><span>Martingale - Max Level</span><ValueSocket parentId={blk.id} inputKey="MAX_LEVEL" valueBlock={inp.MAX_LEVEL} /></div>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span>Martingale - Reset on Max Level:</span>
              <input type="checkbox" disabled={!canEdit} checked={Boolean(f.RESET_ON_MAX_LEVEL)} onChange={(e) => updateBlockField(blk.id, 'RESET_ON_MAX_LEVEL', e.target.checked)} className="w-3.5 h-3.5 accent-emerald-200" />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span>Martingale - Stop Loss Guard:</span>
              <input type="checkbox" disabled={!canEdit} checked={Boolean(f.STOP_LOSS_GUARD)} onChange={(e) => updateBlockField(blk.id, 'STOP_LOSS_GUARD', e.target.checked)} className="w-3.5 h-3.5 accent-emerald-200" />
            </label>
          </div>
        )

      case 'smart_risk_query':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold flex-wrap">
            <span>Smart Risk - Query</span>
            <PillSelect value={f.QUERY || 'Stake'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'QUERY', v)} options={[{ value: 'Stake', label: 'Stake' }, { value: 'Continue Trade', label: 'Continue Trade' }, { value: 'Level', label: 'Level' }, { value: 'Is Take Profit', label: 'Is Take Profit' }, { value: 'Is Stop Loss', label: 'Is Stop Loss' }]} />
            <span className="font-normal">from instance</span>
            <PillSelect value={f.VAR || 'smartRisk'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
            <RemoveBtn />
          </div>
        )

      case 'smart_risk_result':
        return (
          <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-bold flex-wrap">
            <span>Smart Risk - Result</span>
            <span className="font-normal">with tolerance</span>
            <ValueSocket parentId={blk.id} inputKey="TOLERANCE" valueBlock={inp.TOLERANCE} />
            <span className="font-normal">from instance</span>
            <PillSelect value={f.VAR || 'smartRisk'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} />
            <RemoveBtn />
          </div>
        )

      // ── ANALYSIS / NEURONAL / FORM BUILDER / CANDLES / VH / TIME / MISC ──
      case 'last_digit':
      case 'last_tick':
      case 'last_4_pattern':
      case 'confidence_score':
      case 'ticks_list':
      case 'ticks_string_list':
      case 'last_color_ticks':
      case 'last_digit_list':
      case 'last_color_digits':
      case 'vh_active_account':
      case 'vh_account_changed':
      case 'vh_last_purchase_main':
      case 'time_epoch':
      case 'misc_total_profit':
      case 'misc_num_runs':
      case 'trend_strength': {
        const mapLbl = {
          last_digit: 'Last Digit',
          last_tick: 'Last Tick',
          last_4_pattern: 'Last 4 Digits Pattern',
          confidence_score: 'Confidence Score (%)',
          ticks_list: 'Ticks List',
          ticks_string_list: 'Ticks String List',
          last_color_ticks: 'Last Color Ticks',
          last_digit_list: 'Last Digit List',
          last_color_digits: 'Last Color Digits',
          vh_active_account: 'Active Account',
          vh_account_changed: 'Active Account has Changed',
          vh_last_purchase_main: 'Last purchase was executed with Main Account',
          time_epoch: 'Seconds Since Epoch',
          misc_total_profit: 'Total Profit',
          misc_num_runs: 'No. Of Runs',
          trend_strength: 'Trend Strength (%)',
        }
        return <div {...shellProps} className="inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-semibold"><span>{mapLbl[blk.type]}</span><RemoveBtn /></div>
      }

      case 'tick_history_list':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold"><span>Ticks List</span><ValueSocket parentId={blk.id} inputKey="COUNT" valueBlock={inp.COUNT} /><RemoveBtn /></div>

      case 'check_direction':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold"><span>Direction is</span><PillSelect value={f.DIRECTION || 'rise'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'DIRECTION', v)} options={[{ value: 'rise', label: 'Rise' }, { value: 'fall', label: 'Fall' }]} /><RemoveBtn /></div>

      case 'check_digit_color_pattern':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1 px-2.5 py-2 rounded border text-[11px]">
            <div className="flex items-center justify-between gap-2 font-semibold"><span>Check Digit Color Pattern</span><RemoveBtn /></div>
            <div className="flex items-center justify-between gap-2"><span>Input List</span><ValueSocket parentId={blk.id} inputKey="INPUT_LIST" valueBlock={inp.INPUT_LIST} /></div>
            <div className="flex items-center justify-between gap-2"><span>Digit Color List</span><ValueSocket parentId={blk.id} inputKey="DIGIT_COLOR_LIST" valueBlock={inp.DIGIT_COLOR_LIST} /></div>
          </div>
        )

      // ── CANDLES (Image 19) ──
      case 'candles_list':
      case 'candle_colors':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold">
            <span>{blk.type === 'candles_list' ? 'Candles List  with interval:' : 'Candle Colors  with interval:'}</span>
            <PillSelect value={f.INTERVAL || 'Default'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'INTERVAL', v)} options={[{ value: 'Default', label: 'Default' }, { value: '60', label: '1 minute' }, { value: '300', label: '5 minutes' }, { value: '900', label: '15 minutes' }]} />
            <RemoveBtn />
          </div>
        )

      case 'candles_make_list':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1 px-2.5 py-1.5 rounded border text-[11px]">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span>Make a List of</span>
              <PillSelect value={f.FIELD || 'Open'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'FIELD', v)} options={[{ value: 'Open', label: 'Open' }, { value: 'High', label: 'High' }, { value: 'Low', label: 'Low' }, { value: 'Close', label: 'Close' }]} />
              <span>values in candles list</span>
              <RemoveBtn />
            </div>
            <div className="flex items-center gap-1.5">
              <span>with interval:</span>
              <PillSelect value={f.INTERVAL || 'Default'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'INTERVAL', v)} options={[{ value: 'Default', label: 'Default' }, { value: '60', label: '1 minute' }, { value: '300', label: '5 minutes' }]} />
            </div>
          </div>
        )

      case 'candles_get_from_end':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>in candle list get # from end</span>
            <ValueSocket parentId={blk.id} inputKey="INDEX" valueBlock={inp.INDEX} />
            <span>with interval:</span>
            <PillSelect value={f.INTERVAL || 'Default'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'INTERVAL', v)} options={[{ value: 'Default', label: 'Default' }, { value: '60', label: '1 minute' }, { value: '300', label: '5 minutes' }]} />
            <RemoveBtn />
          </div>
        )

      case 'candles_read_field':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] flex-wrap">
            <span>In candles list read</span>
            <PillSelect value={f.FIELD || 'Open'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'FIELD', v)} options={[{ value: 'Open', label: 'Open' }, { value: 'High', label: 'High' }, { value: 'Low', label: 'Low' }, { value: 'Close', label: 'Close' }]} />
            <span># from end</span>
            <ValueSocket parentId={blk.id} inputKey="INDEX" valueBlock={inp.INDEX} />
            <span>with interval:</span>
            <PillSelect value={f.INTERVAL || 'Default'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'INTERVAL', v)} options={[{ value: 'Default', label: 'Default' }, { value: '60', label: '1 minute' }, { value: '300', label: '5 minutes' }]} />
            <RemoveBtn />
          </div>
        )

      case 'is_candle_black':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px]"><span>is candle black?</span><ValueSocket parentId={blk.id} inputKey="CANDLE" valueBlock={inp.CANDLE} /><RemoveBtn /></div>

      // ── CANDLE PATTERNS BETA (Images 20-24) ──
      case 'candle_pattern_signal':
      case 'candle_detected_pattern':
      case 'candle_all_patterns':
      case 'candle_body_size':
      case 'candle_range':
      case 'candle_upper_shadow':
      case 'candle_lower_shadow':
      case 'candle_body_pct':
      case 'candle_midpoint':
      case 'candle_body_top':
      case 'candle_body_bottom':
      case 'candle_trend_direction':
      case 'candle_consec_bullish':
      case 'candle_consec_bearish':
      case 'candle_avg_body_size':
      case 'candle_avg_range':
      case 'candle_highest_high':
      case 'candle_lowest_low': {
        const cpMap = {
          candle_pattern_signal: 'Candle - Pattern Signal in',
          candle_detected_pattern: 'Candle - Detected Pattern in',
          candle_all_patterns: 'Candle - All Patterns in',
          candle_body_size: 'Candle - Body Size of',
          candle_range: 'Candle - Range (High - Low) of',
          candle_upper_shadow: 'Candle - Upper Shadow of',
          candle_lower_shadow: 'Candle - Lower Shadow of',
          candle_body_pct: 'Candle - Body % of Range of',
          candle_midpoint: 'Candle - Midpoint of',
          candle_body_top: 'Candle - Body Top of',
          candle_body_bottom: 'Candle - Body Bottom of',
          candle_trend_direction: 'Candle - Trend Direction in',
          candle_consec_bullish: 'Candle - Consecutive Bullish Count in',
          candle_consec_bearish: 'Candle - Consecutive Bearish Count in',
          candle_avg_body_size: 'Candle - Avg Body Size in',
          candle_avg_range: 'Candle - Avg Range in',
          candle_highest_high: 'Candle - Highest High in',
          candle_lowest_low: 'Candle - Lowest Low in',
        }
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold">
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <span>{cpMap[blk.type]}</span>
            <ValueSocket parentId={blk.id} inputKey="TARGET" valueBlock={inp.TARGET} />
            <RemoveBtn />
          </div>
        )
      }

      case 'candle_is_pattern':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <span>Candle - Is Pattern</span>
            <PillSelect
              value={f.PATTERN || 'Bullish Marubozu'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'PATTERN', v)}
              options={[
                { value: 'Bullish Marubozu', label: 'Bullish Marubozu' },
                { value: 'Bearish Marubozu', label: 'Bearish Marubozu' },
                { value: 'Doji', label: 'Doji' },
                { value: 'Hammer', label: 'Hammer' },
                { value: 'Inverted Hammer', label: 'Inverted Hammer' },
                { value: 'Shooting Star', label: 'Shooting Star' },
                { value: 'Bullish Engulfing', label: 'Bullish Engulfing' },
                { value: 'Bearish Engulfing', label: 'Bearish Engulfing' },
                { value: 'Spinning Top', label: 'Spinning Top' },
              ]}
            />
            <span>in</span>
            <ValueSocket parentId={blk.id} inputKey="TARGET" valueBlock={inp.TARGET} />
            <RemoveBtn />
          </div>
        )

      case 'candle_is_doji':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <span>Candle - Is Doji</span>
            <ValueSocket parentId={blk.id} inputKey="CANDLE" valueBlock={inp.CANDLE} />
            <span>with body threshold</span>
            <ValueSocket parentId={blk.id} inputKey="THRESHOLD" valueBlock={inp.THRESHOLD} />
            <RemoveBtn />
          </div>
        )

      case 'candle_has_gap_up':
      case 'candle_has_gap_down':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <span>{blk.type === 'candle_has_gap_up' ? 'Candle - Has Gap Up — Prev' : 'Candle - Has Gap Down — Prev'}</span>
            <ValueSocket parentId={blk.id} inputKey="PREV" valueBlock={inp.PREV} />
            <span>Curr</span>
            <ValueSocket parentId={blk.id} inputKey="CURR" valueBlock={inp.CURR} />
            <RemoveBtn />
          </div>
        )

      case 'candle_engulfs':
      case 'candle_contains':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <span>{blk.type === 'candle_engulfs' ? 'Candle - Engulfs — Outer' : 'Candle - Contains — Outer'}</span>
            <ValueSocket parentId={blk.id} inputKey="OUTER" valueBlock={inp.OUTER} />
            <span>Inner</span>
            <ValueSocket parentId={blk.id} inputKey="INNER" valueBlock={inp.INNER} />
            <RemoveBtn />
          </div>
        )

      // ── ANALYSIS > INDICATORS (Momentum, Volatility, Moving Averages, Other) ──
      case 'ind_rsi':
      case 'ind_macd':
      case 'ind_williams_r':
      case 'ind_aroon':
      case 'ind_bollinger':
      case 'ind_atr':
      case 'ind_donchian':
      case 'ind_sma':
      case 'ind_ema':
      case 'ind_cross_detector':
      case 'ind_digit_stats':
      case 'ind_pivot_points':
      case 'ind_worm':
      case 'ind_worm_query':
      case 'ind_fractal_chaos':
      case 'indicator_sma':
      case 'indicator_ema':
      case 'indicator_rsi':
      case 'indicator_bb': {
        const indNames = {
          ind_rsi: 'Relative Strength Index',
          indicator_rsi: 'Relative Strength Index',
          ind_macd: 'MACD',
          ind_williams_r: 'Williams %R',
          ind_aroon: 'Aroon',
          ind_bollinger: 'Bollinger Bands',
          indicator_bb: 'Bollinger Bands',
          ind_atr: 'Average True Range',
          ind_donchian: 'Donchian Channel',
          ind_sma: 'Simple Moving Average',
          indicator_sma: 'Simple Moving Average',
          ind_ema: 'Exponential Moving Average',
          indicator_ema: 'Exponential Moving Average',
          ind_cross_detector: 'Cross Detector',
          ind_digit_stats: 'Digit Stats',
          ind_pivot_points: 'Pivot Points',
          ind_worm: 'Worm',
          ind_worm_query: 'Worm - Query',
          ind_fractal_chaos: 'Fractal Chaos Band',
        }
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-[11px] font-bold shadow-xs">
            <span>{indNames[blk.type] || blk.type}</span>
            <RemoveBtn />
          </div>
        )
      }

      case 'ind_digit_stats_query':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1 px-3 py-2 rounded border text-[11px] font-bold min-w-[230px]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span>Digit Stats - Query</span>
                <PillSelect
                  value={f.MODE || 'Less Frequent'}
                  disabled={!canEdit}
                  style={{ backgroundColor: theme.pill }}
                  onChange={(v) => updateBlockField(blk.id, 'MODE', v)}
                  options={[
                    { value: 'Less Frequent', label: 'Less Frequent' },
                    { value: 'Most Frequent', label: 'Most Frequent' },
                    { value: 'Frequency %', label: 'Frequency %' },
                  ]}
                />
              </div>
              <RemoveBtn />
            </div>
            <div className="flex items-center justify-between gap-2 font-normal"><span>Instance</span><ValueSocket parentId={blk.id} inputKey="INSTANCE" valueBlock={inp.INSTANCE} /></div>
            <div className="flex items-center justify-between gap-2 font-normal"><span>Parameters</span><ValueSocket parentId={blk.id} inputKey="PARAMETERS" valueBlock={inp.PARAMETERS} /></div>
          </div>
        )

      // ── CONTROL > STOP BOT ──
      case 'control_stop_bot':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold flex-wrap shadow-sm">
            <span>Stop bot</span>
            <PillSelect
              value={f.STATUS || 'Success'}
              disabled={!canEdit}
              style={{ backgroundColor: theme.pill }}
              onChange={(v) => updateBlockField(blk.id, 'STATUS', v)}
              options={[
                { value: 'Success', label: 'Success' },
                { value: 'Error', label: 'Error' },
                { value: 'Take Profit', label: 'Take Profit' },
                { value: 'Stop Loss', label: 'Stop Loss' },
              ]}
            />
            <span>reason</span>
            <ValueSocket parentId={blk.id} inputKey="REASON" valueBlock={inp.REASON} />
            <RemoveBtn />
          </div>
        )

      // ── LABS BETA BLOCKS (Image 6) ──
      case 'labs_trade_setup':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1.5 px-3 py-2 rounded-lg border text-[11px] min-w-[235px]">
            <div className="flex items-center gap-2 font-bold">
              <Settings className="w-3.5 h-3.5 text-slate-400" />
              <span>Trade Setup</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-center gap-2">
              <span>Symbol</span>
              <PillSelect value={f.SYMBOL || 'Use default'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'SYMBOL', v)} options={[{ value: 'Use default', label: 'Use default' }, { value: 'R_10', label: 'R_10' }, { value: 'R_100', label: 'R_100' }, { value: '1HZ100V', label: '1HZ100V' }]} />
            </div>
            <div className="flex items-center gap-2">
              <span>Contract</span>
              <PillSelect value={f.CONTRACT || 'Use default'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'CONTRACT', v)} options={[{ value: 'Use default', label: 'Use default' }, { value: 'CALL', label: 'Rise' }, { value: 'PUT', label: 'Fall' }, { value: 'DIGITEVEN', label: 'Even' }, { value: 'DIGITOVER', label: 'Over' }]} />
            </div>
            <div className="flex items-center gap-2">
              <span>Duration</span>
              <PillSelect value={f.DURATION_UNIT || 'ticks'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'DURATION_UNIT', v)} options={[{ value: 'ticks', label: 'ticks' }, { value: 'minutes', label: 'minutes' }]} />
              <ValueSocket parentId={blk.id} inputKey="DURATION" valueBlock={inp.DURATION} />
            </div>
          </div>
        )

      case 'labs_market_symbols':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-semibold flex-wrap">
            <Settings className="w-3 h-3 text-slate-400" />
            <span>Market Symbols</span>
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <PillSelect value={f.CATEGORY || 'Synthetic Indices'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'CATEGORY', v)} options={[{ value: 'Synthetic Indices', label: 'Synthetic Indices' }, { value: 'Forex', label: 'Forex' }, { value: 'Cryptocurrencies', label: 'Cryptocurrencies' }]} />
            <span>&gt;</span>
            <PillSelect value={f.SUBCATEGORY || 'Continuous Indices'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'SUBCATEGORY', v)} options={[{ value: 'Continuous Indices', label: 'Continuous Indices' }, { value: 'Crash/Boom', label: 'Crash/Boom' }, { value: 'Jump Indices', label: 'Jump Indices' }]} />
            <RemoveBtn />
          </div>
        )

      case 'labs_trade_setup_query':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Trade Setup - Query</span>
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <PillSelect value={f.QUERY || 'Symbol'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'QUERY', v)} options={[{ value: 'Symbol', label: 'Symbol' }, { value: 'Contract', label: 'Contract' }, { value: 'Duration', label: 'Duration' }, { value: 'Stake', label: 'Stake' }]} />
            <span>from</span>
            <ValueSocket parentId={blk.id} inputKey="INSTANCE" valueBlock={inp.INSTANCE} />
            <RemoveBtn />
          </div>
        )

      case 'labs_engine':
        return (
          <div {...shellProps} className="rounded-xl border shadow-lg text-[11px] min-w-[260px]">
            <div className="px-3 py-1.5 flex items-center gap-2 font-bold">
              <span>Engine</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="px-2 pb-2">
              <StackDropzone blocks={st.DO} parentId={blk.id} subKey="DO" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO')} emptyLabel="Drop Engine logic blocks" />
            </div>
          </div>
        )

      case 'labs_purchase':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1.5 px-3 py-2 rounded-lg border text-[11px] font-bold min-w-[200px]">
            <div className="flex items-center gap-1.5">
              <Settings className="w-3 h-3 text-blue-200" />
              <span>Purchase</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
              <PillSelect value={f.CONTRACT || 'CALL'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'CONTRACT', v)} options={[{ value: 'CALL', label: 'Rise' }, { value: 'PUT', label: 'Fall' }, { value: 'DIGITEVEN', label: 'Even' }, { value: 'DIGITOVER', label: 'Over' }]} />
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-center gap-2 font-normal"><span>stake USD</span><ValueSocket parentId={blk.id} inputKey="STAKE" valueBlock={inp.STAKE} /></div>
            <div className="flex items-center gap-2 font-normal"><span>trade</span><ValueSocket parentId={blk.id} inputKey="TRADE" valueBlock={inp.TRADE} /></div>
          </div>
        )

      case 'labs_back_to_engine':
        return (
          <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-[11px] font-bold">
            <span>Go back to Engine</span>
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <RemoveBtn />
          </div>
        )

      // ── FORM BUILDER (Images 16-17) ──
      case 'form_builder_container':
        return (
          <div {...shellProps} className="rounded-xl border shadow-xl text-[11px] min-w-[330px] overflow-visible">
            <div className="px-3.5 py-2 flex items-center gap-2 font-bold">
              <span>Form Builder</span>
              <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
              <span className="text-[10px] text-slate-400 font-mono">{f.FORM_ID || '#U800'}</span>
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="px-3.5 space-y-1.5 pb-2">
              <div className="flex items-center gap-2"><span className="w-16 font-semibold">Title</span><ValueSocket parentId={blk.id} inputKey="TITLE" valueBlock={inp.TITLE} /></div>
              <div className="flex items-center gap-2"><span className="w-16 font-semibold">Description</span><ValueSocket parentId={blk.id} inputKey="DESCRIPTION" valueBlock={inp.DESCRIPTION} /></div>
              <div className="font-semibold pt-1">Fields:</div>
              <StackDropzone blocks={st.FIELDS} parentId={blk.id} subKey="FIELDS" onDropBlock={() => dropIntoBlockStack(blk.id, 'FIELDS')} emptyLabel="Drop Form Field / Alert / Separator here" />
            </div>
          </div>
        )

      case 'form_field':
        return (
          <div {...shellProps} className="rounded-lg border px-3 py-2 text-[11px] space-y-1.5 min-w-[240px]">
            <div className="flex items-center gap-2 font-bold">
              <span>Form Field</span>
              <PillSelect value={f.FIELD_TYPE || 'Number'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'FIELD_TYPE', v)} options={[{ value: 'Number', label: 'Number' }, { value: 'Text', label: 'Text' }, { value: 'Checkbox', label: 'Checkbox' }]} />
              <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-center gap-2"><span className="w-12">Label</span><ValueSocket parentId={blk.id} inputKey="LABEL" valueBlock={inp.LABEL} /></div>
            <div className="flex items-center gap-2"><span className="w-12">Value</span><ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} /></div>
          </div>
        )

      case 'form_separator':
        return (
          <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1 rounded border text-[11px] font-semibold">
            <span>Form - Separator</span>
            <input type="text" disabled={!canEdit || opts.isFlyout} value={f.TITLE || 'Sección'} onChange={(e) => updateBlockField(blk.id, 'TITLE', e.target.value)} className="w-20 px-1.5 py-0.5 rounded bg-white/90 text-slate-900 font-bold text-[11px] outline-none" />
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <RemoveBtn />
          </div>
        )

      case 'form_text':
        return (
          <div {...shellProps} className="inline-flex items-center gap-2 px-3 py-1 rounded border text-[11px] font-semibold">
            <span>Form - Text</span>
            <input type="text" disabled={!canEdit || opts.isFlyout} value={f.TEXT || ''} onChange={(e) => updateBlockField(blk.id, 'TEXT', e.target.value)} className="w-20 px-1.5 py-0.5 rounded bg-white/90 text-slate-900 font-bold text-[11px] outline-none" />
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <RemoveBtn />
          </div>
        )

      case 'form_alert':
        return (
          <div {...shellProps} className="rounded-lg border-2 border-amber-400 px-3 py-2 text-[11px] space-y-1.5 min-w-[250px]">
            <div className="flex items-center gap-2 font-bold">
              <span>Form - Alert</span>
              <PillSelect value={f.ALERT_TYPE || 'Warning'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'ALERT_TYPE', v)} options={[{ value: 'Warning', label: 'Warning' }, { value: 'Info', label: 'Info' }, { value: 'Error', label: 'Error' }, { value: 'Success', label: 'Success' }]} />
              <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="flex items-center gap-2"><span className="w-14">Title</span><ValueSocket parentId={blk.id} inputKey="TITLE" valueBlock={inp.TITLE} /></div>
            <div className="flex items-center gap-2"><span className="w-14">Message</span><ValueSocket parentId={blk.id} inputKey="MESSAGE" valueBlock={inp.MESSAGE} /></div>
          </div>
        )

      case 'form_query':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Form - Query</span>
            <input type="text" disabled={!canEdit || opts.isFlyout} value={f.FIELD || 'Field Name'} onChange={(e) => updateBlockField(blk.id, 'FIELD', e.target.value)} className="w-24 px-1.5 py-0.5 rounded bg-white/90 text-slate-900 font-bold text-[11px] outline-none" />
            <span>from</span>
            <PillSelect value={f.FORM || 'Active form'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'FORM', v)} options={[{ value: 'Active form', label: 'Active form' }]} />
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">BETA</span>
            <RemoveBtn />
          </div>
        )

      case 'form_input_field':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-bold"><span>Form Input</span><PillSelect value={f.VAR || 'item'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={varOpts} /><span>=</span><ValueSocket parentId={blk.id} inputKey="DEFAULT" valueBlock={inp.DEFAULT} /><RemoveBtn /></div>

      // ── MASANIELLO (Image 25) ──
      case 'smart_risk_masaniello':
        return (
          <div {...shellProps} className="inline-flex flex-col gap-1.5 px-3 py-2.5 rounded-lg border text-[11px] min-w-[255px]">
            <div className="flex items-center justify-between font-bold"><span>Smart Risk Parameters - Masaniello</span><RemoveBtn /></div>
            <div className="flex items-center justify-between gap-3"><span>Initial Capital ($)</span><ValueSocket parentId={blk.id} inputKey="INITIAL_CAPITAL" valueBlock={inp.INITIAL_CAPITAL} /></div>
            <div className="flex items-center justify-between gap-3"><span>Number of Trades</span><ValueSocket parentId={blk.id} inputKey="NUM_TRADES" valueBlock={inp.NUM_TRADES} /></div>
            <div className="flex items-center justify-between gap-3"><span>Expected Wins</span><ValueSocket parentId={blk.id} inputKey="EXPECTED_WINS" valueBlock={inp.EXPECTED_WINS} /></div>
            <div className="flex items-center justify-between gap-3"><span>Risk Ratio</span><ValueSocket parentId={blk.id} inputKey="RISK_RATIO" valueBlock={inp.RISK_RATIO} /></div>
          </div>
        )

      // ── VIRTUAL HOOK ADVANCED BLOCKS (Images 27-28) ──
      case 'vh_reset':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold">
            <span>Virtual Hook - Reset</span>
            <PillSelect value={f.VAR || 'virtualHook'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={[{ value: 'virtualHook', label: 'virtualHook' }]} />
            <RemoveBtn />
          </div>
        )
      case 'vh_start_when_val':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold">
            <span>Start When</span>
            <PillSelect value={f.START_WHEN || 'Loss'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'START_WHEN', v)} options={[{ value: 'Loss', label: 'Loss' }, { value: 'Win', label: 'Win' }]} />
            <RemoveBtn />
          </div>
        )
      case 'vh_query':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Virtual Hook - Query</span>
            <PillSelect value={f.QUERY || 'Start When'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'QUERY', v)} options={[{ value: 'Start When', label: 'Start When' }, { value: 'Trigger', label: 'Trigger' }, { value: 'Fixed Stake', label: 'Fixed Stake' }, { value: 'State', label: 'State' }, { value: 'Active Account', label: 'Active Account' }]} />
            <span>from instance</span>
            <PillSelect value={f.VAR || 'virtualHook'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={[{ value: 'virtualHook', label: 'virtualHook' }]} />
            <RemoveBtn />
          </div>
        )
      case 'vh_change_by':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Virtual Hook - Change</span>
            <PillSelect value={f.FIELD || 'Start When'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'FIELD', v)} options={[{ value: 'Start When', label: 'Start When' }, { value: 'Trigger', label: 'Trigger' }, { value: 'Fixed Stake', label: 'Fixed Stake' }, { value: 'Max. Negative Streak', label: 'Max. Negative Streak' }]} />
            <span>by</span>
            <ValueSocket parentId={blk.id} inputKey="VALUE" valueBlock={inp.VALUE} />
            <span>on instance</span>
            <PillSelect value={f.VAR || 'virtualHook'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={[{ value: 'virtualHook', label: 'virtualHook' }]} />
            <RemoveBtn />
          </div>
        )
      case 'vh_change_state':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Virtual Hook - Change state to</span>
            <PillSelect value={f.STATE || 'Enabled'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'STATE', v)} options={[{ value: 'Enabled', label: 'Enabled' }, { value: 'Disabled', label: 'Disabled' }]} />
            <span>on instance</span>
            <PillSelect value={f.VAR || 'virtualHook'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={[{ value: 'virtualHook', label: 'virtualHook' }]} />
            <RemoveBtn />
          </div>
        )
      case 'vh_change_active_account':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Virtual Hook - Change active account to</span>
            <PillSelect value={f.ACCOUNT || 'Main'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'ACCOUNT', v)} options={[{ value: 'Main', label: 'Main' }, { value: 'Virtual', label: 'Virtual' }]} />
            <span>on instance</span>
            <PillSelect value={f.VAR || 'virtualHook'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'VAR', v)} options={[{ value: 'virtualHook', label: 'virtualHook' }]} />
            <RemoveBtn />
          </div>
        )
      case 'vh_account_wrap':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold"><span>Virtual Hook - Account</span><ValueSocket parentId={blk.id} inputKey="ACCOUNT" valueBlock={inp.ACCOUNT} /><RemoveBtn /></div>

      // ── TOOLS > TIME & MISC (Images 29-30) ──
      case 'time_to_timestamp':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold"><span>To Timestamp</span><ValueSocket parentId={blk.id} inputKey="DATE_STR" valueBlock={inp.DATE_STR} /><RemoveBtn /></div>
      case 'time_to_datetime':
        return <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold"><span>To Date/Time</span><ValueSocket parentId={blk.id} inputKey="EPOCH" valueBlock={inp.EPOCH} /><RemoveBtn /></div>
      case 'time_run_after':
        return (
          <div {...shellProps} className="rounded-lg border text-[11px] p-1">
            <div className="px-2 py-1 flex items-center gap-1.5 font-semibold">
              <span>Run After</span>
              <ValueSocket parentId={blk.id} inputKey="SECONDS" valueBlock={inp.SECONDS} />
              <span>Second(s)</span>
              <div className="ml-auto"><RemoveBtn /></div>
            </div>
            <div className="px-2 pb-1">
              <StackDropzone blocks={st.DO} parentId={blk.id} subKey="DO" onDropBlock={() => dropIntoBlockStack(blk.id, 'DO')} />
            </div>
          </div>
        )
      case 'misc_balance':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold">
            <span>Balance:</span>
            <PillSelect value={f.TYPE || 'string'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'TYPE', v)} options={[{ value: 'string', label: 'string' }, { value: 'number', label: 'number' }]} />
            <RemoveBtn />
          </div>
        )
      case 'notify_telegram':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-semibold flex-wrap">
            <span>Notify Telegram</span>
            <span>Access Token:</span><ValueSocket parentId={blk.id} inputKey="TOKEN" valueBlock={inp.TOKEN} />
            <span>Chat ID:</span><ValueSocket parentId={blk.id} inputKey="CHAT_ID" valueBlock={inp.CHAT_ID} />
            <span>Message:</span><ValueSocket parentId={blk.id} inputKey="MESSAGE" valueBlock={inp.MESSAGE} />
            <RemoveBtn />
          </div>
        )
      case 'misc_debug':
        return (
          <div {...shellProps} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-semibold flex-wrap">
            <span>Debug</span>
            <PillSelect value={f.LEVEL || 'info'} disabled={!canEdit} style={{ backgroundColor: theme.pill }} onChange={(v) => updateBlockField(blk.id, 'LEVEL', v)} options={[{ value: 'info', label: 'info' }, { value: 'warn', label: 'warn' }, { value: 'error', label: 'error' }]} />
            <span className="opacity-75 text-[10px]">(coming soon)</span>
            <ValueSocket parentId={blk.id} inputKey="MESSAGE" valueBlock={inp.MESSAGE} />
            <span>channel:</span><ValueSocket parentId={blk.id} inputKey="CHANNEL" valueBlock={inp.CHANNEL} />
            <RemoveBtn />
          </div>
        )
      case 'misc_ignore_blocks':
        return (
          <div {...shellProps} className="rounded-lg border text-[11px] opacity-85">
            <div className="px-3 py-1.5 flex items-center justify-between font-bold">
              <span>Blocks inside are ignored</span>
              <RemoveBtn />
            </div>
            <div className="px-2 pb-1.5">
              <StackDropzone blocks={st.STACK} parentId={blk.id} subKey="STACK" onDropBlock={() => dropIntoBlockStack(blk.id, 'STACK')} emptyLabel="Disabled / commented blocks" />
            </div>
          </div>
        )

      default:
        return <div {...shellProps} className="inline-flex items-center px-2.5 py-1 rounded border text-[11px] font-bold"><span>{blk.type}</span><RemoveBtn /></div>
    }
  }

  // Trade Definition header metadata updates
  const td = ast?.tradeDef || {}
  const updateTradeDef = (patch) => {
    if (!canEdit) return
    onChangeAst({ ...ast, tradeDef: { ...td, ...patch } })
  }

  const symbolOpts =
    td.marketCategory === 'forex'
      ? [{ value: 'frxEURUSD', label: 'EUR/USD' }, { value: 'frxGBPUSD', label: 'GBP/USD' }, { value: 'frxUSDJPY', label: 'USD/JPY' }]
      : td.marketCategory === 'cryptocurrency'
      ? [{ value: 'cryBTCUSD', label: 'BTC/USD' }, { value: 'cryETHUSD', label: 'ETH/USD' }]
      : td.marketSubcat === 'crash_boom'
      ? [{ value: 'BOOM1000', label: 'Boom 1000 Index' }, { value: 'CRASH1000', label: 'Crash 1000 Index' }]
      : td.marketSubcat === 'jump_indices'
      ? [{ value: 'JUMP_10', label: 'Jump 10 Index' }, { value: 'JUMP_100', label: 'Jump 100 Index' }]
      : [
          { value: 'R_10', label: 'Volatility 10 Index' }, { value: 'R_25', label: 'Volatility 25 Index' },
          { value: 'R_50', label: 'Volatility 50 Index' }, { value: 'R_75', label: 'Volatility 75 Index' },
          { value: 'R_100', label: 'Volatility 100 Index' }, { value: '1HZ10V', label: 'Volatility 10 (1s) Index' },
          { value: '1HZ100V', label: 'Volatility 100 (1s) Index' },
        ]

  // Search filter across Toolbox + Flyout
  const q = searchBlock.trim().toLowerCase()
  const flyoutItems = activeCat ? getFlyoutBlocks(activeCat, customFunctions) : []

  const nodeMatchesSearch = (node) => {
    if (!q) return true
    if (node.label?.toLowerCase().includes(q)) return true
    return Array.isArray(node.children) && node.children.some(nodeMatchesSearch)
  }

  const renderToolboxNode = (node, depth = 0) => {
    if (node.divider) return <div key={node.id} className="my-1.5 border-t border-slate-200/80" />
    const hasChildren = Array.isArray(node.children) && node.children.length > 0
    const isExpanded = Boolean(expandedNodes[node.id]) || Boolean(q)
    if (!nodeMatchesSearch(node)) return null
    const ownFlyout = getFlyoutBlocks(node.id, customFunctions)

    return (
      <div key={node.id}>
        <button
          type="button"
          onClick={() => {
            if (hasChildren) {
              setExpandedNodes((prev) => ({ ...prev, [node.id]: !prev[node.id] }))
              if (ownFlyout.length > 0) {
                setActiveCat((prev) => (prev === node.id ? null : node.id))
              }
            } else {
              setActiveCat((prev) => (prev === node.id ? null : node.id))
            }
          }}
          style={{ paddingLeft: `${10 + depth * 14}px` }}
          className={`w-full flex items-center justify-between pr-2.5 py-1.5 rounded-lg text-left text-[12px] transition cursor-pointer ${
            activeCat === node.id
              ? 'bg-[#e6ecea] border-l-2 border-emerald-600 text-slate-900 font-semibold'
              : 'hover:bg-slate-100 text-slate-600'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {hasChildren ? (
              <ChevronRight className={`w-3 h-3 text-slate-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
            ) : (
              depth === 0 && <span className="w-3" />
            )}
            <span>{node.label}</span>
          </span>
          {node.badge && (
            <span className="px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-extrabold uppercase">
              {node.badge}
            </span>
          )}
        </button>
        {hasChildren && isExpanded && (
          <div className="ml-3 border-l border-slate-200/80 space-y-0.5">
            {node.children.map((ch) => renderToolboxNode(ch, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className="relative flex-1 min-h-[700px] overflow-auto select-none flex"
      onDragOver={(e) => canEdit && e.preventDefault()}
      onDrop={(e) => {
        if (!canEdit) return
        e.preventDefault()
        dropIntoRootStack('floatingBlocks')
      }}
      style={{
        backgroundColor: '#f6f7f9',
        backgroundImage: 'radial-gradient(#d4d8df 1px, transparent 1px)',
        backgroundSize: '20px 20px',
      }}
    >
      {/* ── FLOATING TOOLBOX + LIVE DRAGGABLE FLYOUT ── */}
      <div className="sticky top-4 left-4 z-30 self-start ml-4 mt-4 flex items-start">
        {toolboxOpen ? (
          <div className="flex items-start">
            <div className="w-[215px] bg-white rounded-2xl shadow-[0_10px_30px_rgba(15,23,42,0.1)] border border-slate-200 p-2.5">
              <div className="relative mb-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={searchBlock}
                  onChange={(e) => onSearchBlockChange(e.target.value)}
                  placeholder="Search"
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#f1f3f5] text-xs text-slate-700 placeholder:text-slate-400 outline-none"
                />
              </div>
              <div className="space-y-0.5 max-h-[600px] overflow-y-auto">
                {TOOLBOX_TREE.map((n) => renderToolboxNode(n, 0))}
              </div>
            </div>

            {/* Flyout Panel displaying draggable authentic blocks for the active category */}
            {activeCat && (
              <div className="ml-2 w-[340px] max-h-[650px] overflow-y-auto bg-white/95 backdrop-blur-xs rounded-2xl shadow-2xl border border-slate-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                  <div className="text-[11px] font-extrabold text-slate-700 uppercase tracking-wide">
                    Glisser ou cliquer pour insérer
                  </div>
                  <button type="button" onClick={() => setActiveCat(null)} className="text-xs text-slate-400 hover:text-slate-800 cursor-pointer">
                    ✕
                  </button>
                </div>

                {/* Target quick-insert slot selector */}
                <div className="flex items-center gap-1.5 text-[10px]">
                  <span className="text-slate-400 font-semibold">Cible clic:</span>
                  <select
                    value={selectedSlotKey}
                    onChange={(e) => setSelectedSlotKey(e.target.value)}
                    className="bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 text-[10px] font-bold text-slate-700 outline-none"
                  >
                    <option value="runOnce">(1) Run Once at Start</option>
                    <option value="tradeOptions">(1) Define Trade Options</option>
                    <option value="beforePurchase">(2) Before Purchase</option>
                    <option value="duringPurchase">(3) During Purchase</option>
                    <option value="afterPurchase">(4) After Purchase</option>
                  </select>
                </div>

                {/* "Create variable..." button in Variable flyout (Screenshot 6) */}
                {activeCat === 'adv_variable' && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => setShowNewVarBox((v) => !v)}
                      className="px-3 py-1.5 rounded-lg bg-[#8a8f96] hover:bg-[#737880] text-white text-xs font-bold shadow cursor-pointer"
                    >
                      Create variable...
                    </button>
                    {showNewVarBox && canEdit && (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={newVarInput}
                          onChange={(e) => setNewVarInput(e.target.value)}
                          placeholder="Variable name"
                          className="flex-1 px-2 py-1 rounded border text-xs outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const v = newVarInput.trim()
                            if (v && !variablesList.includes(v)) {
                              onChangeAst({ ...ast, variables: [...variablesList, v] })
                            }
                            setNewVarInput('')
                            setShowNewVarBox(false)
                          }}
                          className="px-2.5 py-1 rounded bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                        >
                          OK
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Draggable visual previews of every block in the selected category */}
                <div className="space-y-2.5">
                  {flyoutItems.map((item, idx) => {
                    const previewBlock = createBlock(item.type, item.overrides)
                    return (
                      <div
                        key={`${item.type}-${idx}`}
                        draggable={canEdit}
                        onDragStart={(e) => {
                          if (!canEdit) return
                          e.stopPropagation()
                          dragPayloadRef.current = { source: 'flyout', type: item.type, overrides: item.overrides }
                        }}
                        onClick={() => canEdit && quickInsertFromFlyout(item)}
                        className={`group flex items-center gap-1.5 p-1 rounded-lg hover:bg-slate-100/80 transition ${
                          canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-not-allowed opacity-75'
                        }`}
                      >
                        <GripVertical className="w-3.5 h-3.5 text-slate-300 group-hover:text-slate-500 shrink-0" />
                        <div className="pointer-events-none">
                          {renderBlockNode(previewBlock, { isFlyout: true })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onToggleToolbox}
              className="mt-36 -ml-3 w-6 h-6 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleToolbox}
            className="w-8 h-8 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-600 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* ── MAIN INTERACTIVE CANVAS ── */}
      <div
        className="flex-1 p-7 space-y-6 origin-top-left transition-transform"
        style={{ transform: `scale(${zoomLevel / 100})` }}
      >
        {!canEdit && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold shadow-xs">
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>Template partagé — Mode lecture seule : vous pouvez inspecter tous les blocs et exécuter ce robot, sans le modifier.</span>
          </div>
        )}

        {/* (1) DEFINE YOUR TRADE CONTRACT */}
        <div className="inline-block min-w-[660px] max-w-full rounded-xl bg-[#262b33] text-white shadow-xl border border-[#171a20] text-xs">
          <div className="px-4 pt-3 pb-2 font-bold text-[12px]">(1) Define your trade contract</div>
          {!collapsedBlocks && (
            <div className="px-4 pb-4 space-y-2.5 text-[11px]">
              {/* Market */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold mr-1">Market:</span>
                <PillSelect
                  value={td.marketCategory || 'synthetic_index'}
                  disabled={!canEdit}
                  style={{ backgroundColor: '#aab4c0' }}
                  onChange={(v) => {
                    const sub = v === 'forex' ? 'major_pairs' : v === 'cryptocurrency' ? 'crypto_usd' : 'continuous_indices'
                    const sym = v === 'forex' ? 'frxEURUSD' : v === 'cryptocurrency' ? 'cryBTCUSD' : 'R_10'
                    updateTradeDef({ marketCategory: v, marketSubcat: sub, symbol: sym })
                  }}
                  options={[
                    { value: 'synthetic_index', label: 'Derived' },
                    { value: 'forex', label: 'Forex' },
                    { value: 'cryptocurrency', label: 'Crypto' },
                  ]}
                />
                <span>&gt;</span>
                <PillSelect
                  value={td.marketSubcat || 'continuous_indices'}
                  disabled={!canEdit}
                  style={{ backgroundColor: '#aab4c0' }}
                  onChange={(v) => updateTradeDef({ marketSubcat: v, symbol: v === 'crash_boom' ? 'BOOM1000' : v === 'jump_indices' ? 'JUMP_10' : 'R_10' })}
                  options={
                    td.marketCategory === 'forex'
                      ? [{ value: 'major_pairs', label: 'Major Pairs' }]
                      : td.marketCategory === 'cryptocurrency'
                      ? [{ value: 'crypto_usd', label: 'Crypto/USD' }]
                      : [{ value: 'continuous_indices', label: 'Continuous Indices' }, { value: 'crash_boom', label: 'Crash / Boom' }, { value: 'jump_indices', label: 'Jump Indices' }]
                  }
                />
                <span>&gt;</span>
                <PillSelect value={td.symbol || 'R_10'} disabled={!canEdit} style={{ backgroundColor: '#aab4c0' }} onChange={(v) => updateTradeDef({ symbol: v })} options={symbolOpts} />
              </div>

              {/* Trade Type & Contract Type */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold mr-1">Trade Type:</span>
                <PillSelect
                  value={td.tradeType || 'rise_fall'}
                  disabled={!canEdit}
                  style={{ backgroundColor: '#aab4c0' }}
                  onChange={(v) => updateTradeDef({ tradeType: v })}
                  options={[
                    { value: 'rise_fall', label: 'Up/Down > Rise/Fall' },
                    { value: 'high_low', label: 'High/Low > Higher/Lower' },
                    { value: 'digits_even_odd', label: 'Digits > Even/Odd' },
                    { value: 'digits_over_under', label: 'Digits > Over/Under' },
                    { value: 'digits_matches_differs', label: 'Digits > Matches/Differs' },
                    { value: 'runs', label: 'Runs > Only Ups/Downs' },
                    { value: 'accumulators', label: 'Accumulators' },
                  ]}
                />
                <span className="font-semibold ml-3">Contract Type:</span>
                <PillSelect value={td.contractType || 'Both'} disabled={!canEdit} style={{ backgroundColor: '#aab4c0' }} onChange={(v) => updateTradeDef({ contractType: v })} options={[{ value: 'Both', label: 'Both' }, { value: 'CALL', label: 'Rise' }, { value: 'PUT', label: 'Fall' }]} />
                <span className="font-semibold ml-3">Candle:</span>
                <PillSelect value={td.candleInterval || '1 minute'} disabled={!canEdit} style={{ backgroundColor: '#aab4c0' }} onChange={(v) => updateTradeDef({ candleInterval: v })} options={[{ value: 'Default', label: 'Default' }, { value: '1 minute', label: '1 minute' }, { value: '5 minutes', label: '5 minutes' }]} />
              </div>

              <div className="flex items-center gap-5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <span>Restart buy/sell on error</span>
                  <input type="checkbox" disabled={!canEdit} checked={Boolean(td.restartOnError)} onChange={(e) => updateTradeDef({ restartOnError: e.target.checked })} />
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <span>Restart last trade on error</span>
                  <input type="checkbox" disabled={!canEdit} checked={Boolean(td.restartLastTradeOnError)} onChange={(e) => updateTradeDef({ restartLastTradeOnError: e.target.checked })} />
                </label>
              </div>

              {/* Skills Slot */}
              <div>
                <div className="font-semibold mb-1">Skills:</div>
                <div
                  onDragOver={(e) => canEdit && e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); e.stopPropagation(); dropIntoRootStack('skills') }}
                  className="ml-2 p-1 rounded-lg bg-[#e9edf2]/90 inline-flex items-center gap-1.5 min-w-[180px]"
                >
                  {(ast.skills || []).map((sk) => renderBlockNode(sk))}
                </div>
              </div>

              {/* Run Once at Start Slot */}
              <div>
                <div className="font-semibold mb-1">Run Once at Start:</div>
                <div className="ml-2">
                  <StackDropzone blocks={ast.runOnce} rootKey="runOnce" onDropBlock={() => dropIntoRootStack('runOnce')} />
                </div>
              </div>

              {/* Define Trade Options Slot */}
              <div>
                <div className="font-semibold mb-1">Define Trade Options:</div>
                <div className="ml-2">
                  <StackDropzone blocks={ast.tradeOptions} rootKey="tradeOptions" onDropBlock={() => dropIntoRootStack('tradeOptions')} />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* (2) WATCH AND PURCHASE YOUR CONTRACT */}
        <div>
          <div className="inline-block min-w-[420px] rounded-xl bg-[#262b33] text-white shadow-lg border border-[#171a20] text-xs">
            <div className="px-4 py-2 font-bold">(2) Watch and purchase your contract</div>
            {!collapsedBlocks && (
              <div className="px-3 pb-3">
                <StackDropzone blocks={ast.beforePurchase} rootKey="beforePurchase" onDropBlock={() => dropIntoRootStack('beforePurchase')} />
              </div>
            )}
          </div>
        </div>

        {/* (3) WATCH AND SELL YOUR PURCHASED CONTRACT */}
        <div>
          <div className="inline-block min-w-[420px] rounded-xl bg-[#262b33] text-white shadow-lg border border-[#171a20] text-xs">
            <div className="px-4 py-2 font-bold">(3) Watch and sell your purchased contract</div>
            {!collapsedBlocks && (
              <div className="px-3 pb-3">
                <StackDropzone blocks={ast.duringPurchase} rootKey="duringPurchase" onDropBlock={() => dropIntoRootStack('duringPurchase')} />
              </div>
            )}
          </div>
        </div>

        {/* (4) GET YOUR TRADE RESULT AND TRADE AGAIN */}
        <div>
          <div className="inline-block min-w-[480px] rounded-xl bg-[#262b33] text-white shadow-lg border border-[#171a20] text-xs">
            <div className="px-4 py-2 font-bold">(4) Get your trade result and trade again</div>
            {!collapsedBlocks && (
              <div className="px-3 pb-3">
                <StackDropzone blocks={ast.afterPurchase} rootKey="afterPurchase" onDropBlock={() => dropIntoRootStack('afterPurchase')} />
              </div>
            )}
          </div>
        </div>

        {/* FLOATING FUNCTIONS / HELPERS ON CANVAS */}
        {(ast.floatingBlocks || []).length > 0 && (
          <div className="pt-2 space-y-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Custom Functions &amp; Workspace Blocks</div>
            <div className="flex flex-wrap gap-4 items-start">
              {ast.floatingBlocks.map((fb) => (
                <div key={fb.id}>{renderBlockNode(fb)}</div>
              ))}
            </div>
          </div>
        )}

        {/* FLOATING TRASH DROPZONE */}
        {canEdit && (
          <div
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation() }}
            onDrop={(e) => {
              e.preventDefault()
              e.stopPropagation()
              const dragged = getDraggedBlock()
              dragPayloadRef.current = null
              if (dragged?.fromAst && dragged.blockId) deleteBlock(dragged.blockId)
            }}
            className="fixed bottom-12 right-6 w-11 h-11 rounded-xl bg-white hover:bg-rose-50 border border-slate-300 text-slate-500 hover:text-rose-600 shadow-lg flex items-center justify-center cursor-pointer z-30"
            title="Glissez un bloc ici pour le supprimer"
          >
            <Trash2 className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  )
}
