-- Equipes > Fornecedores: documentos do fornecedor (contrato, CNPJ, proposta, comprovantes...).
--  * bucket PRIVADO "supplier-documents": PDF, imagens (jpeg, png, webp, heic), Word e Excel, até 20 MB.
--    Pasta do fornecedor: "<id do fornecedor>/<arquivo>".
--  * Lê a equipe interna (admin e gestor) e o financeiro; só a equipe interna envia e remove.
--  * tabela supplier_documents guarda nome, caminho e tipo; excluir o fornecedor apaga os arquivos.
-- Idempotente.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('supplier-documents', 'supplier-documents', false, 20971520,
        ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
              'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "supplier_documents_read" ON storage.objects;
DROP POLICY IF EXISTS "supplier_documents_insert" ON storage.objects;
DROP POLICY IF EXISTS "supplier_documents_update" ON storage.objects;
DROP POLICY IF EXISTS "supplier_documents_delete" ON storage.objects;
CREATE POLICY "supplier_documents_read" ON storage.objects
  FOR SELECT TO obras_authenticated
  USING (bucket_id = 'supplier-documents' AND (public.is_staff() OR public.is_financeiro()));
CREATE POLICY "supplier_documents_insert" ON storage.objects
  FOR INSERT TO obras_authenticated
  WITH CHECK (
    bucket_id = 'supplier-documents' AND public.is_staff()
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
    AND COALESCE((metadata->>'size')::bigint, 0) <= 20971520
  );
CREATE POLICY "supplier_documents_update" ON storage.objects
  FOR UPDATE TO obras_authenticated
  USING (bucket_id = 'supplier-documents' AND public.is_staff())
  WITH CHECK (bucket_id = 'supplier-documents' AND public.is_staff());
CREATE POLICY "supplier_documents_delete" ON storage.objects
  FOR DELETE TO obras_authenticated
  USING (bucket_id = 'supplier-documents' AND public.is_staff());

CREATE TABLE IF NOT EXISTS public.supplier_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size BIGINT,
  uploaded_by UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL,
  CONSTRAINT supplier_documents_path_in_folder CHECK (file_path LIKE supplier_id::text || '/%')
);
CREATE INDEX IF NOT EXISTS idx_supplier_documents_supplier ON public.supplier_documents(supplier_id);
ALTER TABLE public.supplier_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "supplier_documents_tbl_read" ON public.supplier_documents;
DROP POLICY IF EXISTS "supplier_documents_tbl_write" ON public.supplier_documents;
CREATE POLICY "supplier_documents_tbl_read" ON public.supplier_documents
  FOR SELECT TO obras_authenticated USING (public.is_staff() OR public.is_financeiro());
CREATE POLICY "supplier_documents_tbl_write" ON public.supplier_documents
  FOR ALL TO obras_authenticated USING (public.is_staff()) WITH CHECK (public.is_staff());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.supplier_documents TO obras_authenticated;

-- excluir o fornecedor apaga os arquivos dele (a pasta tem o id dele)
CREATE OR REPLACE FUNCTION public.supplier_after_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
BEGIN
  DELETE FROM storage.objects WHERE bucket_id = 'supplier-documents' AND name LIKE OLD.id::text || '/%';
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS trg_supplier_after_delete ON public.suppliers;
CREATE TRIGGER trg_supplier_after_delete
  AFTER DELETE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.supplier_after_delete();
