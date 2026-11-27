import { useCallback, useEffect, useRef, useState } from 'react'
import { FileText, Image as ImageIcon, Paperclip, Trash2, Upload } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useToast } from '@/hooks/use-toast'
import { formatDate, formatSupabaseError } from '@/lib/formatters'
import { formatFileSize } from '@/lib/invoice-file'
import {
  SUPPLIER_DOC_ACCEPT,
  SUPPLIER_DOC_BUCKET,
  supplierDocPath,
  supplierDocType,
  validateSupplierDoc,
} from '@/lib/supplier-documents'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'

interface Doc {
  id: string
  name: string
  file_path: string
  file_type: string
  file_size: number | null
  created_at: string
}

/** Documentos de um fornecedor: enviar (PDF, imagem, Word, Excel), abrir e excluir. */
export default function SupplierDocumentsDialog({
  supplier,
  canEdit,
  onClose,
}: {
  supplier: { id: string; name: string } | null
  canEdit: boolean
  onClose: () => void
}) {
  const { toast } = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [docs, setDocs] = useState<Doc[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const supplierId = supplier?.id

  const load = useCallback(async () => {
    if (!supplierId) return
    setLoading(true)
    const { data, error } = await supabase
      .from('supplier_documents' as any)
      .select('id, name, file_path, file_type, file_size, created_at')
      .eq('supplier_id', supplierId)
      .order('created_at', { ascending: false })
    if (error) toast({ title: 'Erro ao carregar documentos', description: formatSupabaseError(error), variant: 'destructive' })
    setDocs((data ?? []) as unknown as Doc[])
    setLoading(false)
  }, [supplierId, toast])

  useEffect(() => {
    setDocs([])
    load()
  }, [load])

  const upload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(ev.target.files ?? [])
    ev.target.value = ''
    if (!supplierId || files.length === 0) return
    setBusy(true)
    let sent = 0
    for (const file of files) {
      const problem = validateSupplierDoc(file)
      if (problem) {
        toast({ title: file.name, description: problem, variant: 'destructive' })
        continue
      }
      const type = supplierDocType(file.name)!
      const path = supplierDocPath(supplierId, file.name, Date.now())
      const { error: upErr } = await supabase.storage
        .from(SUPPLIER_DOC_BUCKET)
        .upload(path, new Blob([file], { type }), { contentType: type, upsert: false })
      if (upErr) {
        toast({ title: `Falha ao enviar ${file.name}`, description: upErr.message, variant: 'destructive' })
        continue
      }
      const { error: dbErr } = await supabase
        .from('supplier_documents' as any)
        .insert({ supplier_id: supplierId, name: file.name, file_path: path, file_type: type, file_size: file.size })
      if (dbErr) {
        await supabase.storage.from(SUPPLIER_DOC_BUCKET).remove([path])
        toast({ title: `Falha ao registrar ${file.name}`, description: formatSupabaseError(dbErr), variant: 'destructive' })
        continue
      }
      sent++
    }
    setBusy(false)
    if (sent > 0) toast({ title: sent === 1 ? 'Documento anexado' : `${sent} documentos anexados` })
    load()
  }

  const open = async (d: Doc) => {
    const tab = window.open('', '_blank')
    const { data, error } = await supabase.storage.from(SUPPLIER_DOC_BUCKET).download(d.file_path)
    if (error || !data) {
      tab?.close()
      toast({ title: 'Não foi possível abrir o documento', variant: 'destructive' })
      return
    }
    const url = URL.createObjectURL(new Blob([data], { type: d.file_type }))
    // PDF e imagem abrem no navegador; Word e Excel são baixados
    if (tab && (d.file_type === 'application/pdf' || d.file_type.startsWith('image/'))) {
      tab.location.href = url
    } else {
      tab?.close()
      const a = document.createElement('a')
      a.href = url
      a.download = d.name
      a.click()
    }
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000)
  }

  const remove = async (d: Doc) => {
    if (!confirm(`Excluir o documento "${d.name}"?`)) return
    const { error } = await supabase.from('supplier_documents' as any).delete().eq('id', d.id)
    if (error) {
      toast({ title: 'Erro ao excluir', description: formatSupabaseError(error), variant: 'destructive' })
      return
    }
    await supabase.storage.from(SUPPLIER_DOC_BUCKET).remove([d.file_path])
    load()
  }

  return (
    <Dialog open={!!supplier} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Documentos do fornecedor</DialogTitle>
          <DialogDescription>{supplier?.name} · PDF, imagens, Word ou Excel, até 20 MB cada.</DialogDescription>
        </DialogHeader>

        {canEdit && (
          <div>
            <input ref={input} type="file" multiple accept={SUPPLIER_DOC_ACCEPT} className="sr-only" onChange={upload} />
            <Button type="button" className="gap-2" disabled={busy} onClick={() => input.current?.click()}>
              <Upload className="h-4 w-4" /> {busy ? 'Enviando...' : 'Anexar documentos'}
            </Button>
          </div>
        )}

        {loading ? (
          <Skeleton className="h-24 w-full" />
        ) : docs.length === 0 ? (
          <div className="rounded-md border border-dashed py-8 text-center text-sm text-muted-foreground">
            <Paperclip className="mx-auto mb-2 h-6 w-6 opacity-60" /> Nenhum documento anexado.
          </div>
        ) : (
          <ul className="divide-y rounded-md border">
            {docs.map((d) => (
              <li key={d.id} className="flex items-center gap-3 p-3">
                {d.file_type.startsWith('image/') ? (
                  <ImageIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
                ) : (
                  <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
                )}
                <button type="button" className="min-w-0 flex-1 text-left hover:underline" onClick={() => open(d)}>
                  <div className="truncate text-sm font-medium">{d.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {d.file_size ? `${formatFileSize(d.file_size)} · ` : ''}
                    {formatDate(d.created_at.slice(0, 10))}
                  </div>
                </button>
                {canEdit && (
                  <Button variant="ghost" size="icon" className="h-8 w-8 hover:text-destructive" title="Excluir" onClick={() => remove(d)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
