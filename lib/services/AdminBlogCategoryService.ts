import { adminApiService } from './AdminApiService';

export type BlogCategoryRecord = { id: string; name: string; description: string; isActive: boolean; order: number };
export type BlogCategoryDraft = Omit<BlogCategoryRecord, 'id'> & { id?: string };

const CATEGORY_ROUTE = '/api/blogs&articles/categories';

class AdminBlogCategoryService {
  public async list(): Promise<BlogCategoryRecord[]> {
    const response = await adminApiService.request<{ status: string; data?: BlogCategoryRecord[]; message?: string }>(`${CATEGORY_ROUTE}?all=true`);
    if (response.status !== 'success' || !response.data) throw new Error(response.message || 'Blog categories could not be loaded.');
    return response.data;
  }
  public async save(draft: BlogCategoryDraft): Promise<void> {
    const response = await adminApiService.request<{ status: string; message?: string }>(CATEGORY_ROUTE, { method: 'POST', body: draft });
    if (response.status !== 'success') throw new Error(response.message || 'Blog category could not be saved.');
  }
  public async delete(id: string): Promise<void> {
    const response = await adminApiService.request<{ status: string; message?: string }>(`${CATEGORY_ROUTE}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (response.status !== 'success') throw new Error(response.message || 'Blog category could not be deleted.');
  }
}

export const adminBlogCategoryService = new AdminBlogCategoryService();
