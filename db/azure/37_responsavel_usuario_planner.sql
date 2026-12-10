-- "Pessoa Responsável" do Planner volta a ser um USUÁRIO DO SISTEMA (profiles), não um membro da equipe (13).
--  * planner_tasks.assignee_id -> profiles(id). Responsáveis atuais são convertidos pelo vínculo
--    profiles.team_member_id; quem não tem usuário vinculado fica em branco para reatribuir.
--  * work_stages.manager_user_id (novo) guarda o usuário responsável da etapa; o nome digitado em
--    "Responsável" é casado com profiles.full_name. manager_member_id continua sendo mantido (membro vinculado
--    ao usuário) porque o indicador de premiação das metas ainda o usa.
--  * quem não é Admin/Gestor vê/edita só os cards em que o usuário logado (auth.uid()) é o responsável.
--  * substitui a política da 36 (usuário sem vínculo), que deixa de fazer sentido.
-- Os gatilhos de sincronia ficam desligados durante os acertos de dados para não recriar cards.
-- Idempotente.

BEGIN;

ALTER TABLE public.work_stages DISABLE TRIGGER trg_sync_stage_to_planner;
ALTER TABLE public.planner_tasks DISABLE TRIGGER trg_sync_planner_to_stage;
DROP TRIGGER IF EXISTS trg_derive_stage_manager_member ON public.work_stages;

ALTER TABLE public.work_stages
  ADD COLUMN IF NOT EXISTS manager_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_work_stages_manager_user_id ON public.work_stages(manager_user_id);

