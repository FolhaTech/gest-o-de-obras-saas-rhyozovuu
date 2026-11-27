import { useState } from 'react'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useData } from '@/hooks/use-data'
import { useAuth } from '@/hooks/use-auth'
import { Supplier } from '@/types'
import { Plus, Edit, Trash } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { supabase } from '@/lib/supabase/client'
import { useToast } from '@/hooks/use-toast'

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
  const { readOnly } = useAuth() // financeiro só consulta
  const { data: suppliers, loading, refetch } = useData<Supplier>('suppliers')
  const { toast } = useToast()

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
              {!readOnly && <TableHead className="text-right">Ações</TableHead>}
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
                {!readOnly && (
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" onClick={() => openEdit(p)}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="text-destructive" onClick={() => handleDelete(p.id)}>
                      <Trash className="h-4 w-4" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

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
    </div>
  )
}
