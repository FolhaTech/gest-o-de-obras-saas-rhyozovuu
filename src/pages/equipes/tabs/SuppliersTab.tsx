import { useState } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useData } from '@/hooks/use-data'
import { useAuth } from '@/hooks/use-auth'
import { Supplier } from '@/types'
import { Plus, Edit, Trash, Send, Paperclip } from 'lucide-react'
import SupplierDocumentsDialog from './SupplierDocumentsDialog'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase/client'
import { useToast } from '@/hooks/use-toast'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { parseMoney } from '@/lib/purchases'
import { formatSupabaseError } from '@/lib/formatters'
import { EMPTY_FORM, validateSupplierPayment, type SupplierPaymentForm } from '@/lib/supplier-payments'

const EMPTY: Partial<Supplier> = {
  name: '',
  service_type: '',
  document: '',
  pix_key: '',
  contact_phone: '',
  email: '',
  responsible_person: '',
  observations: '',
}

/** Equipes > Fornecedores: cadastro de quem fornece material/serviço. Alimenta o Financeiro > Pagamento (Fornecedores). */
export default function SuppliersTab() {
  const { readOnly, role } = useAuth() // financeiro só consulta
  const isAdmin = role === 'admin' // só o admin abre a solicitação de pagamento
  const { data: suppliers, loading, refetch } = useData<Supplier>('suppliers')
  const { data: works } = useData<{ id: string; name: string }>('works', 'id, name')
  const { toast } = useToast()

  // Enviar o valor ao Financeiro: abre a solicitação de pagamento do fornecedor (Financeiro > Pagamento (Fornecedores))
  const [payFor, setPayFor] = useState<Supplier | null>(null)
  const [payForm, setPayForm] = useState<SupplierPaymentForm>(EMPTY_FORM)
  const [sending, setSending] = useState(false)
  const [docsFor, setDocsFor] = useState<Supplier | null>(null)
  const openPay = (p: Supplier) => {
    setPayFor(p)
    setPayForm({ ...EMPTY_FORM, supplier_id: p.id, supplier_name: p.name.trim(), pix_key: p.pix_key ?? '', service_type: p.service_type ?? '' })
  }
  const sendToFinance = async (ev: React.FormEvent) => {
    ev.preventDefault()
    const problem = validateSupplierPayment(payForm)
    if (problem) {
      toast({ title: 'Confira os dados', description: problem, variant: 'destructive' })
      return
    }
    setSending(true)
    const { error } = await supabase.from('supplier_payments' as any).insert({
      supplier_id: payForm.supplier_id || null,
      supplier_name: payForm.supplier_name.trim(),
      pix_key: payForm.pix_key.trim(),
      service_type: payForm.service_type.trim(),
      invoice_number: payForm.invoice_number.trim(),
      work_id: payForm.work_id,
      payment_amount: parseMoney(payForm.amount),
      due_date: payForm.due_date,
      notes: payForm.notes.trim() || null,
    })
    setSending(false)
    if (error) {
      toast({ title: 'Erro ao enviar', description: formatSupabaseError(error), variant: 'destructive' })
      return
    }
    toast({ title: 'Enviado ao Financeiro', description: 'O pagamento aparece em Financeiro → Pagamento (Fornecedores).' })
    setPayFor(null)
  }

  const [open, setOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [formData, setFormData] = useState<Partial<Supplier>>(EMPTY)

  const set = (k: keyof Supplier) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setFormData((prev) => ({ ...prev, [k]: e.target.value }))

  const handleSave = async (e: React.FormEvent, isEdit: boolean) => {
    e.preventDefault()
    const { id: _id, created_at: _c, ...rest } = formData as Supplier & { created_at?: string }
    const payload = { ...rest, name: (formData.name || '').trim() }
    const { error } = isEdit
      ? await supabase.from('suppliers' as any).update(payload).eq('id', editId)
      : await supabase.from('suppliers' as any).insert([payload])

    if (!error) {
      toast({ title: isEdit ? 'Fornecedor atualizado!' : 'Fornecedor salvo!' })
      setOpen(false)
      setEditOpen(false)
      refetch()
    } else {
      toast({ title: 'Erro', description: error.message, variant: 'destructive' })
    }
  }

  const openEdit = (p: Supplier) => {
    setEditId(p.id)
    setFormData(p)
    setEditOpen(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Deseja excluir?')) return
    const { error } = await supabase.from('suppliers' as any).delete().eq('id', id)
    if (!error) {
      toast({ title: 'Excluído' })
      refetch()
    } else {
      toast({ title: 'Erro ao excluir', description: error.message, variant: 'destructive' })
    }
  }

  const renderFormFields = () => (
    <>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Nome / Empresa *</Label>
          <Input required value={formData.name || ''} onChange={set('name')} placeholder="Ex: Madeireira Souza, Depósito Central" />
        </div>
        <div className="space-y-2">
          <Label>Fornecimento</Label>
          <Input value={formData.service_type || ''} onChange={set('service_type')} placeholder="Ex: Madeira, Concreto, Elétrica" />
        </div>
        <div className="space-y-2">
          <Label>CNPJ / CPF</Label>
          <Input value={formData.document || ''} onChange={set('document')} placeholder="00.000.000/0000-00" />
        </div>
        <div className="space-y-2">
          <Label>PIX</Label>
          <Input value={formData.pix_key || ''} onChange={set('pix_key')} placeholder="Chave PIX para pagamento" />
        </div>
        <div className="space-y-2">
          <Label>Contato / Telefone</Label>
          <Input value={formData.contact_phone || ''} onChange={set('contact_phone')} placeholder="(00) 00000-0000" />
        </div>
        <div className="space-y-2">
          <Label>Responsável</Label>
          <Input value={formData.responsible_person || ''} onChange={set('responsible_person')} placeholder="Nome do vendedor ou contato" />
        </div>
        <div className="space-y-2 col-span-2">
          <Label>Email</Label>
          <Input type="email" value={formData.email || ''} onChange={set('email')} placeholder="contato@empresa.com" />
        </div>
      </div>
      <div className="space-y-2">
        <Label>Observações</Label>
        <Input value={formData.observations || ''} onChange={set('observations')} placeholder="Notas adicionais sobre o fornecedor..." />
      </div>
    </>
  )

  if (loading) return <Skeleton className="h-64 w-full" />

  return (
    <div className="space-y-4">
      {!readOnly && (
        <div className="flex justify-end">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => setFormData(EMPTY)}>
                <Plus className="mr-2 h-4 w-4" /> Novo Fornecedor
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl">
              <DialogHeader>
                <DialogTitle>Adicionar Fornecedor</DialogTitle>
              </DialogHeader>
              <form onSubmit={(e) => handleSave(e, false)} className="space-y-4 mt-4">
                {renderFormFields()}
                <Button type="submit" className="w-full">
                  Salvar
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      )}

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Empresa / Responsável</TableHead>
              <TableHead>Fornecimento</TableHead>
              <TableHead>Contato</TableHead>
              <TableHead>CNPJ/CPF / PIX</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {suppliers.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-6 text-muted-foreground">
                  Nenhum fornecedor.
                </TableCell>
              </TableRow>
            )}
            {suppliers.map((p) => (
              <TableRow key={p.id}>
                <TableCell>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground">{p.responsible_person}</div>
                </TableCell>
                <TableCell>{p.service_type}</TableCell>
                <TableCell>
                  <div className="text-sm">{p.contact_phone}</div>
                  <div className="text-xs text-muted-foreground">{p.email}</div>
                </TableCell>
                <TableCell>
                  <div className="text-sm">{p.document || '-'}</div>
                  <div className="text-xs text-muted-foreground">PIX: {p.pix_key || '-'}</div>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button variant="outline" size="sm" className="mr-1 h-8 gap-1" title="Documentos do fornecedor (PDF, imagens...)" onClick={() => setDocsFor(p)}>
                    <Paperclip className="h-3.5 w-3.5" /> Documentos
                  </Button>
                  {!readOnly && (
                    <>
                    {isAdmin && (
                      <Button variant="outline" size="sm" className="mr-1 h-8 gap-1" title="Informar o valor e enviar ao Financeiro para pagar" onClick={() => openPay(p)}>
                        <Send className="h-3.5 w-3.5" /> Enviar p/ pagamento
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" onClick={() => openEdit(p)}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="text-destructive" onClick={() => handleDelete(p.id)}>
                      <Trash className="h-4 w-4" />
                    </Button>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <SupplierDocumentsDialog supplier={docsFor} canEdit={!readOnly} onClose={() => setDocsFor(null)} />

      {!readOnly && (
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Editar Fornecedor</DialogTitle>
            </DialogHeader>
            <form onSubmit={(e) => handleSave(e, true)} className="space-y-4 mt-4">
              {renderFormFields()}
              <Button type="submit" className="w-full">
                Atualizar
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {/* Valor do fornecedor -> solicitação de pagamento no Financeiro */}
      <Dialog open={!!payFor} onOpenChange={(o) => !o && setPayFor(null)}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Enviar pagamento ao Financeiro</DialogTitle>
            <DialogDescription>{payFor?.name} · informe o valor e o vencimento; o financeiro faz o pagamento.</DialogDescription>
          </DialogHeader>
          <form onSubmit={sendToFinance} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Valor (R$) *</Label>
                <Input inputMode="decimal" placeholder="0,00" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label>Vencimento *</Label>
                <Input type="date" value={payForm.due_date} onChange={(e) => setPayForm({ ...payForm, due_date: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>NF *</Label>
                <Input value={payForm.invoice_number} onChange={(e) => setPayForm({ ...payForm, invoice_number: e.target.value })} placeholder='Número da nota (ou "sem NF")' />
              </div>
              <div className="space-y-1.5">
                <Label>Casa *</Label>
                <Select value={payForm.work_id} onValueChange={(v) => setPayForm({ ...payForm, work_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Em qual casa" /></SelectTrigger>
                  <SelectContent>
                    {works.map((w) => <SelectItem key={w.id} value={w.id}>{w.name.trim()}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Fornecimento (o que foi fornecido) *</Label>
                <Input value={payForm.service_type} onChange={(e) => setPayForm({ ...payForm, service_type: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>PIX *</Label>
                <Input value={payForm.pix_key} onChange={(e) => setPayForm({ ...payForm, pix_key: e.target.value })} placeholder="Chave PIX do fornecedor" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Observação</Label>
              <Textarea rows={2} value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} placeholder="Opcional" />
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" disabled={sending} onClick={() => setPayFor(null)}>Cancelar</Button>
              <Button type="submit" disabled={sending}>{sending ? 'Enviando...' : 'Enviar ao financeiro'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
