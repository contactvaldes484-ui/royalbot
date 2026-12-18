import { useState, useEffect } from 'react'
import { Bot, Eye, EyeOff, GitFork, AppWindow, ArrowLeft, ArrowRight, Sparkles, X, Check } from 'lucide-react'

/**
 * Assistant de création de robot en 2 étapes (Step 1: Nom & Description, Step 2: Visibilité Private vs Template).
 * Fidèle aux captures d'écran de référence du Bot Builder.
 */
export function BotCreateWizard({ initialName = '', initialDescription = '', initialVisibility = 'private', onCancel, onComplete }) {
  const [step, setStep] = useState(1)
  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(initialDescription)
  const [visibility, setVisibility] = useState(initialVisibility === 'template' ? 'template' : 'private')

  const canContinue = name.trim().length > 0

  function handleStep1Submit(e) {
    e.preventDefault()
    if (!canContinue) return
    setStep(2)
  }

  function handleCreate() {
    if (!canContinue) return
    onComplete({
      name: name.trim(),
      description: description.trim(),
      visibility,
    })
  }

  return (
    <div className="min-h-[620px] w-full bg-[#eef0f2] text-slate-900 rounded-2xl border border-slate-200 shadow-xl flex flex-col items-center justify-center p-6 relative">
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="absolute top-5 left-5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-800 transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to bots</span>
        </button>
      )}

      {/* Indicateur de progression 3 barres (1/3 -> 2/3 -> 3/3 dans le builder) */}
      <div className="flex items-center gap-2 mb-8">
        <span className="w-7 h-1.5 rounded-full bg-emerald-600 transition-all" />
        <span className={`w-7 h-1.5 rounded-full transition-all ${step >= 2 ? 'bg-emerald-600' : 'bg-white border border-slate-200'}`} />
        <span className="w-7 h-1.5 rounded-full bg-white border border-slate-200" />
      </div>

      {step === 1 && (
        <form onSubmit={handleStep1Submit} className="w-full max-w-[460px] space-y-5">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-11 h-11 rounded-full bg-emerald-500/15 text-emerald-700 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">Create a new bot</h2>
              <p className="text-xs text-slate-500 mt-1">Let&apos;s start with a name.</p>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bot name</label>
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Rise/Fall Scalper"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#e9ecee] border-2 border-emerald-600/80 focus:border-emerald-600 focus:bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Description <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What does this bot do?"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#e9ecee] border border-slate-300 focus:border-emerald-600 focus:bg-white text-sm text-slate-900 placeholder:text-slate-400 outline-none transition resize-y"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={!canContinue}
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold transition shadow-sm ${
                canContinue
                  ? 'bg-[#29a76c] hover:bg-[#23935f] text-white cursor-pointer'
                  : 'bg-[#7dc6a4] text-white/90 cursor-not-allowed'
              }`}
            >
              <span>Continue</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <div className="w-full max-w-[490px] space-y-5">
          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-11 h-11 rounded-full bg-emerald-500/15 text-emerald-700 flex items-center justify-center">
              <Eye className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">Who can see your bot?</h2>
              <p className="text-xs text-slate-500 mt-1">You can change this later from the builder.</p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            {/* Option 1 : Private */}
            <button
              type="button"
              onClick={() => setVisibility('private')}
              className={`w-full text-left p-4 rounded-xl border transition flex items-start gap-3 cursor-pointer ${
                visibility === 'private'
                  ? 'bg-[#e3ebe7] border-2 border-[#23935f] shadow-sm'
                  : 'bg-[#f4f5f6] border-slate-200 hover:border-slate-300'
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  visibility === 'private' ? 'border-[#23935f]' : 'border-slate-300'
                }`}
              >
                {visibility === 'private' && <span className="w-2 h-2 rounded-full bg-[#23935f]" />}
              </span>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                  <span>Private</span>
                </div>
                <p className="text-[11px] text-slate-500">Only you can see and run this bot.</p>
              </div>
            </button>

            {/* Option 2 : Template (View & Run only for other users) */}
            <button
              type="button"
              onClick={() => setVisibility('template')}
              className={`w-full text-left p-4 rounded-xl border transition flex items-start gap-3 cursor-pointer ${
                visibility === 'template'
                  ? 'bg-[#e3ebe7] border-2 border-[#23935f] shadow-sm'
                  : 'bg-[#f4f5f6] border-slate-200 hover:border-slate-300'
              }`}
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  visibility === 'template' ? 'border-[#23935f]' : 'border-slate-300'
                }`}
              >
                {visibility === 'template' && <span className="w-2 h-2 rounded-full bg-[#23935f]" />}
              </span>
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <GitFork className="w-3.5 h-3.5 text-slate-600" />
                  <span>Template</span>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Others can view and run your bot, without being able to modify it. Only the visual representation is shared in read-only mode.
                </p>
              </div>
            </button>

            {/* Option 3 : App (Coming Soon) */}
            <div className="w-full text-left p-4 rounded-xl border border-slate-200 bg-[#eff1f2] opacity-55 flex items-start gap-3 cursor-not-allowed select-none">
              <span className="mt-0.5 w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                  <AppWindow className="w-3.5 h-3.5 text-slate-500" />
                  <span>App</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-500 text-[9px] font-extrabold tracking-wider uppercase">
                    COMING SOON
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">Others can use it through a form. They never see the bot code.</p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-950 px-2 py-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>

            <button
              type="button"
              onClick={handleCreate}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1ea463] hover:bg-[#198f55] text-white text-xs font-bold shadow-sm transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Create bot</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Modal de modification rapide du nom, de la description et de la visibilité (Private / Template)
 * accessible depuis l'icône d'engrenage dans l'en-tête du builder.
 */
export function BotSettingsModal({ isOpen, name, description, visibility, onClose, onSave }) {
  const [editName, setEditName] = useState(name || '')
  const [editDescription, setEditDescription] = useState(description || '')
  const [editVisibility, setEditVisibility] = useState(visibility === 'template' ? 'template' : 'private')

  useEffect(() => {
    if (isOpen) {
      setEditName(name || '')
      setEditDescription(description || '')
      setEditVisibility(visibility === 'template' ? 'template' : 'private')
    }
  }, [isOpen, name, description, visibility])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="font-bold text-sm text-slate-900">Bot Settings &amp; Visibility</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Bot name</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-emerald-600 outline-none font-semibold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-300 focus:border-emerald-600 outline-none"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="block font-semibold text-slate-700">Who can see your bot?</label>
            <button
              type="button"
              onClick={() => setEditVisibility('private')}
              className={`w-full text-left p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer ${
                editVisibility === 'private' ? 'bg-emerald-50 border-emerald-600' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <EyeOff className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
              <div>
                <div className="font-bold text-slate-900">Private</div>
                <div className="text-[11px] text-slate-500">Only you can see and run this bot.</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setEditVisibility('template')}
              className={`w-full text-left p-3 rounded-xl border flex items-start gap-2.5 cursor-pointer ${
                editVisibility === 'template' ? 'bg-emerald-50 border-emerald-600' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <GitFork className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
              <div>
                <div className="font-bold text-slate-900">Template</div>
                <div className="text-[11px] text-slate-500">Others can view and run your bot, without modifying it.</div>
              </div>
            </button>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!editName.trim()}
            onClick={() => {
              onSave({
                name: editName.trim(),
                description: editDescription.trim(),
                visibility: editVisibility,
              })
              onClose()
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1ea463] hover:bg-[#198f55] text-white text-xs font-bold cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply</span>
          </button>
        </div>
      </div>
    </div>
  )
}