-- Responsável (texto) -> usuário: nome igual ou começando pelo texto ("Daniel" encontra "Daniel Fernando ...")
CREATE OR REPLACE FUNCTION public.match_profile(p_name text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id
    FROM public.profiles p
   WHERE nullif(btrim(p_name), '') IS NOT NULL
     AND (
       lower(btrim(p.full_name)) = lower(btrim(p_name))
       OR starts_with(lower(btrim(p.full_name)), lower(btrim(p_name)) || ' ')
     )
   ORDER BY (lower(btrim(p.full_name)) = lower(btrim(p_name))) DESC, p.created_at
   LIMIT 1
$$;
GRANT EXECUTE ON FUNCTION public.match_profile(text) TO obras_anon, obras_authenticated;

-- ------------------------------------------------------------------ acerto dos dados (só na 1ª execução)
DO $$
DECLARE
  refs_members boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM pg_constraint c JOIN pg_class t ON t.oid = c.confrelid
     WHERE c.conrelid = 'public.planner_tasks'::regclass AND c.contype = 'f'
       AND c.conname = 'planner_tasks_assignee_id_fkey' AND t.relname = 'team_members'
  ) INTO refs_members;

  IF refs_members THEN
    ALTER TABLE public.planner_tasks DROP CONSTRAINT planner_tasks_assignee_id_fkey;
    UPDATE public.planner_tasks t SET assignee_id = (
      SELECT p.id FROM public.profiles p WHERE p.team_member_id = t.assignee_id ORDER BY p.created_at LIMIT 1
    ) WHERE t.assignee_id IS NOT NULL;
    ALTER TABLE public.planner_tasks
      ADD CONSTRAINT planner_tasks_assignee_id_fkey
      FOREIGN KEY (assignee_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

-- etapas: usuário responsável = o do card espelho; senão o casado pelo nome digitado
UPDATE public.work_stages s SET manager_user_id = t.assignee_id
  FROM public.planner_tasks t
 WHERE t.stage_id = s.id AND t.assignee_id IS NOT NULL AND s.manager_user_id IS DISTINCT FROM t.assignee_id;
UPDATE public.work_stages SET manager_user_id = public.match_profile(manager)
 WHERE manager_user_id IS NULL AND nullif(btrim(manager), '') IS NOT NULL;
UPDATE public.planner_tasks t SET assignee_id = s.manager_user_id
  FROM public.work_stages s
 WHERE t.stage_id = s.id AND s.manager_user_id IS NOT NULL AND t.assignee_id IS NULL;

-- ------------------------------------------------------------------ gatilhos
-- BEFORE: o responsável digitado vira usuário; o membro da equipe da etapa acompanha o vínculo do usuário
CREATE OR REPLACE FUNCTION public.derive_stage_manager_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.manager_user_id IS NULL THEN
      NEW.manager_user_id := public.match_profile(NEW.manager);
    END IF;
  ELSIF NEW.manager_user_id IS NOT DISTINCT FROM OLD.manager_user_id
        AND NEW.manager IS DISTINCT FROM OLD.manager THEN
    NEW.manager_user_id := public.match_profile(NEW.manager);
  END IF;
  NEW.manager_member_id := (SELECT team_member_id FROM public.profiles WHERE id = NEW.manager_user_id);
  RETURN NEW;
END;
$$;
CREATE TRIGGER trg_derive_stage_manager_member
  BEFORE INSERT OR UPDATE ON public.work_stages
  FOR EACH ROW EXECUTE FUNCTION public.derive_stage_manager_user();

CREATE OR REPLACE FUNCTION public.sync_stage_to_planner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.planner_tasks
    (stage_id, work_id, title, description, status, progress_percentage, start_date, due_date, assignee_id)
  VALUES (
    NEW.id,
    NEW.work_id,
    NEW.name,
    NULLIF(btrim(COALESCE(NEW.notes, '')), ''),
    CASE WHEN NEW.status = 'completed' THEN 'completed'
         WHEN NEW.status = 'delayed' THEN 'delayed'
         WHEN NEW.status IS NULL OR NEW.status = 'pending' THEN 'pending'
         ELSE 'in_progress' END,
    LEAST(100, GREATEST(0, ROUND(COALESCE(NEW.progress_percentage, 0))))::int,
    NEW.start_date,
    NEW.end_date_planned,
    COALESCE(NEW.manager_user_id, public.match_profile(NEW.manager))
  )
  ON CONFLICT (stage_id) DO UPDATE SET
    work_id = EXCLUDED.work_id,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    status = EXCLUDED.status,
    progress_percentage = EXCLUDED.progress_percentage,
    start_date = EXCLUDED.start_date,
    due_date = EXCLUDED.due_date,
    assignee_id = EXCLUDED.assignee_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_planner_to_stage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.stage_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.assignee_id IS NOT NULL THEN
    SELECT btrim(full_name) INTO v_name FROM public.profiles WHERE id = NEW.assignee_id;
  END IF;

  UPDATE public.work_stages s SET
    name = NEW.title,
    notes = NEW.description,
    work_id = COALESCE(NEW.work_id, s.work_id),
    start_date = COALESCE(NEW.start_date, s.start_date),
    end_date_planned = COALESCE(NEW.due_date, s.end_date_planned),
    progress_percentage = NEW.progress_percentage,
    status = CASE NEW.status
               WHEN 'completed' THEN 'completed'
               WHEN 'pending' THEN 'pending'
               WHEN 'delayed' THEN 'delayed'
               ELSE 'in_progress'
             END,
    manager_user_id = NEW.assignee_id,
    manager = CASE WHEN NEW.assignee_id IS NOT NULL THEN v_name
                   WHEN OLD.assignee_id IS NOT NULL THEN NULL
                   ELSE s.manager END,
    end_date_real = CASE WHEN NEW.status = 'completed' THEN COALESCE(s.end_date_real, CURRENT_DATE)
                         WHEN OLD.status = 'completed' THEN NULL
                         ELSE s.end_date_real END
  WHERE s.id = NEW.stage_id;
  RETURN NEW;
END;
$$;

ALTER TABLE public.work_stages ENABLE TRIGGER trg_sync_stage_to_planner;
ALTER TABLE public.planner_tasks ENABLE TRIGGER trg_sync_planner_to_stage;

-- ------------------------------------------------------------------ RLS do Planner
DROP POLICY IF EXISTS "planner_tasks_unlinked" ON public.planner_tasks;
DROP POLICY IF EXISTS "planner_tasks_own" ON public.planner_tasks;
CREATE POLICY "planner_tasks_own" ON public.planner_tasks
  FOR ALL TO obras_authenticated
  USING (NOT public.is_staff() AND assignee_id IS NOT NULL AND assignee_id = auth.uid())
  WITH CHECK (NOT public.is_staff() AND assignee_id IS NOT NULL AND assignee_id = auth.uid());

COMMIT;
