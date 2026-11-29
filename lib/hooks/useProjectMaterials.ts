import { useCallback, useEffect, useRef, useState } from 'react';
import { projectMaterialService } from '@/lib/services/ProjectMaterialService';
import { newProjectResourceId } from '@/lib/types/projectResources';
import { isProjectMaterialAmount, type ProjectMaterial, type ProjectMaterialAction, type ProjectMaterialDirection, type ProjectMaterialInventory } from '@/lib/types/projectMaterials';

type MaterialDraft =
  | { action: 'add'; operationId: string; name: string; unit: string; quantity: string }
  | { action: 'adjust'; operationId: string; material: ProjectMaterial; direction: ProjectMaterialDirection; quantity: string; reason: string };

export function useProjectMaterials(projectId: string) {
  const [inventory, setInventory] = useState<ProjectMaterialInventory | null>(null);
  const [draft, setDraft] = useState<MaterialDraft | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const pending = useRef<symbol | null>(null);

  const request = useCallback(async (action: ProjectMaterialAction): Promise<boolean> => {
    if (pending.current) return false;
    const operation = Symbol();
    pending.current = operation;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const data = await projectMaterialService.run({ ...action, projectId });
      if (pending.current !== operation) return false;
      setInventory(data);
      setSaved(action.action !== 'get');
      return true;
    } catch (cause: unknown) {
      if (pending.current === operation) {
        const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : '';
        if (action.action === 'get' || code === 'functions/permission-denied' || code === 'functions/unauthenticated' || code === 'functions/not-found') {
          setDraft(null);
          setInventory(null);
        }
        setError(cause instanceof Error ? cause.message : 'Unable to update material stock.');
      }
      return false;
    } finally {
      if (pending.current === operation) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [projectId]);

  const reload = useCallback(async () => {
    if (await request({ action: 'get' })) setDraft(null);
  }, [request]);
  useEffect(() => {
    void reload();
    return () => { pending.current = null; };
  }, [reload]);

  const begin = (material?: ProjectMaterial, direction: ProjectMaterialDirection = 'use') => {
    setError('');
    setSaved(false);
    const operationId = newProjectResourceId();
    setDraft(material
      ? { action: 'adjust', operationId, material, direction, quantity: '', reason: '' }
      : { action: 'add', operationId, name: '', unit: '', quantity: '' });
  };

  const quantity = Number(draft?.quantity);
  const valid = draft !== null && /^\d+$/.test(draft.quantity) && isProjectMaterialAmount(quantity, draft.action === 'add' ? 0 : 1)
    && Boolean(draft.action === 'add' ? draft.name.trim() && draft.unit.trim() : draft.reason.trim());

  const save = async () => {
    if (!draft || !valid) return;
    const action: ProjectMaterialAction = draft.action === 'add'
      ? { action: 'add', operationId: draft.operationId, name: draft.name, unit: draft.unit, stock: quantity }
      : { action: 'adjust', operationId: draft.operationId, materialId: draft.material.id, expectedRevision: draft.material.revision, direction: draft.direction, quantity, reason: draft.reason };
    if (await request(action)) setDraft(null);
  };
  return { inventory, draft, setDraft, busy, error, saved, valid, begin, save, reload };
}
