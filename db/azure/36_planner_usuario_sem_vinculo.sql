-- Planner: usuário sem vínculo com a equipe (profiles.team_member_id nulo) pode criar cards e escolher
-- qualquer Pessoa Responsável; continua vendo/editando só os cards que ele mesmo criou.
-- Usuário vinculado segue restrito aos cards em que é o responsável (policy planner_tasks_own).
DROP POLICY IF EXISTS "planner_tasks_unlinked" ON public.planner_tasks;
CREATE POLICY "planner_tasks_unlinked" ON public.planner_tasks
  FOR ALL TO obras_authenticated
  USING (NOT public.is_staff() AND public.current_team_member_id() IS NULL AND created_by = auth.uid())
  WITH CHECK (NOT public.is_staff() AND public.current_team_member_id() IS NULL AND created_by = auth.uid());
