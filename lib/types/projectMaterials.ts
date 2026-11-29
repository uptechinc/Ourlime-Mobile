export const PROJECT_MATERIAL_MAX_STOCK = 99_999;

export type ProjectMaterial = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  revision: number;
  latestAdjustment?: { direction: ProjectMaterialDirection; quantity: number; reason: string };
};

export type ProjectMaterialDirection = 'restock' | 'use';

export type ProjectMaterialInventory = {
  canEdit: boolean;
  items: ProjectMaterial[];
};

export type ProjectMaterialAction =
  | { action: 'get' }
  | { action: 'add'; operationId: string; name: string; unit: string; stock: number }
  | { action: 'adjust'; operationId: string; materialId: string; expectedRevision: number; direction: ProjectMaterialDirection; quantity: number; reason: string };

export type ProjectMaterialInput = ProjectMaterialAction & { projectId: string };

export function isProjectMaterialAmount(value: number, minimum = 0): boolean {
  return Number.isSafeInteger(value) && value >= minimum && value <= PROJECT_MATERIAL_MAX_STOCK;
}
