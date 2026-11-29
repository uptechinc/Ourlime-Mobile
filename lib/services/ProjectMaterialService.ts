import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import type { ProjectMaterialInput, ProjectMaterialInventory } from '@/lib/types/projectMaterials';

export class ProjectMaterialService {
  public async run(input: ProjectMaterialInput): Promise<ProjectMaterialInventory> {
    const response = await httpsCallable<ProjectMaterialInput, ProjectMaterialInventory>(getFunctions(app), 'manageProjectMaterials')(input);
    return response.data;
  }
}

export const projectMaterialService = new ProjectMaterialService();
